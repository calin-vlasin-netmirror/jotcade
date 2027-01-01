import type { SqlStorage } from '@cloudflare/workers-types'
import {imageModel} from './artGeneration'
import {coinMode,credits,initCredits,nextCredit,useCoins} from './studioCredits'
import {initCoinLedger} from './coinLedger'
import {balance,charge,coinReport,heldByPaintings,hold as holdCoins,initCoins,stillHeld} from './coins'
import {modelCost,ratesVersion as modelRatesVersion} from './modelRates'
import {buildCeiling,figureCeiling,figureCost,ceilings as coinCeilings,coinMicros,coins,coinsFor,planCeiling} from '../../src/coins'
import type {Tier} from '../../src/modelTiers'
import {routePatience} from '../claude'
import {creativeLimits} from '../../src/creative/limits'
import {modelOperation} from './modelGeneration'
import {figureOperation} from './figureOperation'
import {heroOperations,isPainting,paintModel} from './heroOrders'
import type { Policy, StudioUsage, UsagePeriod, UsageSummary } from '../../src/admin-types'

// USD micros. Runner and Custom 2D use different input and output limits.
// Review both reservations alongside any model, pricing or schema change.
export const reserveMicros = 5_000
const chatReserveMicros = 10_000
// Discuss can send up to 16 KiB and generate 720 tokens. Budget separately
// for one research call (128k window, 550 output) plus the largest Creative
// discussion (40 KiB, 720 output). Count search input in the provider usage.
const discussReserveMicros = 16_000
const webSearchFeeMicros = 10_000
const researchReserveMicros = 150_000
const worldReserveMicros = 50_000
// One Creative reservation includes the original build, up to two distinct
// repairs and reviews. creativeLimits pools 320 KiB across those calls.
// At the ledger rates, budgeting one input token per UTF-8 byte and 13,000
// output tokens gives 304,260 micros. Discuss and Plan remain separate.
const creativeReserveMicros = 310_000
// Claude builds and plans. Same 320 KiB pool at 2.5 bytes for each token, 30%
// more output tokens and three passes of reasoning at the published rates.
// The largest tier also has room for 60% more code. Its longest chain would
// cost a little more, but the cost ceiling of one game stops it before that.
// Never less than the OpenAI hold, because OpenAI is the backup for every tier.
const buildReserveMicros:Record<Tier,number> = {simple:creativeReserveMicros,medium:700_000,complex:2_400_000}
const planReserveMicros:Record<Tier,number> = {simple:worldReserveMicros,medium:200_000,complex:750_000}
/** A build or plan whose model depends on its size. */
export type SizedJob={tier:Tier;background:boolean;
  /** Automatic repairs, reviews and first checks are part of the price already paid. */
  included?:boolean
  /** What is left of the price shown for the whole game. */
  limit?:number}
const model = 'gpt-5.4-mini'
const ratesVersion = '2026-12-21'
// USD per million tokens: $5 text in, $8 picture in, $30 picture out.
// developers.openai.com/api/docs/pricing
const imageRates = '2026-12-23'
const promptVersion = { create: 'rooftop_runner_v1', edit: 'rooftop_runner_edit_v1',
  art:'jotcade_art_v1',
  model3d:modelOperation,
  figure:figureOperation,
  ...heroOperations,
  environment:'jotcade_spatial_environment_v1',
  discuss:'jotcade_discuss_v1', research:'jotcade_research_v1', npc:'jotcade_guide_v2', runnerChat:'rooftop_runner_edit_v1',
  world:'jotcade_world_v1', worldEdit:'jotcade_world_edit_v1',
  creative:'jotcade_creative_v1', creativeRecovery:'jotcade_recovery_v1', creativeDiscuss:'jotcade_creative_chat_v1' }
