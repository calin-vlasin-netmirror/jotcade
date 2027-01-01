import {backupRequest,backupURL} from './backup'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import {freshSalt,hashPassword as heavyHash,isNeeded,resultKB,unpack,withOffer,type Done} from './heavyWork'
import {collectionOwner} from '../../src/creatorBrowse'
import type { DurableObjectState, SqlStorage, R2Bucket } from '@cloudflare/workers-types'
import {artLibrary,cleanupArtwork,fetchArtwork,finishArtwork,orderOutcome} from './artwork'
import { editSnapshot, games, initGames, nextGameExpiry, purgeExpiredGames, removeUserGames, resolveRelease } from './games'
import { claimChat, dismissRecovery, finishChat, prepareChat, readChat, localTurn, savedRequests, validChat } from './chat'
import { initRecovery, nextRecoveryExpiry, pruneChangedRecoveries, purgeExpiredRecoveries, recoveryKiB } from './buildRecovery'
import {checkQuickChat,readBuildChat} from './buildThreads'
import {projectNotes,projectRequests} from './projectDirection'
import {advanceBuild,advanceQueue,buildAction,initBuilds,nextBuild,trashBuilds,remember,type CloudEnv} from './cloudBuilds'
import { commerceOpen, productionBuild } from '../deploymentTarget'
import {admit,forgetInvited,initInvites} from './invites'
import {refuseAge,type AgeEnv} from './ageRule'
import {alertSent,alertURL,alertsDue,incidentURL,initAlerts,recordIncident,type Outside} from './alerts'
import {initModeration,releasePolicy,screenRequest,type Gate} from './moderation'
import {directorDoc} from './directorStore'
import { worldGame } from '../../src/catalog'
import { initOwner, invitation, isOwner, ownerAccess, unlockedOwner, type AdminEnv } from './owner'
import {exchange} from './exchange'
import {openMarketOrder} from './marketLedger'
import {marketDue,marketEvent,marketNext,marketRequest,processMarket,type MarketJob} from './marketFlow'
import {MarketStripe} from './marketStripe'
import {initPlayers, playerBadge, profile, progress} from './progress'
import {MAX_REPLAY_KIB} from '../../src/creative/tape'
import {initArena,arenaAdmission} from './arenaRegistry'
import {duoAdmission,initDuo} from './duoRegistry'
import {cupResult} from './duoCup'
import {social,initSocial} from './social'
import {initRooms,room} from './rooms'
import {initLibrary, library} from './library'
import {member,receiveMember,openClubOrder,detachClubOwner} from './billing'
import {discover} from './discovery'
import {initInsights,creatorInsights} from './insights'
import {initExperiments,experiment} from './experiments'
import {initSponsors,sponsorAction,sponsorReceipt} from './sponsors'
import {confirmCheckout} from './connectRouting'
import {creatorConnectAction,saveCreatorConnect} from './creatorConnect'
import {initCreatorPayouts,payoutAction} from './creatorPayouts'
import {creatorRefundAction,recordRefund} from './connectRefunds'
import {coinMode,credits,settleOrder,studioOrder,setCreditMode} from './studioCredits'
import {balance as wallet,coinStatus,heldByPaintings,stillHeld,tryCoins} from './coins'
import {affordable,buildCeiling,coins} from '../../src/coins'
import {complexityOf} from '../../src/complexity'
import {asksComplex,requestText,sourceSize,type Tier} from '../../src/modelTiers'
import {checkoutMode,type PlanEnv} from './planCheckout'
import {coinSetup,managed,type CoinEnv} from './coinShop'
import {coinReceipt} from './coinLedger'
import {initReviewRounds,handleReviews} from './reviewRounds'
import {initGameIssues} from './gameIssues'
import {identityRoute, initIdentity, loginName, validHandle} from './identity'
import {available,deliver,type Mail,type Providers} from './providers'
import { initAdmin, userLimit } from './admin'
import { expire, initUsage, policy, reserve, settle, usedToday, type BudgetEnv } from './usage'
import {checkpoint,checkpointURL} from './operations'
import {initTesters,openSite,testerFor,trust,unlimitedFor,type OpenAccessEnv} from './openAccess'
import {spatialOnly} from '../spatial'
import { beginNpc, finishNpc, initNpc } from './npc'
import type { StudioUsage } from '../../src/admin-types'
import {appHistory,initAppReleases} from './appReleases'
import {contestPlan,contestTapeKB,initCampaigns,nextCampaignWipe,organise,publicCampaign,wipeCampaigns} from './campaigns'
import {storefront} from './storefront'
import type {Deployment} from './deployment'

const cookieName = '__Host-jotcade'
const lifetime = 7 * 86400
const digest = (value: string) => createHash('sha256').update(value).digest('hex')
const hashPassword = (password: string, salt: string) => Buffer.from(heavyHash(password,salt),'hex')
const fail = (error: string, status = 400) => Response.json({ error }, { status })

function logged(username: string | null, session = '') {
  return Response.json({ username }, {
    headers: { 'Set-Cookie': cookieName + '=' + session + '; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + (session ? lifetime : 0) },
  })
}

async function readBody(req: Request, limit: number) {
  if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return null
  const reader = req.body?.getReader()
  if (!reader) return null
  const buffer = new Uint8Array(limit)
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (size + value.length > buffer.length) { await reader.cancel(); return null }
      buffer.set(value, size)
      size += value.length
    }
    const data: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size)))
    return data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : null
  } catch { return null }
}

