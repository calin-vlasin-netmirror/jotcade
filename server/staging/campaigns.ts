import type {SqlStorage} from '@cloudflare/workers-types'
import type {CreativeProject} from '../../src/creative/types'
import type {Artwork} from '../../src/artwork'
import {worldGame,type GameConfig} from '../../src/catalog'
import {checkProject} from '../../src/creative/project'
import {createFree,validFreeTape} from '../../src/creative/free/game'
import {HZ} from '../../src/creative/tape'
import {buildKit,cleanSpec} from '../../src/kits'
import {cleanSettings,contestLimits,contestPlans,contestRisk,emailAddress,keepDays,liveChange,playerName,statusOf,
  type BoardRow,type Contest,type ContestDay,type ContestEntry,type ContestGame,type ContestPlan,type ContestSettings,type ContestSource,type ContestSummary,type PublicContest} from '../../src/campaigns/spec'
import {contestReady} from '../../src/campaigns/ready'
import {resolveRelease} from './games'
import {replayBudget} from './reviewRounds'
import {secretToken,sha} from './providers'
import {planOf} from './studioCredits'

const fail=(status:number,error:string)=>Response.json({error},{status})
const roundTime=35*60*1000
// A checked round waits this long for the player's name.
const nameTime=2*3600*1000
// Replays of the leading rounds stay available to the organiser.
const keptTapes=50
export const contestTapeKB=Math.ceil(contestLimits.ticks*4/1024)+2

/** Part of the store. The buyer keeps the version they paid for, also when the seller deletes the game or the account. */
export function initContestLicences(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS contest_licences(
    buyer TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,offer TEXT NOT NULL,project TEXT NOT NULL,play TEXT NOT NULL,
    created INTEGER NOT NULL,ended INTEGER NOT NULL DEFAULT 0,taken INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(buyer,offer))`)
  db.exec('CREATE INDEX IF NOT EXISTS contest_licence_source ON contest_licences(project)')
}
export function initCampaigns(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS campaigns(
    id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,slug TEXT NOT NULL UNIQUE,
    settings TEXT NOT NULL,game TEXT NOT NULL,play TEXT NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL,
    published INTEGER,closed INTEGER,ends INTEGER NOT NULL,wiped INTEGER NOT NULL DEFAULT 0,
    held INTEGER NOT NULL DEFAULT 0,source TEXT,taken INTEGER NOT NULL DEFAULT 0,promised INTEGER)`)
  db.exec('CREATE INDEX IF NOT EXISTS campaign_owner ON campaigns(owner,updated)')
  db.exec('CREATE INDEX IF NOT EXISTS campaign_wipe ON campaigns(wiped,ends)')
  db.exec('CREATE INDEX IF NOT EXISTS campaign_source ON campaigns(source)')
  // Blocking a game takes its contests down. Unpublishing or deleting the game
  // afterwards must not bring them back, so only a real restore clears the mark.
  db.exec(`CREATE TRIGGER IF NOT EXISTS contest_block AFTER INSERT ON blocked_games BEGIN
    UPDATE campaigns SET taken=1 WHERE source=NEW.project;
    UPDATE contest_licences SET taken=1 WHERE project=NEW.project; END`)
  db.exec(`CREATE TRIGGER IF NOT EXISTS contest_restore AFTER DELETE ON blocked_games
    WHEN EXISTS(SELECT 1 FROM projects WHERE id=OLD.project) BEGIN
    UPDATE campaigns SET taken=0 WHERE source=OLD.project;
    UPDATE contest_licences SET taken=0 WHERE project=OLD.project; END`)
  db.exec(`CREATE TABLE IF NOT EXISTS campaign_entries(
    id INTEGER PRIMARY KEY AUTOINCREMENT,campaign TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    player TEXT NOT NULL,name TEXT NOT NULL,email TEXT NOT NULL DEFAULT '',marketing INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL,
    score INTEGER,at INTEGER,plays INTEGER NOT NULL DEFAULT 0,proof TEXT,hidden INTEGER NOT NULL DEFAULT 0,note TEXT NOT NULL DEFAULT '',
    UNIQUE(campaign,player))`)
  db.exec('CREATE INDEX IF NOT EXISTS campaign_rank ON campaign_entries(campaign,hidden,score DESC,at,id)')
  db.exec('CREATE INDEX IF NOT EXISTS campaign_proof ON campaign_entries(campaign,proof)')
  db.exec(`CREATE TABLE IF NOT EXISTS campaign_rounds(
    ticket TEXT PRIMARY KEY,campaign TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    started INTEGER NOT NULL,expires INTEGER NOT NULL,score INTEGER,at INTEGER,tape TEXT)`)
  db.exec('CREATE INDEX IF NOT EXISTS campaign_round_expiry ON campaign_rounds(expires)')
  db.exec('CREATE INDEX IF NOT EXISTS campaign_round_owner ON campaign_rounds(campaign)')
  db.exec(`CREATE TABLE IF NOT EXISTS campaign_tapes(
    entry INTEGER PRIMARY KEY REFERENCES campaign_entries(id) ON DELETE CASCADE,campaign TEXT NOT NULL,tape TEXT NOT NULL)`)
  db.exec('CREATE INDEX IF NOT EXISTS campaign_tape_owner ON campaign_tapes(campaign)')
  db.exec(`CREATE TABLE IF NOT EXISTS campaign_days(
    campaign TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,day TEXT NOT NULL,views INTEGER NOT NULL DEFAULT 0,starts INTEGER NOT NULL DEFAULT 0,
    finishes INTEGER NOT NULL DEFAULT 0,entries INTEGER NOT NULL DEFAULT 0,clicks INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(campaign,day))`)
  // Pictures of a published contest stay readable when the source game changes.
  db.exec(`CREATE TABLE IF NOT EXISTS campaign_art(
    campaign TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,asset TEXT NOT NULL,PRIMARY KEY(asset,campaign))`)
  db.exec(`CREATE TABLE IF NOT EXISTS campaign_reports(
    campaign TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,reason TEXT NOT NULL,created INTEGER NOT NULL)`)
}
type Row={id:string;owner:string;slug:string;settings:string;game:string;play:string;created:number;updated:number;published:number|null;closed:number|null;ends:number;wiped:number
  held:number;source:string|null;taken:number;promised:number|null}