const day = 86_400_000
// Allow Creative builds to complete their whole provider chain (115 s, longer on Claude)
// and settle even when Studio is close to its 150 s timeout.
const buildWindow = 165_000
const running = 'CASE WHEN expires IS NULL THEN started>CASE WHEN prompt_version IN (?,?,?,?,?) THEN ? ELSE ? END ELSE expires>? END'
const cutoffs = (now:number) => [promptVersion.creative, promptVersion.creativeRecovery, promptVersion.art, promptVersion.splash, promptVersion.skills,
  now - buildWindow, now - 120_000, now] as const
/** Orders for heroes run beside each other and beside everything else. A build can take ten minutes, and the creator goes on working meanwhile. */
const heroWork:string[]=Object.values(heroOperations)
const besides=heroWork.map(()=>'?').join(',')
export const paintingsAtOnce = 3
/** Larger models get more time for the same chain of requests. */
export const jobWindow = ({tier,background}:SizedJob) => buildWindow + creativeLimits.deadlineMs*(routePatience(tier,background)-1)
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i

// Called on the same SQLite instance as Studio's session and user checks.
// All writes run inside the caller's storage.transactionSync callback.
export type BudgetEnv={JOTCADE_ENV?:string;AI_DAILY_MICROS?:string;AI_MONTHLY_MICROS?:string;AI_USER_DAILY_MICROS?:string;STUDIO_COINS?:string}
// Persist owner preferences separately. A release can tighten the hard ceiling
// without overwriting a manual pause or a lower limit from the console.
type Caps={daily:number; monthly:number; user:number}
const ceilings=new WeakMap<SqlStorage,Caps>()
export function initUsage(db: SqlStorage, env: BudgetEnv={}) {
  if(env.JOTCADE_ENV==='production'){
    const daily=Number(env.AI_DAILY_MICROS), monthly=Number(env.AI_MONTHLY_MICROS), user=Number(env.AI_USER_DAILY_MICROS)
    if(![daily,monthly,user].every(Number.isSafeInteger)||user<0||user>daily||daily>monthly||monthly>1_000_000_000)
      throw Error('Invalid production AI ceilings')
    ceilings.set(db,{daily,monthly,user})
  }
  const caps=ceilings.get(db)
  db.exec(`CREATE TABLE IF NOT EXISTS ai_policy (
    id INTEGER PRIMARY KEY CHECK(id=1), paused INTEGER NOT NULL,
    daily INTEGER NOT NULL, monthly INTEGER NOT NULL, allowance INTEGER NOT NULL
  )`)
  db.exec('INSERT OR IGNORE INTO ai_policy VALUES (1,0,?,?,5)',caps?.daily??100000,caps?.monthly??3000000)
  db.exec(`CREATE TABLE IF NOT EXISTS ai_usage (
    id TEXT PRIMARY KEY COLLATE NOCASE, username TEXT NOT NULL, started INTEGER NOT NULL,
    model TEXT NOT NULL, rates TEXT NOT NULL, prompt_version TEXT NOT NULL,
    held INTEGER NOT NULL, cost INTEGER NOT NULL DEFAULT 0,
    finished INTEGER, success INTEGER, reconciled INTEGER NOT NULL DEFAULT 0,
    input_tokens INTEGER, cached_tokens INTEGER, output_tokens INTEGER, web_search_calls INTEGER
  )`)
  if(!db.exec<{name:string}>('PRAGMA table_info(ai_usage)').toArray().some(c=>c.name==='web_search_calls'))
    db.exec('ALTER TABLE ai_usage ADD COLUMN web_search_calls INTEGER')
  const columns=new Set(db.exec<{name:string}>('PRAGMA table_info(ai_usage)').toArray().map(c=>c.name))
  // expires: end of the time window, for jobs whose model decides it.
  // tier: size of the request. coins: price paid, null for accounts without coins.
  // lost: the part of the cost behind an extra answer that never arrived.
  for(const [name,type] of [['expires','INTEGER'],['tier','TEXT'],['coins','INTEGER'],['lost','INTEGER']])
    if(!columns.has(name))db.exec('ALTER TABLE ai_usage ADD COLUMN '+name+' '+type)
  db.exec('CREATE INDEX IF NOT EXISTS ai_started ON ai_usage(started)')
  db.exec('CREATE INDEX IF NOT EXISTS ai_creator ON ai_usage(username, started)')
  db.exec('CREATE INDEX IF NOT EXISTS ai_pending ON ai_usage(started) WHERE finished IS NULL')
  db.exec('CREATE INDEX IF NOT EXISTS ai_held ON ai_usage(started) WHERE held>0')
  initCoins(db)
  if(env.STUDIO_COINS==='on')useCoins(db)
  initCredits(db)
  initCoinLedger(db)
}