// This object is private to the site Worker. All SQL and ownership decisions run synchronously.
export class StudioStore {
  private sql: SqlStorage
  constructor(private state: DurableObjectState,private env:AdminEnv & Providers & PlanEnv & CoinEnv & BudgetEnv & CloudEnv & OpenAccessEnv & {ART_BUCKET?:R2Bucket;MODERATION?:string;ALERT_EMAIL?:string} & AgeEnv={}) {
    const db = this.sql = state.storage.sql
    db.exec('CREATE TABLE IF NOT EXISTS accounts (username TEXT PRIMARY KEY, salt TEXT NOT NULL, verifier TEXT NOT NULL)')
    db.exec('CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, username TEXT NOT NULL, expires INTEGER NOT NULL)')
    db.exec('CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires)')
    db.exec('CREATE TABLE IF NOT EXISTS attempts (bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL)')
    initGames(db)
    initPlayers(db)
    if(!productionBuild)initTesters(db,this.env)
    initArena(db)
    initDuo(db)
    initSocial(db)
    initRooms(db)
    initLibrary(db)
    initReviewRounds(db)
    initGameIssues(db)
    initIdentity(db)
    initOwner(db)
    initAdmin(db)
    initUsage(db,this.env)
    // Only the full StudioStore owns both sessions and metered chat builds.
    // The game-only schema must remain usable without an account/session store.
    initRecovery(db)
    initBuilds(db)
    initInsights(db)
    initExperiments(db)
    initSponsors(db)
    initCreatorPayouts(db)
    initNpc(db)
    initAppReleases(db)
    initCampaigns(db)
    initInvites(db)
    initModeration(db,this.env)
    initAlerts(db,env.ALERT_EMAIL)
  }

  // The object also wakes when nobody opens My Games. Never extend another
  // creator's 30-day deadline when a later deletion arrives.
  private async scheduleTrash() {
    let next=nextGameExpiry(this.sql)
    const build=nextBuild(this.sql)
    if(build!==null)next=Math.min(next??Infinity,build)
    const recovery=nextRecoveryExpiry(this.sql)
    if(recovery!==null)next=Math.min(next??Infinity,recovery)
    const contest=nextCampaignWipe(this.sql)
    if(contest!==null)next=Math.min(next??Infinity,contest)
    const market=marketNext(this.sql)
    if(market!==null&&checkoutMode(this.env)==='test')next=Math.min(next??Infinity,market)
    if (this.env.ART_BUCKET) {
      const cleanup=this.sql.exec<{time:number|null}>('SELECT min(after_time) AS time FROM art_cleanup').one().time
      if (cleanup!==null) next=Math.min(next??Infinity,Math.max(cleanup,Date.now()+10000))
    }
    if(next!==null)await this.state.storage.setAlarm(Math.max(Date.now()+1000,next))
  }

  async alarm() {
    this.state.storage.transactionSync(()=>{
      const now=Date.now()
      purgeExpiredGames(this.sql,now)
      purgeExpiredRecoveries(this.sql,now)
      wipeCampaigns(this.sql,now)
    })
    if(checkoutMode(this.env)==='test'){
      const provider=new MarketStripe(this.env.STRIPE_TEST_SECRET!)
      for(const job of marketDue(this.sql,Date.now()))await processMarket(this.state.storage,provider,job)
    }
    if (this.env.ART_BUCKET) await cleanupArtwork(this.sql,this.env.ART_BUCKET)
    try{
      await advanceQueue(this.state.storage,this.env,()=>this.scheduleTrash())
    }finally{await this.scheduleTrash()}
  }

  private limited(bucket: string, max: number, ttl: number, now: number, cost = 1) {
    const { hits } = this.sql.exec<{hits:number}>(`INSERT INTO attempts VALUES (?, ?, ?)
      ON CONFLICT(bucket) DO UPDATE SET
      hits=CASE WHEN expires<=? THEN excluded.hits ELSE hits+excluded.hits END,
      expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING hits`,
    digest(bucket), cost, now+ttl, now, now).one()
    return hits > max
  }