type Play={title:string;objective:string;project:CreativeProject;artwork?:Artwork;by?:string}
export type Limit=(bucket:string,max:number,ttl:number,cost?:number)=>boolean

/** True while `c` may be shown: not closed by Jotcade, its game not blocked, its licence not refunded. */
export const contestOpen=`(c.published IS NOT NULL AND c.held=0 AND c.taken=0
  AND NOT EXISTS(SELECT 1 FROM contest_licences l WHERE l.buyer=c.owner AND l.offer=json_extract(c.game,'$.offer') AND l.ended=1)
  AND NOT EXISTS(SELECT 1 FROM user_limits u WHERE u.username=c.owner AND u.suspended=1))`
export function grantContest(db:SqlStorage,buyer:string,offer:{id:string;owner:string;project:string;contents:string},now:number){
  db.exec(`INSERT INTO contest_licences(buyer,offer,project,play,created) VALUES(?,?,?,?,?)
    ON CONFLICT(buyer,offer) DO UPDATE SET play=excluded.play,created=excluded.created,ended=0,taken=0`,
    buyer,offer.id,offer.project,JSON.stringify(playOf(offer.contents,offer.owner)),now)
}
export function endContestLicence(db:SqlStorage,buyer:string,offer:string){
  db.exec('UPDATE contest_licences SET ended=1 WHERE buyer=? AND offer=?',buyer,offer)
}
/** Reports for the administrator, who can close the contest. */
export function contestFlags(db:SqlStorage){
  return db.exec<{id:string;slug:string;owner:string;name:string;reports:number;created:number;reason:string}>(`SELECT c.id,c.slug,c.owner,json_extract(c.settings,'$.name') name,
    count(*) reports,min(r.created) created,group_concat(r.reason,'\n') reason FROM campaign_reports r JOIN campaigns c ON c.id=r.campaign
    WHERE c.published IS NOT NULL GROUP BY c.id ORDER BY reports DESC,created LIMIT 100`).toArray().map(f=>({...f,reason:f.reason.slice(0,1500)}))
}
export function resolveContest(db:SqlStorage,id:string,close:boolean,now:number){
  if(!db.exec('DELETE FROM campaign_reports WHERE campaign=?',id).rowsWritten)return false
  if(close)db.exec('UPDATE campaigns SET closed=coalesce(closed,?),ends=min(ends,?),held=1 WHERE id=?',now,now,id)
  return true
}
/** Removes names, addresses and replays once the retention period is over. */
export function wipeCampaigns(db:SqlStorage,now:number){
  for(const {id} of db.exec<{id:string}>('SELECT id FROM campaigns WHERE wiped=0 AND ends<? AND published IS NOT NULL LIMIT 20',now-keepDays*86400000).toArray()){
    db.exec("UPDATE campaign_entries SET name='Player',email='',marketing=0,player='gone-'||id WHERE campaign=?",id)
    db.exec('DELETE FROM campaign_tapes WHERE campaign=?',id)
    db.exec('DELETE FROM campaign_rounds WHERE campaign=?',id)
    db.exec('UPDATE campaigns SET wiped=1 WHERE id=?',id)
  }
}
export function nextCampaignWipe(db:SqlStorage){
  const {time}=db.exec<{time:number|null}>('SELECT min(ends) time FROM campaigns WHERE wiped=0 AND published IS NOT NULL').one()
  return time===null?null:time+keepDays*86400000+1000
}
export function contestPlan(db:SqlStorage,user:string,now:number,unlimited:boolean):ContestPlan{
  return contestPlans[unlimited?'studio':planOf(db,user,now)??'free']
}
// Two people cannot press the same buttons at the same instants, unless neither of them pressed any.
const ownInputs=(tape:string)=>tape!==tape.slice(0,4).repeat(tape.length/4)
const count=(db:SqlStorage,sql:string,...args:(string|number)[])=>db.exec<{n:number}>(sql,...args).one().n
function track(db:SqlStorage,campaign:string,column:'views'|'starts'|'finishes'|'entries'|'clicks',now:number){
  const day=new Date(now).toISOString().slice(0,10)
  db.exec(`INSERT INTO campaign_days(campaign,day,${column}) VALUES(?,?,1) ON CONFLICT(campaign,day) DO UPDATE SET ${column}=${column}+1`,campaign,day)
}
const ranked='campaign=? AND hidden=0 AND score IS NOT NULL'
function place(db:SqlStorage,campaign:string,entry:{id:number;score:number|null;at:number|null;hidden:number}){
  if(entry.score===null||entry.hidden)return null
  return 1+count(db,`SELECT count(*) n FROM campaign_entries WHERE ${ranked} AND (score>? OR score=? AND (at<? OR at=? AND id<?))`,
    campaign,entry.score,entry.score,entry.at!,entry.at!,entry.id)
}
function board(db:SqlStorage,campaign:string,entry?:number):BoardRow[]{
  return db.exec<{id:number;name:string;score:number}>(`SELECT id,name,score FROM campaign_entries WHERE ${ranked} ORDER BY score DESC,at,id LIMIT 10`,campaign)
    .toArray().map(r=>({name:r.name,score:r.score,...(r.id===entry?{you:true}:{})}))
}