export function policy(db: SqlStorage): Policy {
  const row = db.exec<{paused:number; daily:number; monthly:number; allowance:number}>(
    'SELECT paused,daily,monthly,allowance FROM ai_policy WHERE id=1',
  ).one()
  const caps=ceilings.get(db)
  return { paused: !!row.paused, dailyMicros: Math.min(row.daily,caps?.daily??Infinity),
    monthlyMicros: Math.min(row.monthly,caps?.monthly??Infinity), defaultAllowance: row.allowance }
}

const validAmount = (value: number) => Number.isSafeInteger(value) && value >= 0
export function setPolicy(db: SqlStorage, next: Policy) {
  if (typeof next.paused !== 'boolean' || !validAmount(next.dailyMicros) || !validAmount(next.monthlyMicros) ||
      !validAmount(next.defaultAllowance) || next.defaultAllowance > 20) throw new Error('Invalid usage policy')
  db.exec('UPDATE ai_policy SET paused=?, daily=?, monthly=?, allowance=? WHERE id=1',
    Number(next.paused), next.dailyMicros, next.monthlyMicros, next.defaultAllowance)
}

export function usedToday(db: SqlStorage, username: string, now: number): number {
  const start = Math.floor(now / day) * day
  return db.exec<{n:number}>(`SELECT count(*) AS n FROM ai_usage
    WHERE username=? AND started>=? AND started<? AND success=1 AND prompt_version NOT IN (?,?,?,?,?,?)`,
    username, start, start + day, promptVersion.discuss, 'jotcade_guide_v1', promptVersion.npc, promptVersion.creativeDiscuss, promptVersion.research,promptVersion.creativeRecovery).one().n
}

export function expire(db: SqlStorage, now: number) {
  // A stopped Worker can leave a paid request in flight. Release the creator
  // slot, but keep its financial hold until the owner checks provider usage.
  db.exec('UPDATE ai_usage SET success=0, finished=? WHERE finished IS NULL AND NOT ('+running+')', now, ...cutoffs(now))
}

// Deterministic edits also need the active reservation check, without
// changing the ledger or claiming a new provider operation.
export function pendingOrDuplicate(db: SqlStorage, id: string, owner: string, now: number) {
  return db.exec('SELECT 1 FROM ai_usage WHERE id=? OR (username=? AND finished IS NULL AND prompt_version NOT IN ('+besides+') AND '+running+') LIMIT 1',
    id,owner,...heroWork,...cutoffs(now)).toArray().length>0
}

// Coins are sold and given away against one budget. Invited testers have their
// own bill, which must never use up what other creators paid for.
function periods(db: SqlStorage, now: number, wallets = false) {
  const from = (start: number, end: number) => db.exec<UsagePeriod>(`SELECT count(*) AS attempts,
    count(CASE WHEN success=1 THEN 1 END) AS successes, count(CASE WHEN success=0 THEN 1 END) AS failures,
    coalesce(sum(cost),0) AS costMicros, coalesce(sum(held),0) AS heldMicros,
    coalesce(sum(input_tokens),0) AS inputTokens, coalesce(sum(cached_tokens),0) AS cachedTokens,
    coalesce(sum(output_tokens),0) AS outputTokens FROM ai_usage WHERE started>=? AND started<?${wallets?' AND coins IS NOT NULL':''}`, start, end).one()
  // Charge the original UTC period even if settlement happens after midnight.
  const date = new Date(now)
  const year = date.getUTCFullYear(), month = date.getUTCMonth()
  const start = Math.floor(now / day) * day
  return { today: from(start, start + day), month: from(Date.UTC(year, month, 1), Date.UTC(year, month + 1, 1)) }
}