  async fetch(req: Request): Promise<Response> {
    if(req.method==='GET'&&req.url===checkpointURL)return checkpoint(this.state,Date.now(),this.env.STAGING_TEST_MODE==='open'&&!openSite(this.env))
    // Only the scheduled handler builds this address. The site never forwards it from a visitor.
    if(req.method==='GET'&&req.url.startsWith(backupURL))return backupRequest(this.sql,String(this.state.id),req.url)
    if(req.method==='POST'&&(req.url===alertURL||req.url===incidentURL)){
      const body=await req.json() as {outside?:Outside;sent?:string[];place?:string;error?:string},now=Date.now()
      return this.state.storage.transactionSync(()=>{
        if(req.url===incidentURL)recordIncident(this.sql,body.place,body.error,now)
        else if(body.sent)alertSent(this.sql,body.sent,now)
        else return Response.json(alertsDue(this.sql,body.outside??{},now))
        return Response.json({ok:true})
      })
    }
    const path = new URL(req.url).pathname
    // Creative games can upload a full offline run at four ASCII bytes per tick.
    const replay=/^\/api\/(?:player\/progress\/(?:[a-z0-9-]{1,64}|u\/[a-f0-9]{32})|reviews\/[a-z0-9-]{1,64}\/finish)$/.test(path)
    const settlementKB=24+recoveryKiB
    const contestSlug=/^\/api\/c\/([a-z0-9-]{1,64})$/.exec(path)?.[1]
    const maxKB=replay?MAX_REPLAY_KIB:contestSlug?contestTapeKB:path==='/api/campaigns'?64:/^\/api\/games(?:\/[a-f0-9-]{36})?$/.test(path)?184:path==='/api/artwork'?864:path==='/internal/settle'?settlementKB:
      path==='/api/builds'?64:path.endsWith('/development')?40:path==='/internal/reserve'||path==='/internal/app-releases'||path==='/internal/coin-sale'||path.endsWith('/director')?16:8
    // The large payload is only reachable through a private, server-constructed request.
    if (path==='/internal/artwork' && req.method==='POST') {
      const receipt=await readBody(req,5*1024*1024)
      if (!receipt) return fail('Invalid art response.')
      try { return await finishArtwork(this.state,this.env.ART_BUCKET,receipt) }
      finally { if (this.env.ART_BUCKET) await this.scheduleTrash() }
    }
    // Only the site Worker sets this header, see heavyWork.ts.
    const helper=req.method==='POST'?req.headers.get('X-Work'):null
    let offer:Done|undefined=helper==='ask'?{results:{}}:undefined
    let body = req.method === 'POST' ? await readBody(req,(helper==='done'?maxKB*2+resultKB:maxKB)*1024) : {}
    if(helper==='done'){
      const packed=unpack(body)
      offer=packed?.done
      body=packed?await readBody(new Request(req.url,{method:'POST',headers:{'Content-Type':'application/json'},body:packed.body}),maxKB*1024):null
    }
    if (!body) return fail('Send a valid JSON object up to '+maxKB+' KB.')
    if(path==='/internal/app-releases' && req.method==='POST' && Array.isArray(body.active)){
      const active=body.active as Deployment[]
      return this.state.storage.transactionSync(()=>appHistory(this.sql,active))
    }
    const token = req.headers.get('cookie')?.match(/(?:^|;\s*)__Host-jotcade=([a-f0-9]{64})(?:;|$)/)?.[1]
    const ip = req.headers.get('X-Visitor') || 'unknown'
    if (path.startsWith('/api/artwork/') && req.method==='GET') {
      const creator=token && this.sql.exec<{username:string}>(`SELECT s.username FROM sessions s
        LEFT JOIN player_sessions p ON p.token=s.token WHERE s.token=? AND s.expires>? AND p.token IS NULL`,
        digest(token),Date.now()).toArray()[0]?.username
      return fetchArtwork(this.sql,creator||null,path.slice('/api/artwork/'.length),this.env.ART_BUCKET,req.headers.get('If-None-Match'))
    }
    let gate:Gate|undefined
    if(req.method==='POST'&&token&&releasePolicy(this.sql).active){
      const at=Date.now()
      const who=this.sql.exec<{username:string}>('SELECT username FROM sessions WHERE token=? AND expires>?',digest(token),at).toArray()[0]?.username
      const screened=who?await screenRequest(this.sql,this.env,who,path,body,at,cost=>this.limited('screen:'+who,60,3600000,at,cost)):undefined
      if(screened instanceof Response)return screened
      gate=screened?.gate
    }
    const notifications:Mail[]=[]
    let scheduleRecovery=false
    let waiting:{owner:string;id:string}|undefined
    const answer=withOffer(offer,()=>this.state.storage.transactionSync(():Response|MarketJob => {
      const now = Date.now()
      const db = this.sql
      const openTo=(user?:string|null)=>unlimitedFor(db,this.env,user)
      // Coins can have a Stripe account of their own. The market keeps its own switch.
      const shop=coinSetup(this.env),planMode=shop?'test':checkoutMode(this.env)
      setCreditMode(db,planMode)
      const publicPlayer = path.startsWith('/api/player/')
      // Contest pages also run inside other sites, so they never use the account cookie.
      if(contestSlug)return publicCampaign(db,req.method,contestSlug,body,now,(bucket,max,ttl,cost)=>this.limited(bucket+':'+ip,max,ttl,now,cost),
        owner=>contestPlan(db,owner,now,openTo(owner)))
      const product=!commerceOpen?null:/^\/api\/market(?:\/([a-f0-9-]{36}))?$/.exec(path)
      if(product){
        if(this.limited('market:'+ip,120,60000,now))return fail('Try again in a minute.',429)
        return storefront(db,req.method,product[1],body)
      }
      const identity = token ? db.exec<{username:string;limited:number}>(
        'SELECT s.username,(p.token IS NOT NULL) limited FROM sessions s LEFT JOIN player_sessions p ON p.token=s.token WHERE s.token=? AND s.expires>?', digest(token), now,
      ).toArray()[0] : undefined
      const username = identity && (!identity.limited || publicPlayer) ? identity.username : null
      const unlimited=openTo(identity?.username)
      const marketEnabled=checkoutMode(this.env)==='test'
      if(req.method==='POST'&&(path==='/api/games/exchange'||path==='/api/player/store')&&
        (body.action==='stripe'||body.action==='stripeStatus'||body.action==='resolve'&&body.refund===true)){
        if(!username||userLimit(db,username).suspended)return fail('Use an active account.',403)
        if(this.limited('market-payment:'+username,45,60000,now))return fail('Try again in a minute.',429)
        if(!marketEnabled&&body.action!=='resolve')return fail('Stripe sandbox is unavailable.',503)
        const result=marketEnabled?marketRequest(db,username,!publicPlayer,body,now):undefined
        if(result)return result
      }
      if(req.method==='POST'&&path==='/internal/connect-checkout')return confirmCheckout(db,body)
      if(req.method==='POST'&&path==='/internal/pending-sponsors'){
        const buyer=body.buyer===true
        const actor=buyer?identity?.username:username
        if(!actor||userLimit(db,actor).suspended||checkoutMode(this.env)!=='test'||
          this.limited('sponsor-sync:'+actor,12,60000,now))return Response.json([])
        return Response.json(db.exec(`SELECT b.token,s.session FROM sponsor_bookings b JOIN connect_sessions s USING(token)
          WHERE b.${buyer?'buyer':'owner'}=? AND b.mode='test' AND b.paid IS NULL AND b.voided=0
          ORDER BY b.created DESC LIMIT 3`,actor).toArray())
      }
      if(req.method==='POST'&&path==='/internal/connect-refund')return recordRefund(db,body,now)
      if(req.method==='POST'&&(path==='/api/games/connect'||path==='/api/games/payouts'||
        path==='/api/games/refund'||path==='/internal/creator-connect')){
        if(!username||userLimit(db,username).suspended)return fail('Sign in as a creator to manage payouts.',403)
        if(checkoutMode(this.env)!=='test')return fail('Stripe Connect sandbox is unavailable.',503)
        if(path==='/internal/creator-connect')return saveCreatorConnect(db,username,body,now)
        if(this.limited('connect:'+username,24,60000,now))return fail('Try again in a minute.',429)
        if(path==='/api/games/connect')return creatorConnectAction(db,username,body,now)
        if(path==='/api/games/payouts')return payoutAction(db,username,body,now)
        return creatorRefundAction(db,username,body,now)
      }
      if(req.method==='POST'&&path==='/internal/membership')return receiveMember(db,body)
      if(req.method==='POST'&&path==='/internal/coin-sale')return shop?coinReceipt(db,body,now):fail('Payments disabled.',403)
      if(req.method==='POST'&&path==='/internal/studio-receipt'){
        const mode=checkoutMode(this.env)
        if(body.action==='marketSync')return marketEnabled?marketEvent(db,body):fail('Stripe sandbox is unavailable.',503)
        if(body.action==='reverse'&&typeof body.reference==='string'){
          const match=db.exec<{token:string}>('SELECT token FROM market_sales WHERE payment=?',body.reference).toArray()[0]
          if(match&&marketEnabled)return {...match,webhook:true}
        }
        if(body.action==='connectRefund')return recordRefund(db,body,now)
        if(body.action==='sponsor'||body.action==='sponsorExpire')return sponsorReceipt(db,body,mode)
        if(body.action==='reverse'&&typeof body.reference==='string')
          db.exec('UPDATE sponsor_bookings SET voided=1 WHERE mode=? AND payment=?',mode,body.reference)
        return settleOrder(db,body,mode)
      }
      if(req.method==='POST'&&(path==='/api/games/sponsors'||path==='/api/player/sponsors'||path==='/api/games/insights')){
        if(!publicPlayer&&!username||username&&userLimit(db,username).suspended)return fail('Sign in to continue.',403)
        if(this.limited('insights:'+(username||ip),60,60000,now))return fail('Try again in a minute.',429)
        if(path==='/api/games/insights')return body.action==='lab'?experiment(db,username!,body,now):creatorInsights(db,username!,body.project,now)
        if(publicPlayer&&body.action!=='status'&&body.action!=='book')return fail('Creator access required.',403)
        return sponsorAction(db,username,body,checkoutMode(this.env),this.env.STRIPE_TEST_DESTINATIONS,now,true)
      }
      if(req.method==='POST'&&path==='/api/creator/plans'){
        if(!username||userLimit(db,username).suspended)return fail('Sign in as a creator to manage billing.',401)
        if(body.action==='checkout'&&!unlimited&&(userLimit(db,username).allowance??policy(db).defaultAllowance)===0)
          return fail('Generation is disabled for this account. Checkout is unavailable.',403)
        if(this.limited('plans:'+username,24,60000,now))return fail('Try again in a minute.',429)
        const tester=testerFor(db,this.env,username)
        if(body.action==='coins'){
          if(!coinMode(db)||!tester||typeof body.on!=='boolean')return fail('This account already uses coins.',409)
          tryCoins(db,username,body.on)
          return Response.json({ok:true})
        }
        // Coins of an order that nobody waits for any more come back first.
        expire(db,now)
        return studioOrder(db,username,body,now,planMode,unlimited,
          coinMode(db)?coinStatus(db,username,tester,!unlimited,now):undefined,shop?managed:'')
      }
      // Older clients read personalRemaining as a number of builds.
      const remaining=(name:string,allowance:number)=>{
        if(!coinMode(db))return {personalRemaining:allowance===0?0:Math.max(0,allowance-usedToday(db,name,now))+credits(db,name,now)}
        const have=allowance===0?0:wallet(db,name,now),held=allowance===0?0:heldByPaintings(db,name)
        return {coins:have,personalRemaining:Math.min(20,have),...(held?{held}:{})}
      }
      if(req.method==='POST'&&path==='/api/player/membership'){
        if(!username||userLimit(db,username).suspended)return fail('Sign in to manage club access.',401)
        if(this.limited('club:'+username,20,60000,now))return fail('Try again in a minute.',429)
        return member(db,username,body,now,this.env.STRIPE_TEST_DESTINATIONS??'{}')
      }
      if(path==='/internal/duo-result' && req.method==='POST')return cupResult(db,body,now)
      if(path==='/internal/duo' && req.method==='POST'){
        const creates=body.mode!=='join'&&(body.mode!=='cup'||body.op==='create')
        if(this.limited('duo:'+ip,60,60_000,now)||creates&&this.limited('duo-create:'+ip,10,60_000,now))
          return fail('Too many room requests. Try again shortly.',429)
        return duoAdmission(db,identity?.username,body,now)
      }
      if(path==='/internal/arena' && req.method==='POST'){
        // Result settlement and queue occupancy are internal ArenaRoom messages only.
        if(body.mode!=='result' && body.mode!=='queue' && this.limited('arena:'+ip,90,60_000,now))return fail('Too many arena requests.',429)
        if((body.mode==='private'||body.mode==='quick') && this.limited('arena-create:'+ip,12,60_000,now))
          return fail('Wait a moment before creating another room.',429)
        return arenaAdmission(db,identity?.username,body,now)
      }
      if(req.method==='POST' && path==='/api/npc'){
        return beginNpc(db,identity?.username,!!username,body,now,unlimited)
      }
      if(req.method==='POST' && path==='/internal/npc'){
        return finishNpc(db,identity?.username,!!username,body,now)
      }
      // Internal calls originate in the site Worker only. A logout during an active
      // generation must not prevent settlement of a committed reservation.
      if (path === '/internal/settle' && req.method==='POST' && typeof body.id==='string') {
        const actor=username ?? unlockedOwner(db,body.id,now)
        const open=openTo(actor)
        const turn=body.success===true && body.chat!==undefined ? finishChat(db,actor,body.id,body,open,
          username && token && body.recovery ? digest(token) : undefined) : undefined
        const usage=settle(db,body.id,body.success===true && !(turn instanceof Response),
          (body.usage ?? null) as StudioUsage|null,now)
        if (turn instanceof Response) return turn
        scheduleRecovery=turn?.recoverable===true
        const allowance=actor ? userLimit(db,actor)?.allowance ?? policy(db).defaultAllowance : 0
        return Response.json({ok:true,usage,...turn,
          ...(open ? {personalRemaining:20} : actor ? remaining(actor,allowance) : {personalRemaining:0})})
      }
      const renew=(handle:string,limited=publicPlayer) => {
        if (token) db.exec('DELETE FROM sessions WHERE token=?', digest(token))
        const next = randomBytes(32).toString('hex')
        const hash = digest(next)
        db.exec('INSERT INTO sessions VALUES (?,?,?)', hash, handle, now + lifetime*1000)
        if(limited) db.exec('INSERT INTO player_sessions VALUES(?)',hash)
        return {response:logged(handle,next),hash}
      }
      const currentPassword=(password:unknown)=>{
        if(typeof password!=='string'||password.length<15||password.length>128||!identity)return false
        const record=db.exec<{salt:string;verifier:string}>(
          'SELECT salt,verifier FROM accounts WHERE username=?',identity.username).one()
        return timingSafeEqual(hashPassword(password,record.salt),Buffer.from(record.verifier,'hex'))
      }
      const reviews = /^\/api\/reviews\/([a-z0-9-]{1,64})(?:\/(start|finish|claim|issue))?$/.exec(path)
      if (reviews) {
        const actor = identity?.username ?? null
        return handleReviews(db,req,actor,reviews[1],reviews[2],body,now,(bucket,max,ttl,cost)=>
          this.limited('reviews:'+bucket+':ip:'+ip,actor?max*3:max,ttl,now,cost) ||
          (!!actor && this.limited('reviews:'+bucket+':account:'+actor,max,ttl,now,cost)))
      }
      if(path.startsWith('/api/auth/')||path==='/internal/google'){
        return identityRoute(db,this.env,path,req.method,body,identity?.username??null,ip,now,{
          limited:this.limited.bind(this),password:currentPassword,hash:(p,s)=>hashPassword(p,s).toString('hex'),
          renew:(name,limited)=>renew(name,limited).response,queue:mail=>notifications.push(mail),
        },req.headers.get('cookie'))
      }
      if (path.startsWith('/api/admin')) {
        // Closing a contest starts the countdown for its personal data.
        scheduleRecovery=body.action==='contestDecision'
        return ownerAccess(db,this.env,path,req.method,body,username,digest(token??''),now,
          ()=>this.limited('second-factor:'+ip,15,300000,now)||this.limited('second-factor:'+username,8,300000,now),
          currentPassword,()=>renew(username!),available(this.env).email?mail=>notifications.push(mail):undefined)
      }
      if(path==='/internal/allowance'||path==='/internal/reserve'){
        // A page that closes leaves its orders open. Their coins come back before anybody looks at the balance.
        expire(db,now)
        const limits=policy(db)
        const user=username?userLimit(db,username):null
        const allowance=user?.allowance??limits.defaultAllowance
        if(path==='/internal/allowance'){
          if(unlimited) return Response.json({paused:limits.paused,personalRemaining:20,unlimited:true})
          return Response.json({paused:limits.paused,...(username?remaining(username,allowance):{})})
        }
        if(!username || user?.suspended)return fail('Log in before generating a game.',401)
        if(typeof body.id!=='string')return fail('A request ID is required.')
        const editing=body.projectId!==undefined || body.version!==undefined
        let base
        if(editing) {
          if(typeof body.projectId!=='string' || typeof body.version!=='number' ||
            !Number.isSafeInteger(body.version) || body.version<1) return fail('Choose a saved game version.')
          base=editSnapshot(db,username,body.projectId,body.version)
          if(base instanceof Response)return base
        }
        if(body.reviewer===true){
          if(!base||(!body.director&&(!worldGame(base.config)||!(base.config.creative||base.config.arena))))return fail('Select a saved Creative project.')
          const check=reserve(db,username,body.id,allowance,now,'creativeDiscuss',unlimited,true)
          if(!check.ok)return fail(check.error,check.status)
          if(body.director===true){
            const doc=directorDoc(db,body.projectId as string)
            const recent=db.exec<{prompt:string;action:string}>('SELECT prompt,action FROM studio_turns WHERE thread=? ORDER BY position DESC LIMIT 5',
              body.projectId).toArray().reverse().map(t=>({request:t.prompt.slice(0,400),action:t.action}))
            return Response.json({base,brief:doc?.brief,plan:doc?.steps.map(s=>({title:s.title,markedDone:s.done})),recent})
          }
          return Response.json({base})
        }
        const {chat}=body
        if (chat!==undefined && (!validChat(chat) || (editing ? body.mode!==undefined :
          body.mode!==(chat.action==='build'?'world':undefined)))) return fail('Invalid Studio conversation.')
        const creative=body.dimension==='creative'
        if(creative && (!chat || (base && !(worldGame(base.config)&&(base.config.scene3d?.maze || base.config.creative || base.config.arena)))))
          return fail('Choose a Creative project or a first-person maze.')
        if(!creative && (chat?.action==='plan'||(base && worldGame(base.config)&&(base.config.creative||base.config.arena))))return fail('Switch to Creative mode.')
        if(chat){
          const conflict=checkQuickChat(db,username,chat.thread)
          if(conflict)return conflict
        }
        const context=chat && prepareChat(db,username,chat,body.projectId,unlimited,creative,body.prompt)
        if (context instanceof Response) return context
        if (context && chat && chat.action==='build' && base && worldGame(base.config) && (!creative || base.config.creative) &&
            typeof body.version==='number' && typeof body.prompt==='string' && body.prompt.length<=500) {
          const local=localTurn(db,username,body.id,chat,body.version,base.config,body.prompt,context.history,unlimited)
          if (local instanceof Response) return local
          if (local) return Response.json({local,...remaining(username,allowance)})
        }
        const spatial=base && worldGame(base.config) && (creative ? base.config.creative && base.config.creative.format!=='2d' :
          base.config.scene3d?.maze) && chat?.action==='build' && typeof body.prompt==='string' && spatialOnly(body.prompt,context?.history)
        const operation=spatial?'environment':chat?.search?'research':creative?(chat?.action==='build'?'creative':'creativeDiscuss'):chat?.action==='discuss'?'discuss':
          base ? (worldGame(base.config)?'worldEdit':chat?'runnerChat':'edit') : body.mode==='world'?'world':'create'
        // Only the ledger chooses the model. The site worker forwards the choice.
        let tier:Tier|undefined
        if(operation==='creative'){
          const chosen=asksComplex(body.size)
          // The whole messages, as on the page. What goes to the AI can be shorter.
          const wanted=chosen?'complex':complexityOf(requestText(String(body.brief??body.prompt??''),chat&&savedRequests(db,chat.thread)),sourceSize(base?.config))
          const have=coinMode(db)&&!unlimited?wallet(db,username,now):Infinity
          // The price on the button is the most that this build can cost. A smaller model never starts without a word.
          const shown=chosen?buildCeiling('complex'):Number(body.coins??0)
          tier=affordable(wanted,Math.min(have,shown||Infinity),buildCeiling)
          const less=!tier||tier!==wanted&&buildCeiling(tier)<shown
          const soon=less&&affordable(wanted,have+heldByPaintings(db,username),buildCeiling)
          if(soon&&(buildCeiling(soon)>=shown||!tier&&!chosen))return fail(stillHeld,409)
          if(chosen&&tier!=='complex')return fail('A complex build needs up to '+coins(buildCeiling('complex'))+' and you have '+coins(have)+'. Get coins or choose Auto.',402)
          if(!tier)return fail('This build needs up to '+coins(buildCeiling('simple'))+' and you have '+coins(have)+'. Get coins to continue.',402)
          if(less)return fail('The price changed. Check it and start again.',409)
        }
        const check=reserve(db,username,body.id,allowance,now,operation,unlimited,false,tier&&{tier,background:false})
        if (!check.ok) return fail(check.error,check.status)
        if (chat) claimChat(db,username,chat.thread,body.id)
        // prepareChat + editSnapshot bound this thread to this owner's exact draft.
        const designBrief=base&&chat?projectNotes(directorDoc(db,chat.thread)?.brief,
          creative&&worldGame(base.config)&&base.config.creative?.format?remember(db,chat.thread):undefined,
          projectRequests(db,chat.thread)):undefined
        return Response.json({ok:true,base,chat:context,designBrief:designBrief||undefined,tier,wallet:coinMode(db)&&!unlimited||undefined})
      }
      if(path==='/internal/export'){
        // The converter starts a container. Without the gate anyone can ask for one.
        if(!username||userLimit(db,username).suspended)return fail('Sign in to export.',401)
        if(!unlimited&&openSite(this.env)&&(this.limited('export:'+username,6,3600000,now)||this.limited('export:'+ip,12,3600000,now)))
          return fail('You have reached the export limit for this hour. Download the Blender kit instead.',429)
        return Response.json({username})
      }
      if (path === '/api/session' && req.method === 'GET') {
        return Response.json({ username, ...(username && isOwner(db,username) ? {owner:true} : {}) })
      }
      if((path==='/api/player/discover'||path==='/api/games/discover')&&req.method==='POST'){
        if((body.action==='settings'||body.action==='readSettings')!==(path==='/api/games/discover'))return fail('Invalid request.',403)
        if(username&&userLimit(db,username).suspended)return fail('Account suspended.',403)
        if(this.limited('discover:'+(username||ip),90,60000,now))return fail('Please wait a minute.',429)
        if(username&&(body.action==='comment'||body.action==='reportComment')&&this.limited('discussion:'+username,12,600000,now))return fail('Please wait before posting or reporting again.',429)
        return discover(db,username,body,now)
      }
      if(publicPlayer){
        if(path==='/api/player/achievements'&&req.method==='POST'){
          if(!username||userLimit(db,username).suspended)return fail('Log in to sync badges.',401)
          if(this.limited('badges:'+username,60,60000,now))return fail('Try again in a minute.',429)
          const {slug,release,mask=0}=body
          if(typeof slug!=='string'||slug.length>66||typeof mask!=='number'||!Number.isInteger(mask)||mask<0||mask>7)return fail('Invalid badge.')
          const live=resolveRelease(db,slug)
          if(!live||live.release.number!==release||!worldGame(live.config)||!live.config.creative?.format)
            return fail('Reload the current release to sync badges.',409)
          const player=profile(db,username).id
          const game=live.release.gameId
          // Cosmetic progress only. Never use client-reported badges to award rating or currency.
          if(mask)db.exec('INSERT INTO player_badges VALUES(?,?,?) ON CONFLICT(player,game) DO UPDATE SET mask=mask|excluded.mask',player,game,mask)
          return Response.json({mask:db.exec<{mask:number}>('SELECT mask FROM player_badges WHERE player=? AND game=?',player,game).toArray()[0]?.mask??0})
        }
        if(path==='/api/player/social'&&req.method==='POST'){
          if(!username||userLimit(db,username).suspended)return fail('Log in to manage invitations.',401)
          if(this.limited('social:'+username,45,60000,now))return fail('Try again in a minute.',429)
          return social(db,profile(db,username).id,body,now)
        }
        if(path==='/api/player/store'&&req.method==='POST'){
          if(!username)return fail('Log in to use test coins.',401)
          if(this.limited('store:'+username,45,60000,now))return fail('Take a short break and try again.',429)
          return exchange(db,username,body,now,undefined,{enabled:marketEnabled})
        }
        if(path==='/api/player/challenge' && req.method==='POST'){
          if(!username || userLimit(db,username).suspended)return fail('Log in to join a challenge.',401)
          if(this.limited('challenge:'+username,45,60000,now))return fail('Try again in a minute.',429)
          return room(db,profile(db,username).id,body,now)
        }
        if(['/api/player/dashboard','/api/player/profile','/api/player/favorite'].includes(path)){
          if(username&&req.method==='POST'&&this.limited('profile:'+username,90,60000,now))return fail('Try again later.',429)
          return library(db,username,path,req.method,body,now)
        }
        if(path==='/api/player/session' && req.method==='GET'){
          return Response.json({player:username?playerBadge(db,profile(db,username)):null})
        }
        if(path.startsWith('/api/player/progress/')){
          if(username && req.method==='POST' && this.limited('save:'+username,60,60000,now)){
            return fail('Too many saves. Wait a minute and retry.',429)
          }
          return progress(db,username,path.slice('/api/player/progress/'.length),req.method==='POST'?body:null,now)
        }
      }
      const visitor = path === '/api/explore' || (req.method==='GET'&&!!collectionOwner(path)) || path.startsWith('/api/play/')
      if (visitor) {
        if (req.method === 'POST' && this.limited('play:' + ip, 120, 60000, now)) return fail('Try again later.', 429)
        return games(db, req.method, path, body, null)
      }
      const authPath=publicPlayer?path.replace('/api/player/','/api/'):path
      if (req.method === 'POST' && (authPath === '/api/signup' || authPath === '/api/login' || authPath === '/api/account/delete')) {
        db.exec('DELETE FROM attempts WHERE expires<=?', now)
        db.exec('DELETE FROM sessions WHERE expires<=?', now)
        const deleting = authPath === '/api/account/delete'
        if (deleting && !username) return fail('Please log in first.', 401)
        const entered=typeof body.username === 'string' ? body.username.trim().toLowerCase() : ''
        const handle = deleting ? username : authPath==='/api/login'?loginName(db,entered):entered
        const password = body.password
        if (!handle || (!(authPath==='/api/login'&&handle==='@')&&!validHandle(handle))) {
          return fail('Choose a username of 3–24 letters, digits or underscores.')
        }
        if (typeof password !== 'string' || password.length < 15 || password.length > 128 || !password.trim()) {
          return fail('Use a password of 15–128 characters.')
        }
        if ((publicPlayer||openSite(this.env)) && authPath==='/api/signup' && this.limited('player-signup:'+ip,8,15*60000,now)) {
          return fail('Too many registrations. Please try later.',429)
        }
        if (this.limited('auth:'+ip, 35, 15*60000, now) ||
            this.limited('auth:'+ip+':'+handle, 10, 5*60000, now)) return fail('Too many attempts. Please try later.', 429)
        const record = db.exec<{salt:string;verifier:string}>(
          'SELECT salt,verifier FROM accounts WHERE username=?', handle,
        ).toArray()[0]
        if (authPath === '/api/signup') {
          if (record) return fail('That username is already taken.', 409)
          const tooYoung=refuseAge(this.env,body.born,req.headers.get('cookie'),now)
          if(tooYoung)return tooYoung
          if(!publicPlayer){
            const refused=admit(db,this.env,handle,body.invite,now,invitation(this.env,body.invite,now))
            if(refused)return refused
          }
          const salt = freshSalt()
          db.exec('INSERT INTO accounts VALUES (?,?,?)',handle,salt,hashPassword(password,salt).toString('hex'))
          profile(db,handle,publicPlayer?'player':'creator')
        } else {
          const candidate = hashPassword(password, record?.salt ?? freshSalt())
          if (!record || !timingSafeEqual(candidate, Buffer.from(record.verifier,'hex'))) {
            return fail('Incorrect username or password.', 401)
          }
          if (userLimit(db,handle).suspended) return fail('This account is suspended.',403)
          if (deleting) {
            if(publicPlayer && profile(db,handle).creator) return fail('Manage your creator account from Studio.',403)
            if(isOwner(db,handle)) return fail('The owner account cannot be deleted.',403)
            if(openMarketOrder(db,handle))return fail('Resolve pending Marketplace checkouts and refunds before closing the account.',409)
            if(openClubOrder(db,handle,now))
              return fail('Club subscriptions for this account or its games must end before account closure. Pending checkouts expire within one hour.',409)
            if(db.exec(`SELECT 1 FROM studio_orders WHERE owner=? AND closed=0 AND mode<>'preview'
              AND (subscription IS NOT NULL OR (created>? AND NOT EXISTS(SELECT 1 FROM studio_grants g WHERE g.token=studio_orders.token)))`,handle,now-3600000).toArray().length)
              return fail('Cancel an active plan or wait for checkout to expire before closing the account.',409)
            db.exec('UPDATE studio_orders SET owner=NULL WHERE owner=?',handle)
            detachClubOwner(db,handle)
            removeUserGames(db,handle)
            forgetInvited(db,handle)
            db.exec('UPDATE ai_usage SET username=? WHERE username=?','deleted-'+randomBytes(8).toString('hex'),handle)
            db.exec('DELETE FROM sessions WHERE username=?',handle)
            db.exec('DELETE FROM accounts WHERE username=?',handle)
            return logged(null)
          }
          if(!publicPlayer){
            const refused=admit(db,this.env,handle,body.invite,now,invitation(this.env,body.invite,now))
            if(refused)return refused
            profile(db,handle,'creator')
          }
        }
        // Set by the site Worker after it checked the staging login.
        if(!publicPlayer&&!productionBuild&&req.headers.get('X-Tester')==='1')trust(db,handle)
        return renew(handle).response
      }
      if (authPath === '/api/logout' && req.method === 'POST') {
        if (token) db.exec('DELETE FROM sessions WHERE token=?', digest(token))
        return logged(null)
      }
      if (!username) return fail('Please log in to continue.', 401)
      if(path==='/api/campaigns'&&req.method==='POST'){
        if(userLimit(db,username).suspended)return fail('This account is suspended.',403)
        if(this.limited('contests:'+username,120,60000,now))return fail('Try again in a minute.',429)
        scheduleRecovery=body.action==='publish'||body.action==='end'
        return organise(db,username,body,now,contestPlan(db,username,now,unlimited))
      }
      if(path==='/api/builds'&&req.method==='POST'){
        if(body.action!=='status'&&body.action!=='history'&&this.limited('builds:'+username,60,60000,now))return fail('Wait a moment and try again.',429)
        const result=buildAction(db,username,body,now,unlimited)
        if(unlimited&&result.ok&&body.action==='status'&&body.waitForStep===true&&typeof body.id==='string')
          waiting={owner:username,id:body.id}
        return result
      }
      if (path==='/api/artwork') return artLibrary(db,username,req,body,now,unlimited)
      if (path.startsWith('/api/art-orders/')) return orderOutcome(db,username,path.slice('/api/art-orders/'.length),now)
      if (path.startsWith('/api/studio-chat/')) {
        if (userLimit(db,username).suspended) return fail('This account is suspended.',403)
        const thread=path.slice('/api/studio-chat/'.length)
        if (req.method==='POST')return dismissRecovery(db,username,thread,body)
        if (req.method!=='GET') return fail('Method not allowed.',405)
        return readBuildChat(db,username,thread,unlimited)
      }
      if (/^\/api\/games\/[a-f0-9-]{36}\/(director|development)$/.test(path)) {
        if (userLimit(db,username).suspended) return fail('This account is suspended.',403)
        if (this.limited('director:'+username,90,60000,now))return fail('Please wait a minute.',429)
      }
      if (path === '/api/games' || path.startsWith('/api/games/')) {
        const result=games(db,req.method,path,body,username,marketEnabled,undefined,releasePolicy(db),gate)
        if(req.method==='POST' && result.ok){
          pruneChangedRecoveries(db,username)
          if(path==='/api/games/manage' && body.action==='trash')trashBuilds(db,username)
          // A trash + restore can leave the same revision number. Invalidate
          // any unfinished claim so it cannot reappear after that round trip.
          if(path==='/api/games/manage' && body.action==='trash')
            db.exec(`UPDATE studio_chats SET request='' WHERE owner=?
              AND id IN (SELECT project FROM project_lifecycle WHERE trashed_at IS NOT NULL)
              AND request IN (SELECT id FROM ai_usage WHERE username=? AND finished IS NULL)`,username,username)
        }
        return result
      }
      return fail('Not found.',404)
    }))
    // The transaction was taken back. The Worker does the work and sends the request again.
    if(isNeeded(answer))return Response.json(answer,{headers:{'X-Work':'needed'}})
    const response=answer
    if(waiting&&token){
      try{await advanceBuild(this.state.storage,this.env,()=>this.scheduleTrash(),waiting)}
      finally{await this.scheduleTrash()}
      const now=Date.now()
      if(!this.sql.exec('SELECT 1 FROM sessions WHERE token=? AND username=? AND expires>?',digest(token),waiting.owner,now).toArray().length)
        return fail('Please log in to continue.',401)
      return buildAction(this.sql,waiting.owner,{action:'status',id:waiting.id},now)
    }
    if(path==='/api/builds'&&body.action!=='status'&&body.action!=='history'&&response instanceof Response&&response.ok)
      await this.scheduleTrash()
    if(scheduleRecovery)this.state.waitUntil(this.scheduleTrash().catch(()=>console.warn('Studio recovery cleanup could not be scheduled.')))
    if(!(response instanceof Response)){
      if(checkoutMode(this.env)!=='test')return fail('Stripe sandbox is unavailable.',503)
      await this.scheduleTrash()
      try{return await processMarket(this.state.storage,new MarketStripe(this.env.STRIPE_TEST_SECRET!),response)}
      finally{await this.scheduleTrash()}
    }
    if(path==='/api/games/manage' && response.ok && req.method==='POST' && body.action==='trash'){
      await this.scheduleTrash()
    }
    if(this.env.ART_BUCKET && path==='/api/account/delete' && response.ok) await this.scheduleTrash()
    // Delivery runs outside SQL. Recovery requests return the same response
    // regardless of whether a verified recipient exists.
    for(const mail of notifications){
      this.state.waitUntil(deliver(this.env,mail).catch(()=>{
        console.error('Jotcade transactional email delivery failed.')
      }))
    }
    return response
  }
}