// ---- Public contest page. Never reads the account cookie. ----
export function publicCampaign(db:SqlStorage,method:string,slug:string,body:Record<string,unknown>,now:number,limited:Limit,plan:(owner:string)=>ContestPlan){
  const row=db.exec<Row&{open:number}>(`SELECT c.*,${contestOpen} open FROM campaigns c WHERE slug=? AND published IS NOT NULL`,slug).toArray()[0]
  if(!row)return fail(404,'This contest is not available.')
  // Players can always take their data out, above all when a contest was taken down.
  if(method==='POST'&&body.action==='leave'){
    if(limited('contest-read',120,60000))return fail(429,'Please wait a minute.')
    const left=typeof body.player==='string'&&/^[\w-]{43}$/.test(body.player)&&
      db.exec('DELETE FROM campaign_entries WHERE campaign=? AND player=? RETURNING id',row.id,sha(body.player)).toArray().length
    return left?Response.json({ok:true}):fail(404,'This entry no longer exists.')
  }
  if(!row.open)return fail(404,'This contest is not available.')
  const settings=JSON.parse(row.settings) as ContestSettings
  const status=statusOf(row,settings,now) as PublicContest['status']
  const allowance=plan(row.owner)
  const entryOf=()=>typeof body.player==='string'&&/^[\w-]{43}$/.test(body.player)?
    db.exec<{id:number;name:string;score:number|null;at:number|null;hidden:number;plays:number}>(
      'SELECT id,name,score,at,hidden,plays FROM campaign_entries WHERE campaign=? AND player=?',row.id,sha(body.player)).toArray()[0]:undefined
  const standing=(entry:NonNullable<ReturnType<typeof entryOf>>)=>({name:entry.name,best:entry.score,place:place(db,row.id,entry)})
  const publicBoard=(entry?:number)=>settings.board?board(db,row.id,entry):[]
  if(method==='GET'){
    if(!limited('contest-view:'+slug,1,30*60000))track(db,row.id,'views',now)
    const play=JSON.parse(row.play) as Play
    return Response.json({slug,status,settings,game:play,board:publicBoard(),badge:allowance.badge,now,
      extended:row.promised!==null&&settings.closes>row.promised,
      players:count(db,'SELECT count(*) n FROM campaign_entries WHERE campaign=? AND hidden=0',row.id)} satisfies PublicContest)
  }
  if(method!=='POST')return fail(405,'Method not allowed.')
  const {action}=body
  if(action==='me'){
    if(limited('contest-read',120,60000))return fail(429,'Please wait a minute.')
    const entry=entryOf()
    return Response.json({status,board:publicBoard(entry?.id),me:entry?standing(entry):null})
  }
  if(action==='click'){
    if(!limited('contest-click:'+slug,20,60000))track(db,row.id,'clicks',now)
    return Response.json({ok:true})
  }
  if(action==='report'){
    if(typeof body.reason!=='string'||body.reason.trim().length<5||body.reason.length>500)return fail(400,'Describe the problem in 5 to 500 characters.')
    if(limited('contest-report',5,3600000))return fail(429,'Please try again later.')
    db.exec('INSERT INTO campaign_reports VALUES(?,?,?)',row.id,body.reason.trim(),now)
    return Response.json({ok:true})
  }
  if(status!=='live')return fail(409,status==='ended'?'This contest has ended.':'This contest has not started yet.')
  if(action==='start'){
    if(limited('contest-start',90,60000))return fail(429,'Too many rounds from this network. Wait a minute.')
    db.exec('DELETE FROM campaign_rounds WHERE ticket IN (SELECT ticket FROM campaign_rounds WHERE expires<=? LIMIT 200)',now)
    const ticket=secretToken()
    db.exec('INSERT INTO campaign_rounds(ticket,campaign,started,expires) VALUES(?,?,?,?)',sha(ticket),row.id,now,now+roundTime)
    track(db,row.id,'starts',now)
    return Response.json({ticket})
  }
  const round=typeof body.ticket==='string'&&/^[\w-]{43}$/.test(body.ticket)?db.exec<{ticket:string;started:number;score:number|null;at:number|null;tape:string|null}>(
    'SELECT ticket,started,score,at,tape FROM campaign_rounds WHERE ticket=? AND campaign=? AND expires>?',sha(body.ticket),row.id,now).toArray()[0]:undefined
  // Credits one verified round to one entry and drops the ticket.
  const credit=(entry:NonNullable<ReturnType<typeof entryOf>>,score:number,at:number,tape:string)=>{
    db.exec('UPDATE campaign_entries SET plays=plays+1 WHERE id=?',entry.id)
    if(entry.score===null||score>entry.score){
      const proof=sha(tape)
      const copied=ownInputs(tape)&&db.exec('SELECT 1 FROM campaign_entries WHERE campaign=? AND proof=? AND id<>? LIMIT 1',row.id,proof,entry.id).toArray().length>0
      db.exec('UPDATE campaign_entries SET score=?,at=?,proof=?,note=? WHERE id=?',score,at,proof,copied?'Same inputs as another entry':'',entry.id)
      db.exec('INSERT INTO campaign_tapes VALUES(?,?,?) ON CONFLICT(entry) DO UPDATE SET tape=excluded.tape',entry.id,row.id,tape)
      // A hidden entry keeps its replay, because the organiser may still be checking it.
      db.exec(`DELETE FROM campaign_tapes WHERE campaign=? AND entry NOT IN (SELECT id FROM campaign_entries WHERE ${ranked} ORDER BY score DESC,at,id LIMIT ${keptTapes})
        AND entry NOT IN (SELECT id FROM campaign_entries WHERE campaign=? AND hidden=1)`,row.id,row.id,row.id)
    }
    // The answer can be lost on the way, so the round remembers its score for a repeated request.
    if(round)db.exec('UPDATE campaign_rounds SET score=?,at=?,tape=NULL WHERE ticket=?',score,at,round.ticket)
    const saved=db.exec<typeof entry>('SELECT id,name,score,at,hidden,plays FROM campaign_entries WHERE id=?',entry.id).one()
    return {score,board:publicBoard(saved.id),me:standing(saved)}
  }
  if(action==='finish'){
    if(limited('contest-finish',60,60000))return fail(429,'Too many rounds from this network. Wait a minute.')
    if(!round)return fail(403,'This round is not available any more. Start a new one.')
    const entry=entryOf()
    const waiting=(score:number)=>Response.json({score,board:publicBoard(),me:null,
      place:1+count(db,`SELECT count(*) n FROM campaign_entries WHERE ${ranked} AND score>=?`,row.id,score)})
    if(round.score!==null){
      if(!entry)return waiting(round.score)
      return Response.json(round.tape===null?{score:round.score,board:publicBoard(entry.id),me:standing(entry)}:credit(entry,round.score,round.at!,round.tape))
    }
    const {tape}=body
    if(!validFreeTape(tape)||tape.length>contestLimits.ticks*4)return fail(400,'This round could not be read.')
    const ticks=tape.length/4
    if(now-round.started+1500<ticks*1000/HZ)return fail(400,'This round finished faster than it can be played.')
    // Checking a round costs as much as its length. One network cannot keep the store busy.
    if(limited('contest-replay',replayBudget,60000,tape.length))return fail(429,'Too many rounds from this network. Wait a minute.')
    let state
    try{state=createFree((JSON.parse(row.play) as Play).project,tape).state}catch{/* Reported below. */}
    if(!state||state.tick!==ticks||state.status==='running'){
      // The same controls would fail again, so one round is checked only once.
      db.exec('DELETE FROM campaign_rounds WHERE ticket=?',round.ticket)
      return fail(400,'This round could not be verified. Start a new one.')
    }
    const score=Math.max(0,Math.floor(state.score))
    track(db,row.id,'finishes',now)
    if(entry)return Response.json(credit(entry,score,now,tape))
    // Keep the verified result so the player can add a name afterwards.
    db.exec('UPDATE campaign_rounds SET score=?,at=?,tape=?,expires=max(expires,?) WHERE ticket=?',score,now,tape,now+nameTime,round.ticket)
    return waiting(score)
  }
  if(action==='join'){
    if(limited('contest-join',60,600000))return fail(429,'Too many entries from this network. Wait a few minutes.')
    // The page chooses the player's secret, so repeating a lost request finds the same entry.
    const player=typeof body.player==='string'&&/^[\w-]{43}$/.test(body.player)?body.player:secretToken()
    const mine=entryOf()
    if(mine)return Response.json({score:round?.score??mine.score??0,board:publicBoard(mine.id),me:standing(mine),player})
    if(!round||round.score===null||round.tape===null)return fail(403,'Play a round before you enter.')
    let name
    try{name=playerName(body.name)}catch(e){return fail(400,(e as Error).message)}
    const email=typeof body.email==='string'&&settings.email!=='none'?body.email.trim().toLowerCase():''
    if(settings.email==='required'&&!email)return fail(400,'Add your email address.')
    if(email&&!emailAddress(email))return fail(400,'Check the email address.')
    if(body.rules!==true)return fail(400,'Accept the rules to enter.')
    if(settings.age&&body.age!==true)return fail(400,'Confirm your age to enter.')
    if(ownInputs(round.tape)&&db.exec('SELECT 1 FROM campaign_entries WHERE campaign=? AND proof=? LIMIT 1',row.id,sha(round.tape)).toArray().length)
      return fail(409,'Another player already entered with this round. Play your own.')
    // Entries the organiser has hidden do not take a place.
    if(count(db,'SELECT count(*) n FROM campaign_entries WHERE campaign=? AND hidden=0',row.id)>=allowance.players)
      return fail(409,'This contest has reached its number of players.')
    // A shop or a school shares one address, but one address never fills the contest in a day.
    if(limited('contest-places:'+slug,Math.ceil(allowance.players/2),86400000))return fail(429,'This network has used its entries for today.')
    const {id}=db.exec<{id:number}>(`INSERT INTO campaign_entries(campaign,player,name,email,marketing,created) VALUES(?,?,?,?,?,?) RETURNING id`,
      row.id,sha(player),name,email,Number(!!settings.marketing&&!!email&&body.marketing===true),now).one()
    track(db,row.id,'entries',now)
    // The secret is the only way back to this entry. The server keeps just its digest.
    return Response.json({...credit({id,name,score:null,at:null,hidden:0,plays:0},round.score,round.at!,round.tape),player})
  }
  return fail(400,'Unknown action.')
}