export function summary(db: SqlStorage, now: number): UsageSummary {
  expire(db, now)
  return {
    ...periods(db, now),
    ...(coinMode(db) ? {wallets: periods(db, now, true), coins: coinReport(db, now)} : {}),
    pending: db.exec<{n:number}>('SELECT count(*) AS n FROM ai_usage WHERE finished IS NULL').one().n,
    recent: db.exec<UsageSummary['recent'][number]>(`SELECT id,username,started AS time,cost AS costMicros,held AS heldMicros,
      CASE prompt_version WHEN 'rooftop_runner_edit_v1' THEN 'Edit' WHEN 'jotcade_world_v1' THEN 'Create 2D'
        WHEN 'jotcade_discuss_v1' THEN 'Discuss'
        WHEN 'jotcade_research_v1' THEN 'Web research'
        WHEN 'jotcade_art_v1' THEN 'AI art'
        WHEN 'jotcade_splash_v1' THEN 'Hero painting'
        WHEN 'jotcade_skills_v1' THEN 'Hero painting'
        WHEN 'jotcade_cast_v1' THEN 'Hero texts'
        WHEN 'jotcade_model3d_v1' THEN '3D model'
        WHEN 'jotcade_figure_v1' THEN '3D model'
        WHEN 'jotcade_spatial_environment_v1' THEN 'Environment'
        WHEN 'jotcade_creative_chat_v1' THEN 'Creative chat'
        WHEN 'jotcade_creative_v1' THEN 'Creative build'
        WHEN 'jotcade_recovery_v1' THEN 'Creative recovery'
        WHEN 'jotcade_guide_v1' THEN 'NPC chat'
        WHEN 'jotcade_guide_v2' THEN 'NPC chat'
        WHEN 'jotcade_world_edit_v1' THEN 'Edit 2D' ELSE 'Create' END AS operation,
      CASE WHEN finished IS NULL THEN 'Pending' WHEN held>0 THEN 'Needs review'
        WHEN reconciled=1 THEN 'Reconciled' WHEN success=1 THEN 'Successful' ELSE 'Failed' END AS status
      FROM ai_usage ORDER BY started DESC, rowid DESC LIMIT 30`).toArray(),
    review: db.exec<UsageSummary['review'][number]>(`SELECT id,username,started AS time,held AS heldMicros
      FROM ai_usage WHERE held>0 AND finished IS NOT NULL ORDER BY started LIMIT 100`).toArray(),
  }
}

// Failed and automatic work is free for creators, so it needs its own limit.
// Without one, a request that can never succeed could be repeated all day.
// What is still under way counts once it is known how it ended.
const freeWorkMicros=600_000,paidFreeWorkMicros=3_000_000
function tooMuchFreeWork(db:SqlStorage,username:string,now:number){
  const start=Math.floor(now/day)*day
  const {cost,coins}=db.exec<{cost:number;coins:number}>(`SELECT coalesce(sum(cost+held-coalesce(lost,0)),0) cost,coalesce(sum(coins),0) coins
    FROM ai_usage WHERE username=? AND started>=? AND finished IS NOT NULL AND coins IS NOT NULL`,username,start).one()
  return cost-coins*coinMicros>=(credits(db,username,now)>0?paidFreeWorkMicros:freeWorkMicros)
}

type Reservation = {ok:true} | {ok:false; status:number; error:string}
export function reserve(db: SqlStorage, username: string, id: string, allowance: number, now: number,
  operation: keyof typeof promptVersion = 'create', unlimited = false, reviewer = false, job?: SizedJob,
  /** Coins, for an order that is smaller than the largest of its kind. */
  most:number = coinCeilings[operation as keyof typeof coinCeilings]): Reservation {
  if (typeof id !== 'string' || !uuid.test(id)) return {ok:false, status:400, error:'Use a valid request ID.'}
  if (db.exec('SELECT 1 FROM ai_usage WHERE id=?', id).toArray().length) {
    return {ok:false, status:409, error:'This request has already been submitted.'}
  }
  const limits = policy(db)
  if (limits.paused) return {ok:false, status:503, error:'AI generation is paused. You can still preview manually.'}
  const caps=ceilings.get(db)
  if(caps)unlimited=false
  expire(db, now)
  const open=db.exec<{prompt_version:string}>('SELECT prompt_version FROM ai_usage WHERE username=? AND finished IS NULL LIMIT 12',username).toArray()
  const pending=open.filter(r=>!heroWork.includes(r.prompt_version)),aside=operation in heroOperations,painting=isPainting(operation)
  if(aside){
    if(open.length-pending.length>=paintingsAtOnce)
      return {ok:false,status:409,error:'Three paintings are already in progress. The next one can start when one of them is ready.'}
  }else if (pending.length && (!reviewer||operation!=='creativeDiscuss'||pending.length>=3||pending.some(r=>r.prompt_version!==promptVersion.creativeDiscuss))) {
    return {ok:false, status:409, error:'A generation is already running for this account.'}
  }
  const conversation=operation==='discuss' || operation==='npc' || operation==='creativeDiscuss' || operation==='research'
  let credit:string|undefined
  // Players never pay to talk to a character. That chat keeps its daily limit.
  const wallet=coinMode(db)&&!unlimited&&operation!=='npc'
  let price=0
  if(wallet){
    if(!validAmount(allowance)||!allowance)return {ok:false,status:429,error:'AI generation is disabled for this account.'}
    if(tooMuchFreeWork(db,username,now))return {ok:false,status:429,
      error:'Too many attempts did not work out today. Your coins are safe. Try again tomorrow or start from a ready-made format.'}
    if(!job?.included&&operation!=='creativeRecovery'){
      price=Math.min(operation==='cast'?most:priceOf(operation,job),job?.limit??Infinity)
      const have=balance(db,username,now)
      // A build in the queue asks again after a 409, as it does for other work that is still open.
      if(have<price&&!aside&&have+heldByPaintings(db,username)>=price)return {ok:false,status:409,error:stillHeld}
      if(have<price)return {ok:false,status:402,error:'This needs up to '+coins(price)+' and you have '+coins(have)+'. Get coins to continue.'}
    }
  } else if (!unlimited && conversation) {
    // Discussions share provider and cost limits. They have their own per-user
    // attempt limit, independent of successful generations.
    const start = Math.floor(now / day) * day
    const versions=operation==='npc'?[promptVersion.npc,'jotcade_guide_v1']:
      [promptVersion.discuss,promptVersion.creativeDiscuss,promptVersion.research]
    const attempts = db.exec<{n:number}>(`SELECT count(*) AS n FROM ai_usage
      WHERE username=? AND started>=? AND started<? AND prompt_version IN (${versions.map(()=>'?').join(',')})`,
      username, start, start + day,...versions).one().n
    if (attempts>=10) return {ok:false,status:429,error:'You have used all 10 discussion requests for today.'}
  } else if (!unlimited && operation==='creativeRecovery') {
    // Only the leased cloud queue can select this after saving a playable
    // version for this step or its follow-up regression check. Do not consume a second creator credit.
    // Provider reservations, suspension and financial ceilings still apply.
    if(!validAmount(allowance)||!allowance||allowance>20)return {ok:false,status:429,error:'AI generation is disabled for this account.'}
  } else if (!unlimited && (!validAmount(allowance) || allowance > 20 || usedToday(db, username, now) >= allowance)) {
    if(validAmount(allowance)&&allowance>0&&allowance<=20)credit=nextCredit(db,username,now)
    if(!credit)return {ok:false, status:429, error:'No generation allowance left today for this account.'}
  }
  const build=operation==='creative'||operation==='creativeRecovery'
  const hold = job && build ? buildReserveMicros[job.tier] : job && operation==='creativeDiscuss' ? planReserveMicros[job.tier] :
    operation==='figure' ? figureCost(job?.tier) : operation==='model3d' ? 25_000 : operation==='art' ? 100_000 : aside ? most*coinMicros : (operation==='creative'||operation==='creativeRecovery') ? creativeReserveMicros :
    operation==='research' ? researchReserveMicros : operation==='discuss' ? discussReserveMicros :
    operation==='world' || operation==='worldEdit' || operation==='environment' || operation==='creativeDiscuss' ? worldReserveMicros :
    conversation || operation==='runnerChat' ? chatReserveMicros : reserveMicros
  // Test mode skips the budget gate, never the reservation or metering.
  if (!unlimited) {
    if(caps){
      const start=Math.floor(now/day)*day
      const spend=db.exec<{total:number;burst:number}>(`SELECT coalesce(sum(CASE WHEN started>=? THEN cost+held ELSE 0 END),0) total,
        count(CASE WHEN started>? AND prompt_version ${aside?'':'NOT '}IN (${besides}) THEN 1 END) burst FROM ai_usage WHERE username=? AND started>=? AND started<?`,
        start,now-60000,...heroWork,username,Math.min(start,now-60000),start+day).one()
      if(spend.burst>=(aside?30:8))return {ok:false,status:429,error:'Too many requests. Try again in a minute.'}
      if(spend.total+hold>caps.user)return {ok:false,status:429,error:'Your daily AI budget is fully reserved.'}
    }
    const { today, month } = periods(db, now, coinMode(db))
    if (today.costMicros + today.heldMicros + hold > limits.dailyMicros ||
        month.costMicros + month.heldMicros + hold > limits.monthlyMicros) {
      return {ok:false, status:429, error:caps?'The shared AI budget is fully reserved.':
        wallet?'Studio reached its AI limit for now. Your coins are safe. Try again later.':'The staging budget cannot cover another generation.'}
    }
  }
  db.exec(`INSERT INTO ai_usage(id,username,started,model,rates,prompt_version,held,expires,tier,coins)
    VALUES(?,?,?,?,?,?,?,?,?,?)`, id.toLowerCase(), username, now, operation==='art'?imageModel:painting?paintModel(operation):model,
    operation==='art'||painting?imageRates:ratesVersion, promptVersion[operation], hold, job?now+jobWindow(job):null, job?.tier??null,
    coinMode(db)&&!unlimited?0:null)
  if(price)holdCoins(db,username,id.toLowerCase(),price,now)
  if(credit)db.exec('INSERT INTO studio_spend VALUES(?,?)',id.toLowerCase(),credit)
  return {ok:true}
}