// ---- Organiser tools. The caller has already checked the creator session. ----
function playOf(contents:string,by?:string):Play{
  const {title,config,artwork}=JSON.parse(contents) as {title:string;config:GameConfig;artwork?:Artwork}
  if(!worldGame(config)||!config.creative||!contestReady(config))throw new Error('Contests need a Creative 2D or 3D game that ends in a win or a loss.')
  // Notes for the assistant stay with the creator.
  const project={...config.creative,memory:''}
  return {title,objective:project.objective,project,...(artwork&&{artwork}),...(by&&{by})}
}
/** The playable copy a contest uses, and the project it came from. */
function snapshot(db:SqlStorage,user:string,game:ContestGame):{play:Play;source:string|null}{
  if(game.kind==='kit'){
    const project=buildKit(cleanSpec(game.spec))
    if(checkProject(project).length)throw new Error('This game could not be prepared. Reset its options.')
    return {play:{title:project.title,objective:project.objective,project},source:null}
  }
  if(game.kind==='licence'){
    const row=db.exec<{project:string;play:string}>('SELECT project,play FROM contest_licences WHERE buyer=? AND offer=? AND ended=0 AND taken=0',user,game.offer).toArray()[0]
    if(!row)throw new Error('This contest licence is no longer active.')
    return {play:JSON.parse(row.play) as Play,source:row.project}
  }
  const row=db.exec<{slug:string|null;contents:string}>(`SELECT p.slug,r.contents FROM projects p
    JOIN revisions r ON r.project=p.id AND r.version=p.live_version WHERE p.id=? AND p.owner=?`,game.project,user).toArray()[0]
  if(!row?.slug||!resolveRelease(db,row.slug))throw new Error('Publish this game before you use it in a contest.')
  return {play:playOf(row.contents),source:game.project}
}
export function contestSources(db:SqlStorage,user:string):ContestSource[]{
  const own=db.exec<{project:string;slug:string;contents:string}>(`SELECT p.id project,p.slug,r.contents FROM projects p JOIN revisions r ON r.project=p.id AND r.version=p.live_version
    WHERE p.owner=? AND p.visibility IS NOT NULL AND p.slug IS NOT NULL AND NOT EXISTS(SELECT 1 FROM blocked_games b WHERE b.project=p.id)
    ORDER BY r.version DESC LIMIT 100`,user).toArray()
  const bought=db.exec<{offer:string;play:string}>('SELECT offer,play FROM contest_licences WHERE buyer=? AND ended=0 AND taken=0 ORDER BY created DESC LIMIT 100',user).toArray()
  return [
    ...own.flatMap(({project,slug,contents})=>{
      const {title,config}=JSON.parse(contents) as {title:string;config:GameConfig}
      return contestReady(config)?[{kind:'own' as const,project,slug,title}]:[]
    }),
    ...bought.map(({offer,play})=>{const {title,by}=JSON.parse(play) as Play;return {kind:'licence' as const,offer,title,by:by??''}}),
  ]
}
function readGame(value:unknown):ContestGame{
  const o=value as {kind?:unknown;spec?:unknown;project?:unknown;offer?:unknown}|null
  if(o&&o.kind==='kit')return {kind:'kit',spec:cleanSpec(o.spec)}
  if(o&&o.kind==='own'&&typeof o.project==='string'&&/^[a-z0-9-]{1,64}$/.test(o.project))return {kind:'own',project:o.project}
  if(o&&o.kind==='licence'&&typeof o.offer==='string'&&/^[\w-]{1,64}$/.test(o.offer))return {kind:'licence',offer:o.offer}
  throw new Error('Choose a game for the contest.')
}
function address(db:SqlStorage,name:string){
  const base=name.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,36).replace(/-+$/,'')||'contest'
  for(;;){
    // A short random ending keeps drafts from being guessed.
    const slug=base+'-'+sha(secretToken()).replace(/[^a-z0-9]/g,'').slice(0,5).padEnd(5,'x')
    if(!db.exec('SELECT 1 FROM campaigns WHERE slug=?',slug).toArray().length)return slug
  }
}
const contest=(row:Row,now:number):Contest=>{
  const settings=JSON.parse(row.settings) as ContestSettings
  return {id:row.id,slug:row.slug,status:statusOf(row,settings,now),settings,game:JSON.parse(row.game) as ContestGame,
    updated:row.updated,published:row.published,closed:row.closed,held:!!row.held,title:(JSON.parse(row.play) as Play).title}
}
export function organise(db:SqlStorage,user:string,body:Record<string,unknown>,now:number,plan:ContestPlan):Response{
  const {action,id}=body
  const usage=()=>({plan,live:count(db,`SELECT count(*) n FROM campaigns c WHERE owner=? AND closed IS NULL AND ends>? AND ${contestOpen}`,user,now)})
  // Every contest keeps a copy of its game, so old ones have to make room.
  const crowded=()=>count(db,'SELECT count(*) n FROM campaigns WHERE owner=? AND published IS NULL',user)>=contestLimits.drafts?'Delete an old draft first.':
    count(db,'SELECT count(*) n FROM campaigns WHERE owner=?',user)>=contestLimits.total?'You have '+contestLimits.total+' contests. Download the results of an old one and delete it first.':''
  if(action==='list'){
    const rows=db.exec<Row&{players:number;rounds:number}>(`SELECT c.*,(SELECT count(*) FROM campaign_entries WHERE campaign=c.id) players,
      (SELECT coalesce(sum(finishes),0) FROM campaign_days WHERE campaign=c.id) rounds FROM campaigns c WHERE c.owner=? ORDER BY c.updated DESC LIMIT 200`,user).toArray()
    return Response.json({...usage(),sources:contestSources(db,user),contests:rows.map(row=>{
      const {slug,status,settings,title}=contest(row,now)
      return {id:row.id,slug,status,name:settings.name,title,opens:settings.opens,closes:settings.closes,players:row.players,rounds:row.rounds} satisfies ContestSummary
    })})
  }
  const row=typeof id==='string'?db.exec<Row>('SELECT * FROM campaigns WHERE id=? AND owner=?',id,user).toArray()[0]:undefined
  if(id!==undefined&&!row)return fail(404,'Contest not found.')
  if(action==='save'){
    let settings,game,taken
    const isLive=!!row&&row.published!==null
    try{
      settings=cleanSettings(body.settings,now,!isLive)
      if(isLive){
        const before=JSON.parse(row.settings) as ContestSettings
        if(row.closed!==null||now>=before.closes)return fail(409,'This contest has ended. Duplicate it to run it again.')
        if(!liveChange(before,settings))return fail(409,'After publishing you can change only the introduction, contact, privacy link, button and a later closing time.')
      }else{game=readGame(body.game);taken=snapshot(db,user,game)}
    }catch(e){return fail(400,(e as Error).message)}
    const risk=contestRisk(settings,...(game?.kind==='kit'?[game.spec.title,game.spec.brand,...game.spec.questions.flatMap(q=>[q.q,...q.a])]:[]))
    if(risk)return fail(422,risk)
    if(row){
      if(body.updated!==row.updated)return fail(409,'This contest was changed in another tab. Reload it before saving.')
      const updated=Math.max(now,row.updated+1)
      db.exec('UPDATE campaigns SET settings=?,updated=?,ends=? WHERE id=?',JSON.stringify(settings),updated,settings.closes,row.id)
      if(taken)db.exec('UPDATE campaigns SET game=?,play=?,source=?,taken=0 WHERE id=?',JSON.stringify(game),JSON.stringify(taken.play),taken.source,row.id)
    }else{
      const full=crowded()
      if(full)return fail(409,full)
      const fresh=crypto.randomUUID()
      db.exec('INSERT INTO campaigns(id,owner,slug,settings,game,play,created,updated,ends,source) VALUES(?,?,?,?,?,?,?,?,?,?)',fresh,user,address(db,settings.name),
        JSON.stringify(settings),JSON.stringify(game),JSON.stringify(taken!.play),now,now,settings.closes,taken!.source)
      return Response.json({contest:contest(db.exec<Row>('SELECT * FROM campaigns WHERE id=?',fresh).one(),now)})
    }
    return Response.json({contest:contest(db.exec<Row>('SELECT * FROM campaigns WHERE id=?',row.id).one(),now)})
  }
  if(!row)return fail(400,'Choose a contest.')
  const settings=JSON.parse(row.settings) as ContestSettings
  if(action==='get'){
    return Response.json({contest:contest(row,now),...usage(),sources:contestSources(db,user),
      days:db.exec<ContestDay>('SELECT day,views,starts,finishes,entries,clicks FROM campaign_days WHERE campaign=? ORDER BY day DESC LIMIT 120',row.id).toArray().reverse(),
      reports:count(db,'SELECT count(*) n FROM campaign_reports WHERE campaign=?',row.id)})
  }
  if(action==='publish'){
    if(row.published!==null)return fail(409,'This contest is already published.')
    // Prize and rules are fixed from here on, so publish only what the organiser is looking at.
    if(body.updated!==row.updated)return fail(409,'This contest was changed in another tab. Reload it before publishing.')
    if(usage().live>=plan.live)return fail(409,`Your ${plan.name} plan runs ${plan.live===1?'one contest':plan.live+' contests'} at a time. End one or choose a larger plan.`)
    let taken
    try{
      cleanSettings(settings,now,false)
      // Take the game again so the published version matches what the organiser sees now.
      taken=snapshot(db,user,JSON.parse(row.game) as ContestGame)
    }catch(e){return fail(400,(e as Error).message)}
    const slug=/^contest-[a-z0-9]{5}$/.test(row.slug)?address(db,settings.name):row.slug
    db.exec('UPDATE campaigns SET published=?,updated=?,play=?,slug=?,source=?,taken=0,promised=? WHERE id=?',now,Math.max(now,row.updated+1),JSON.stringify(taken.play),slug,
      taken.source,settings.closes,row.id)
    for(const asset of new Set(Object.values(taken.play.artwork??{})))db.exec('INSERT OR IGNORE INTO campaign_art VALUES(?,?)',row.id,asset)
    return Response.json({contest:contest(db.exec<Row>('SELECT * FROM campaigns WHERE id=?',row.id).one(),now)})
  }
  if(action==='end'){
    if(row.published===null||row.closed!==null||now>=settings.closes)return fail(409,'This contest is not running.')
    db.exec('UPDATE campaigns SET closed=?,updated=?,ends=? WHERE id=?',now,Math.max(now,row.updated+1),now,row.id)
    return Response.json({contest:contest(db.exec<Row>('SELECT * FROM campaigns WHERE id=?',row.id).one(),now)})
  }
  if(action==='duplicate'){
    const full=crowded()
    if(full)return fail(409,full)
    const fresh=crypto.randomUUID(),opens=Math.ceil(now/3600000)*3600000
    const next={...settings,opens,closes:opens+(settings.closes-settings.opens)}
    db.exec('INSERT INTO campaigns(id,owner,slug,settings,game,play,created,updated,ends,source,taken) VALUES(?,?,?,?,?,?,?,?,?,?,?)',fresh,user,address(db,settings.name),
      JSON.stringify(next),row.game,row.play,now,now,next.closes,row.source,row.taken)
    return Response.json({contest:contest(db.exec<Row>('SELECT * FROM campaigns WHERE id=?',fresh).one(),now)})
  }
  if(action==='delete'){
    if(statusOf(row,settings,now)==='live')return fail(409,'End the contest before you delete it.')
    db.exec('DELETE FROM campaign_tapes WHERE campaign=?',row.id)
    db.exec('DELETE FROM campaigns WHERE id=?',row.id)
    return Response.json({ok:true})
  }
  if(action==='results'){
    const from=typeof body.from==='number'&&Number.isSafeInteger(body.from)&&body.from>=0?body.from:0
    const page=500
    const rows=db.exec<Omit<ContestEntry,'marketing'|'hidden'|'replay'>&{marketing:number;hidden:number;twins:number;replay:number}>(`SELECT id,name,email,marketing,score,at,plays,created,hidden,note,
      EXISTS(SELECT 1 FROM campaign_tapes t WHERE t.entry=e.id) replay,
      CASE WHEN email='' THEN 0 ELSE (SELECT count(*)-1 FROM campaign_entries d WHERE d.campaign=e.campaign AND d.email=e.email) END twins
      FROM campaign_entries e WHERE campaign=? ORDER BY hidden,score IS NULL,score DESC,at,id LIMIT ? OFFSET ?`,row.id,page+1,from).toArray()
    return Response.json({wiped:!!row.wiped,next:rows.length>page?from+page:null,
      entries:rows.slice(0,page).map(({twins,marketing,hidden,replay,...e})=>({...e,marketing:!!marketing,hidden:!!hidden,replay:!!replay,
        note:[e.note,twins?'Email used by '+(twins+1)+' entries':''].filter(Boolean).join('. ')}))})
  }
  const entry=typeof body.entry==='number'?db.exec<{id:number}>('SELECT id FROM campaign_entries WHERE id=? AND campaign=?',body.entry,row.id).toArray()[0]:undefined
  if((action==='hide'||action==='remove'||action==='replay')&&!entry)return fail(404,'Entry not found.')
  if(action==='hide'){
    db.exec('UPDATE campaign_entries SET hidden=? WHERE id=?',Number(body.hidden===true),entry!.id)
    return Response.json({ok:true})
  }
  if(action==='remove'){
    db.exec('DELETE FROM campaign_entries WHERE id=?',entry!.id)
    return Response.json({ok:true})
  }
  if(action==='replay'){
    const tape=db.exec<{tape:string}>('SELECT tape FROM campaign_tapes WHERE entry=?',entry!.id).toArray()[0]?.tape
    return tape?Response.json({tape,project:(JSON.parse(row.play) as Play).project,artwork:(JSON.parse(row.play) as Play).artwork}):fail(404,'Only the leading rounds keep a replay.')
  }
  return fail(400,'Unknown action.')
}