export const priceOf=(operation:keyof typeof promptVersion,job?:Pick<SizedJob,'tier'>)=>operation==='creative'||operation==='creativeRecovery'?
  buildCeiling(job?.tier??'medium'):job&&operation==='creativeDiscuss'?planCeiling(job.tier):operation==='figure'?figureCeiling(job?.tier):operation==='npc'?0:coinCeilings[operation]

function reported(usage: StudioUsage | null, research:boolean): usage is StudioUsage {
  return !!usage && [usage.inputTokens, usage.cachedTokens, usage.outputTokens]
    .every(n => validAmount(n) && n <= 10_000_000) && usage.cachedTokens <= usage.inputTokens &&
    (usage.imageTokens===undefined || validAmount(usage.imageTokens) && usage.imageTokens<=usage.inputTokens) &&
    (research ? usage.webSearchCalls===0 || usage.webSearchCalls===1 : usage.webSearchCalls===undefined || usage.webSearchCalls===0)
}

export function settle(db: SqlStorage, id: string, success: boolean, usage: StudioUsage | null, now: number) {
  // Never release a research reservation from a token-only receipt. A failed
  // follow-up can still have incurred the provider's separate search fee.
  const row=db.exec<{prompt_version:string;model:string;coins:number|null}>('SELECT prompt_version,model,coins FROM ai_usage WHERE id=? AND finished IS NULL',id).toArray()[0]
  if(!row)return
  const research=row.prompt_version===promptVersion.research
  const models=usage?.models
  const priced=models?.length?modelCost(models):undefined
  if (!reported(usage,research)||models?.length&&priced===undefined) {
    // A creator never pays for an answer whose cost is unknown.
    if(row.coins!==null)charge(db,id.toLowerCase(),0)
    db.exec('UPDATE ai_usage SET finished=?,success=? WHERE id=? AND finished IS NULL', now, Number(success), id)
    return
  }
  const {inputTokens, cachedTokens, outputTokens} = usage
  // Standard USD per million tokens: $0.75 input, $0.075 cached and $4.50 output.
  // Compute in 1/40 of a microdollar and round up once per operation,
  // after combining any generation, review and repair token receipts.
  const calls=usage.webSearchCalls??0
  // A picture that was sent along costs $3 more per million than text. The small
  // model that looks for the face in a painting has its own receipt.
  const picture=([promptVersion.art,promptVersion.splash,promptVersion.skills] as string[]).includes(row.prompt_version)
  const cost = picture ? inputTokens*5 + (usage.imageTokens??0)*3 + outputTokens*30 + (priced??0) : priced!==undefined ? priced :
    row.model==='gpt-5.4-nano' ? Math.ceil(((inputTokens-cachedTokens)*20+cachedTokens*2+outputTokens*125)/100) :
    Math.ceil(((inputTokens - cachedTokens) * 30 + cachedTokens * 3 + outputTokens * 180) / 40) +
    calls*webSearchFeeMicros
  const updated = db.exec(`UPDATE ai_usage SET finished=?,success=?,held=0,cost=?,input_tokens=?,cached_tokens=?,output_tokens=?,web_search_calls=?
    WHERE id=? AND finished IS NULL`, now, Number(success), cost, inputTokens, cachedTokens, outputTokens, research?calls:null, id)
  if (!updated.rowsWritten) return
  if(models?.length&&!picture){
    const sum=(key:'inputTokens'|'cachedTokens'|'outputTokens')=>models.reduce((n,m)=>n+m[key],0)
    db.exec('UPDATE ai_usage SET model=?,rates=?,input_tokens=?,cached_tokens=?,output_tokens=? WHERE id=?',
      [...new Set(models.map(m=>m.model.replace(':long','')))].join('+'),modelRatesVersion,sum('inputTokens'),sum('cachedTokens'),sum('outputTokens'),id)
  }
  // An extra answer that broke off is booked at the most it can cost. The creator pays for what arrived.
  const lost=validAmount(usage.lost??0)?Math.min(cost,usage.lost??0):0
  const paid=row.coins===null?undefined:charge(db,id.toLowerCase(),success?coinsFor(cost-lost):0)
  if(paid||lost)db.exec('UPDATE ai_usage SET coins=coalesce(?,coins),lost=? WHERE id=?',paid??null,lost||null,id)
  return { inputTokens, cachedTokens, outputTokens, costMicros: cost, ...(research?{webSearchCalls:calls}:{}),
    ...(models?.length?{models}:{}), ...(paid===undefined?{}:{coins:paid}) }
}

/** Give the coins back when a finished request led to nothing the creator can use. */
export function refund(db:SqlStorage,id:string){
  charge(db,id.toLowerCase(),0)
  db.exec('UPDATE ai_usage SET coins=0 WHERE id=? AND coins>0',id)
}

export function reconcile(db: SqlStorage, id: string, actualMicros: number): boolean {
  if (!validAmount(actualMicros) || !uuid.test(id)) return false
  return db.exec(`UPDATE ai_usage SET cost=?,held=0,reconciled=1
    WHERE id=? AND finished IS NOT NULL AND held>0`, actualMicros, id).rowsWritten > 0
}
