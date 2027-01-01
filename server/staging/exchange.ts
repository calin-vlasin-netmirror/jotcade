import {createHash} from 'node:crypto'
import type {SqlStorage} from '@cloudflare/workers-types'
import {compatibilitySource,worldGame} from '../../src/catalog'
import {checkWorld} from '../../src/game2d/rules'
import {checkCourse} from '../../src/game/validator'
import type {ScriptFile} from '../../src/creative/types'
import {contestReady} from '../../src/campaigns/ready'
import {endContestLicence,grantContest,initContestLicences} from './campaigns'
import {moduleTemplates} from '../../src/creative/free/modules'
import {verifyPack} from '../../src/creative/free/moduleSdk'
import type {Revision,Draft} from '../../src/projects'
import {liveCondition} from './releases'
import {isStudioProduct} from '../../src/studio3d/marketPacks'
import {downloadStudioPack,grantStudioPack,initStudioMarket,lacksStudioLicense,studioLibrary,studioListing,usesLicensedObjects} from './studioMarket'
import {initTradeHolds} from './gameTrade'
import {projectCount,projectLimit} from './games'
import {importedCount} from './artwork'
import {publicRisk,releaseRisk} from './safety'
import {allocateSale,attributeCopy,endedLicense,heldPartner,initMarketTeams,marketDetails,playableCopy,teamAction} from './marketTeams'
import {currentTerms,initMarketLedger,pendingStripe,recipients,reserveSale,stripeHistory,type MarketSale} from './marketLedger'

// Provider calls are outside SQL. Only a server-held verified order may
// bypass the test wallet when delivering a Marketplace license.
export function initExchange(db:SqlStorage){
  initTradeHolds(db)
  db.exec(`CREATE TABLE IF NOT EXISTS lab_claim(
    id TEXT PRIMARY KEY,buyer TEXT,offer TEXT,reason TEXT,opened INTEGER,state TEXT,UNIQUE(buyer,offer),
    FOREIGN KEY(buyer,offer) REFERENCES lab_order(buyer,offer) ON DELETE CASCADE)`)
  db.exec(`CREATE TABLE IF NOT EXISTS lab_pass(
    buyer TEXT,offer TEXT,last_day INTEGER,rank INTEGER,PRIMARY KEY(buyer,offer),
    FOREIGN KEY(buyer,offer) REFERENCES lab_order(buyer,offer) ON DELETE CASCADE)`)
  db.exec(`CREATE TABLE IF NOT EXISTS lab_license(
    buyer TEXT REFERENCES accounts(username) ON DELETE CASCADE,digest TEXT,PRIMARY KEY(buyer,digest))`)
  db.exec(`CREATE TABLE IF NOT EXISTS lab_modules(
    owner TEXT REFERENCES accounts(username) ON DELETE CASCADE,offer TEXT,created INTEGER,files TEXT,
    PRIMARY KEY(owner,offer))`)
  db.exec(`CREATE TABLE IF NOT EXISTS lab_wallet(
    owner TEXT PRIMARY KEY REFERENCES accounts(username) ON DELETE CASCADE,
    coins INTEGER DEFAULT 1000 CHECK(coins>=0),earned INTEGER DEFAULT 0,paid INTEGER DEFAULT 0)`)
  db.exec(`CREATE TABLE IF NOT EXISTS lab_offer(
    id TEXT PRIMARY KEY,project TEXT REFERENCES projects(id) ON DELETE CASCADE,version INTEGER,kind TEXT,
    price INTEGER,active INTEGER,created INTEGER,UNIQUE(project,version,kind))`)
  db.exec(`CREATE TABLE IF NOT EXISTS lab_order(
    buyer TEXT REFERENCES accounts(username) ON DELETE CASCADE,offer TEXT REFERENCES lab_offer(id) ON DELETE CASCADE,
    gross INTEGER,share INTEGER,created INTEGER,copy TEXT,PRIMARY KEY(buyer,offer))`)
  db.exec('CREATE INDEX IF NOT EXISTS lab_order_offer ON lab_order(offer)')
  db.exec(`CREATE TABLE IF NOT EXISTS lab_visit(
    viewer TEXT REFERENCES accounts(username) ON DELETE CASCADE,offer TEXT REFERENCES lab_offer(id) ON DELETE CASCADE,
    variant INTEGER,first_seen INTEGER,last_seen INTEGER,reward INTEGER DEFAULT 0,PRIMARY KEY(viewer,offer))`)
  db.exec('CREATE INDEX IF NOT EXISTS lab_visit_offer ON lab_visit(offer)')
  db.exec(`CREATE TABLE IF NOT EXISTS lab_payout(
    owner TEXT REFERENCES accounts(username) ON DELETE CASCADE,created INTEGER,amount INTEGER)`)
  initStudioMarket(db)
  initContestLicences(db)
  initMarketTeams(db)
  initMarketLedger(db)
}
export type Offer={id:string;owner:string;slug:string;version:number;kind:string;price:number;created:number;contents:string;project:string;paused:number}
function packAssets(db:SqlStorage,project:string,version:number,owner:string,kind:string){
  return db.exec<{id:string;slot:string;style:string}>(`SELECT a.id,a.slot,a.style FROM art_refs r
    JOIN art_assets a ON a.id=r.asset WHERE a.owner=? AND r.project=? AND r.version=?
    AND a.prompt NOT LIKE 'Marketplace model from @%'
    AND NOT EXISTS(SELECT 1 FROM lab_art_license l WHERE l.asset=a.id)
    AND (a.slot IN ('modelHero','modelEnemy','modelProp','figure'))=?
    AND NOT EXISTS(SELECT 1 FROM art_heroes h WHERE h.asset=a.id)
    AND EXISTS(SELECT 1 FROM art_chunks WHERE asset=a.id) ORDER BY a.slot`,
    owner,project,version,+(kind==='models')).toArray().filter(item=>!publicRisk(item.style))
}
export const listed=`SELECT o.id,p.owner,p.slug,o.version,o.project,o.kind,o.price,o.created,r.contents,(h.id IS NOT NULL) paused FROM lab_offer o
  JOIN projects p ON o.project=p.id AND p.live_version=o.version
  JOIN game_releases g ON ${liveCondition}
  JOIN revisions r ON r.project=p.id AND r.version=o.version
  LEFT JOIN game_trade_holds h ON h.project=p.id
  WHERE o.active=1 AND p.visibility='public' AND p.slug IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM blocked_games b WHERE b.project=p.id)
  AND NOT EXISTS (SELECT 1 FROM user_limits u WHERE u.username=p.owner AND u.suspended=1)
  AND NOT EXISTS (SELECT 1 FROM project_lifecycle l WHERE l.project=p.id AND l.trashed_at IS NOT NULL)`
const packNames=new Map([['audio','audio_pack'],['textures','texture_pack'],['animations','animation_pack']])
const moduleType=(kind:string)=>kind==='modules'||packNames.has(kind)
const productType=(kind:unknown):kind is string=>typeof kind==='string'&&(moduleType(kind)||isStudioProduct(kind)||
  ['maps','template','contest','art','models','frame','pass','premium'].includes(kind))
const copied=(kind:string)=>kind==='template'||kind==='maps'
const helpers=(r:Revision,kind:string)=>{
  const project=worldGame(r.config)?r.config.creative:undefined
  if(!project?.format)return []
  return project.scripts.slice(3).filter(f=>kind==='modules'||f.id===packNames.get(kind))
}
/** Names of the parts a buyer receives, never the parts themselves. */
export function offerContents(db:SqlStorage,row:Offer,revision:Revision){
  return isStudioProduct(row.kind)?db.exec<{name:string}>('SELECT name FROM lab_studio WHERE offer=?',row.id).toArray().map(item=>item.name):
    moduleType(row.kind)?helpers(revision,row.kind).map(file=>file.id+'.js'):
    row.kind==='models'||row.kind==='art'?packAssets(db,row.project,row.version,row.owner,row.kind).map(item=>item.slot):undefined
}
// Every creator can install the built-in modules, so they never count as purchased
// content. If a template's source changes, keep its former text in this set.
const builtinModules=new Set(moduleTemplates.map(t=>t.source.trim()))
// Do not hash title, revision, private design notes or prompt. Renaming a copy is not a new license.
function fingerprints(r:Revision,kind:string){
  const project=worldGame(r.config)?r.config.creative:undefined
  const files=moduleType(kind)?helpers(r,kind).map(f=>f.source.trim()):project?
    [JSON.stringify([project.scripts,project.scenes]),...helpers(r,'modules').map(f=>f.source.trim())]:[JSON.stringify(r.config)]
  return files.filter(f=>!builtinModules.has(f)).map(f=>createHash('sha256').update(f).digest('hex'))
}
const sellerCases=`SELECT c.id,c.reason,c.opened,c.state,c.buyer,c.offer,t.gross,t.share,o.kind,
  EXISTS(SELECT 1 FROM market_grants m WHERE m.buyer=c.buyer AND m.offer=c.offer) stripe FROM lab_claim c
  JOIN lab_order t ON t.buyer=c.buyer AND t.offer=c.offer JOIN lab_offer o ON o.id=c.offer
  JOIN projects p ON p.id=o.project WHERE p.owner=? AND c.state='open'`
export const refundWindow=14*86400000
const error=(message:string,status=400)=>Response.json({error:message},{status})
// Check before a card checkout and before any creator transfer. A buyer
// without space must never pay first and be refunded later.
function noRoom(db:SqlStorage,user:string,offer:Offer){
  if(copied(offer.kind)&&projectCount(db,user)>=projectLimit)return error('Make space in My Games first.',409)
  if(offer.kind==='models'||offer.kind==='art'){
    const added=packAssets(db,offer.project,offer.version,offer.owner,offer.kind).length
    if(!added)return error('This pack cannot be added to your library.',409)
    if(importedCount(db,user)+added>150)
      return error('Make space in Art Studio first.',409)
  }
}
// A license outlives the buyer's copy and the listing. Deliver the same
// release again without a second charge once the earlier copy is gone.
function renewCopy(db:SqlStorage,user:string,id:string,fork:(draft:Draft)=>string|Response){
  const order=db.exec<{copy:string|null;trashed:number;contents:string;project:string}>(`SELECT cp.id copy,r.contents,o.project,
    EXISTS(SELECT 1 FROM project_lifecycle l WHERE l.project=cp.id AND l.trashed_at IS NOT NULL) trashed
    FROM lab_order t JOIN lab_offer o ON o.id=t.offer JOIN projects p ON p.id=o.project
    JOIN revisions r ON r.project=p.id AND r.version=o.version
    LEFT JOIN projects cp ON cp.id=t.copy AND cp.owner=t.buyer
    WHERE t.buyer=? AND t.offer=? AND o.kind IN ('template','maps')
    AND NOT EXISTS(SELECT 1 FROM lab_claim c WHERE c.buyer=t.buyer AND c.offer=t.offer AND c.state='refunded')
    AND NOT EXISTS(SELECT 1 FROM blocked_games b WHERE b.project=p.id)
    AND NOT EXISTS(SELECT 1 FROM user_limits u WHERE u.username=p.owner AND u.suspended=1)`,user,id).toArray()[0]
  if(!order)return error('This template is unavailable.',404)
  if(order.trashed)return error('Your copy is in Trash. Restore it in My Games.',409)
  if(order.copy)return Response.json({ok:true,copy:order.copy})
  const copy=fork(playableCopy(JSON.parse(order.contents)))
  if(typeof copy!=='string')return copy
  attributeCopy(db,copy,order.project)
  db.exec('INSERT INTO lab_copy_license(project,offer) VALUES(?,?)',copy,id)
  db.exec('UPDATE lab_order SET copy=? WHERE buyer=? AND offer=?',copy,user,id)
  return Response.json({ok:true,copy})
}
// Search and paging run in SQL, so every active listing stays reachable. LIKE
// would need escaped wildcards and has a short pattern limit in Durable Objects.
const pageSize=60
function storeFilter(body:Record<string,unknown>):{sql:string;values:(string|number)[]}|Response{
  const query=body.query??'',kind=body.kind??undefined,cursor=body.cursor??undefined
  const after=typeof cursor==='string'?/^(\d{1,15})\.([a-f0-9-]{36})$/.exec(cursor):null
  if(typeof query!=='string'||query.trim().length>60||kind!==undefined&&!productType(kind)||cursor!==undefined&&!after)
    return error('Check your search and try again.')
  let sql=''
  const values:(string|number)[]=[]
  if(query.trim()){
    sql+=` AND instr(lower(json_extract(r.contents,'$.title')||' @'||p.owner||' '||coalesce(
      (SELECT json_extract(e.playable,'$.title') FROM lab_edition e WHERE e.offer=o.id),
      (SELECT s.name FROM lab_studio s WHERE s.offer=o.id),'')),lower(?))>0`
    values.push(query.trim())
  }
  if(kind!==undefined){sql+=' AND o.kind=?';values.push(kind)}
  if(after){sql+=' AND (o.created,o.id)<(?,?)';values.push(+after[1],after[2])}
  return {sql,values}
}
export function stripeReservation(db:SqlStorage,user:string,body:Record<string,unknown>,now:number,studio:boolean){
  const {id,price}=body
  if(typeof id!=='string'||typeof price!=='number'||!Number.isInteger(price)||price<50||price>1000)
    return error('Select a Stripe sandbox listing of at least $0.50.')
  const offer=db.exec<Offer>(listed+' AND o.id=?',id).toArray()[0]
  if(!offer||offer.owner===user||offer.paused||offer.price!==price||
    (!studio&&!['frame','pass','premium'].includes(offer.kind))||
    !db.exec('SELECT 1 FROM lab_visit WHERE offer=? AND viewer=?',id,user).toArray().length||
    db.exec('SELECT 1 FROM lab_order WHERE offer=? AND buyer=?',id,user).toArray().length)
    return error('This listing changed or is no longer available. Refresh the store.',409)
  const existing=pendingStripe(db,user,id)
  if(existing)return existing.amount===price?existing.token:error('Resolve the earlier checkout first.',409)
  const full=noRoom(db,user,offer)
  if(full)return full
  const title=db.exec<{title:string}>("SELECT json_extract(playable,'$.title') title FROM lab_edition WHERE offer=?",id)
    .toArray().at(0)?.title??(JSON.parse(offer.contents) as Revision).title
  return reserveSale(db,user,id,offer.owner,title,price,studio?'/my-games':'/play/'+offer.slug,now)??
    error('Both sellers must finish Connect setup before checkout.',409)
}
export function exchange(db:SqlStorage,user:string,body:Record<string,unknown>,now:number,
  fork?: (draft:Draft)=>string|Response,market?:{enabled?:boolean;grant?:MarketSale;checkOnly?:boolean}){
  const {action,id,price,version,kind}=body
  if(!user||db.exec('SELECT 1 FROM user_limits WHERE username=? AND suspended=1',user).toArray().length)
    return error('Use an active account.',403)
  db.exec('INSERT OR IGNORE INTO lab_wallet(owner) VALUES(?)',user)
  const wallet=()=>db.exec<{coins:number;earned:number;paid:number}>('SELECT coins,earned,paid FROM lab_wallet WHERE owner=?',user).one()
  const credit=(revision:Revision,kind='template')=>{
    for(const key of fingerprints(revision,kind))db.exec('INSERT OR IGNORE INTO lab_license VALUES(?,?)',user,key)
  }
  if(action==='studioPack'&&fork&&typeof id==='string')return downloadStudioPack(db,user,id)
  if(action==='newCopy'&&fork&&typeof id==='string')return renewCopy(db,user,id,fork)
  if(action==='purchases'&&fork){
    const packs=purchasedPacks(db,user)
    return Response.json({modules:packs.flatMap(pack=>pack.files),packs},{headers:{'Cache-Control':'private, no-store'}})
  }
  if(fork&&typeof action==='string'&&['invite','accept','teamCopy','leave'].includes(action))
    return teamAction(db,user,body,now,fork,credit)
  if(action==='premium'&&typeof id==='string'){
    // The base game stays free. Deliver the additional playable snapshot only
    // for a paid order on a still-public project, including after delisting.
    const edition=db.exec<{version:number;playable:string;slug:string;owner:string}>(`SELECT e.version,e.playable,p.slug,p.owner
      FROM lab_edition e JOIN lab_offer o ON o.id=e.offer JOIN projects p ON p.id=o.project
      JOIN game_releases g ON ${liveCondition}
      WHERE e.offer=? AND p.visibility='public' AND p.slug IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM user_limits u WHERE u.suspended=1 AND u.username=p.owner)
      AND NOT EXISTS(SELECT 1 FROM blocked_games b WHERE b.project=p.id)
      AND NOT EXISTS(SELECT 1 FROM project_lifecycle l WHERE l.project=p.id AND l.trashed_at IS NOT NULL)
      AND (p.owner=? OR EXISTS(SELECT 1 FROM lab_order t WHERE t.offer=e.offer AND t.buyer=?
        AND NOT EXISTS(SELECT 1 FROM lab_claim c WHERE c.buyer=t.buyer AND c.offer=t.offer AND c.state='refunded')))`,id,user,user).toArray()[0]
    if(!edition)return error('This premium edition is unavailable.',404)
    return Response.json({game:{...JSON.parse(edition.playable),slug:edition.slug,creator:edition.owner,preview:true,premiumEdition:edition.version}},
      {headers:{'Cache-Control':'private, no-store'}})
  }
  if(action==='dispute'&&typeof id==='string'){
    if(typeof body.reason!=='string'||!['Missing content','Does not work','Rights concern','Accidental purchase'].includes(body.reason))
      return error('Choose a reason.')
    const saved=db.exec(`INSERT OR IGNORE INTO lab_claim SELECT ?,buyer,offer,?,?,'open' FROM lab_order
      WHERE buyer=? AND offer=? AND gross>0 AND created>=?`,crypto.randomUUID(),body.reason,now,user,id,now-refundWindow)
    return saved.rowsWritten?Response.json({ok:true}):error('Choose an undisputed purchase from the last 14 days.',409)
  }
  if(action==='resolve'&&fork&&typeof id==='string'){
    const claim=db.exec<{buyer:string;offer:string;share:number;gross:number;stripe:number}>(sellerCases+' AND c.id=?',user,id).toArray()[0]
    if(!claim||typeof body.refund!=='boolean')return error('This case is unavailable.',409)
    if(claim.stripe&&(body.refund||db.exec(`SELECT 1 FROM market_grants g JOIN market_sales s USING(token)
      WHERE g.buyer=? AND g.offer=? AND s.state<>'paid'`,claim.buyer,claim.offer).toArray().length))
      return error('This refund requires confirmation from Stripe.',409)
    if(body.refund){
      db.exec('UPDATE lab_wallet SET coins=coins+? WHERE owner=?',claim.gross,claim.buyer)
      db.exec('UPDATE lab_wallet SET earned=earned-? WHERE owner=?',claim.share,user)
      const split=db.exec<{partner:string;amount:number}>('SELECT partner,amount FROM lab_allocation WHERE buyer=? AND offer=? AND partner IS NOT NULL',claim.buyer,claim.offer).toArray()[0]
      if(split)db.exec('UPDATE lab_wallet SET earned=earned-? WHERE owner=?',split.amount,split.partner)
      revokeMarketLicense(db,claim.buyer,claim.offer)
      // Private work based on a copy is not erased. The license and all cosmetic entitlements end here.
    }
    db.exec('UPDATE lab_claim SET state=? WHERE id=?',body.refund?'refunded':'declined',id)
    return Response.json({ok:true})
  }
  if(action==='checkin'&&typeof id==='string'&&typeof body.slug==='string'){
    const o=db.exec<Offer>(listed+" AND o.id=? AND o.kind='pass' AND p.slug=?",id,body.slug).toArray()[0]
    if(!o)return error('Choose the current game pass.',404)
    const day=Math.floor(now/86400000)
    const update=db.exec(`INSERT INTO lab_pass SELECT buyer,offer,?,1 FROM lab_order WHERE buyer=? AND offer=?
      AND NOT EXISTS(SELECT 1 FROM lab_claim WHERE buyer=? AND offer=? AND state='refunded')
      ON CONFLICT(buyer,offer) DO UPDATE SET rank=rank+1,last_day=excluded.last_day WHERE last_day<excluded.last_day AND rank<5`,day,user,id,user,id)
    return update.rowsWritten?Response.json({ok:true}):error('Check in once per UTC day with an active pass.',409)
  }
  if(action==='list'&&fork){
    if(body.stripe===true&&(!market?.enabled||typeof price!=='number'||price<50))
      return error('Stripe sandbox requires an eligible listing of at least $0.50.',409)
    if(!productType(kind)||typeof id!=='string'||
      typeof price!=='number'||!Number.isInteger(price)||price<0||price>1000||price%5!==0||
      typeof version!=='number'||body.license!==true)return error('Confirm rights and choose a price in multiples of five.')
    const live=db.exec<{contents:string}>(`SELECT r.contents FROM projects p JOIN revisions r ON r.project=p.id AND r.version=p.live_version
      WHERE p.id=? AND p.owner=? AND p.visibility='public' AND p.live_version=?
      AND NOT EXISTS(SELECT 1 FROM blocked_games b WHERE b.project=p.id)`,id,user,version).toArray()[0]
    if(!live)return error('Publish this version publicly first.',409)
    if(db.exec('SELECT 1 FROM game_trade_holds WHERE project=?',id).toArray().length)return error('Sales for this game are paused for review.',409)
    if(endedLicense(db,id,version))return error('This game includes a refunded purchase.',409)
    // An older release could predate current public text checks. Listing it
    // shares its title and, for reusable packs, the actual helper sources.
    const revision=JSON.parse(live.contents) as Revision
    const warning=releaseRisk(revision,'')
    if(warning)return error(warning,422)
    if((kind==='models'||kind==='art')&&!packAssets(db,id,version,user,kind).length)
      return error('Attach an original imported '+(kind==='art'?'image':'3D model')+' to the public version before listing a pack.',409)
    const pack=isStudioProduct(kind)?studioListing(db,user,id,revision,kind,body.node):undefined
    if(pack instanceof Response)return pack
    if(copied(kind)&&usesLicensedObjects(revision))
      return error('Licensed 3D items may appear in a game, but cannot be repackaged as an editable template.',409)
    if(kind==='contest'&&!contestReady(revision.config))
      return error('Contest licences need a single-player Creative 2D or 3D game without map scenes.',409)
    if(moduleType(kind)||copied(kind)||kind==='contest'){
      if(kind==='maps'&&(!worldGame(revision.config)||!revision.config.creative?.scenes.length))return error('Choose a Creative FPS map project.',409)
      if(moduleType(kind)&&!helpers(revision,kind).length)return error('Add '+(packNames.get(kind)??'a reusable module')+' in Project files and publish this version.',409)
      if(moduleType(kind)){
        try{verifyPack(helpers(revision,kind))}
        catch(e){return error('The pack needs standalone modules. '+(e as Error).message.slice(0,180),409)}
      }
      if(fingerprints(revision,kind).some(d=>db.exec('SELECT 1 FROM lab_license WHERE buyer=? AND digest=?',user,d).toArray().length))
        return error('Purchased content can be used in games but cannot be resold unchanged.',409)
    }
    let edition:string|undefined
    if(kind==='premium'){
      if(!price||body.shareDraft!==true||typeof body.draftVersion!=='number'||body.draftVersion<=version)
        return error('Confirm the newer playable draft and set a nonzero price.')
      const prior=db.exec<{version:number;playable:string}>(`SELECT e.version,e.playable FROM lab_edition e JOIN lab_offer o ON o.id=e.offer
        WHERE o.project=? AND o.version=?`,id,version).toArray()[0]
      if(prior&&prior.version!==body.draftVersion)return error('This release already has a fixed premium edition. Publish a new free release first.',409)
      // A saved edition is fixed. Changing its price or selling it again must
      // not depend on the current draft, which may be much newer.
      const contents=prior?.playable??db.exec<{contents:string}>(`SELECT r.contents FROM projects p JOIN revisions r ON r.project=p.id AND r.version=p.version
        WHERE p.id=? AND p.version=?`,id,body.draftVersion).toArray()[0]?.contents
      if(!contents)return error('Your draft changed. Reload the listing.',409)
      const source=JSON.parse(contents) as Revision
      // Check the snapshot too. Its draft revision may already be pruned.
      if(endedLicense(db,id,body.draftVersion)||lacksStudioLicense(db,user,source))
        return error('This draft requires an active marketplace license.',409)
      const unsafe=releaseRisk(source,'')
      if(unsafe)return error(unsafe,422)
      if(!prior){
        const {title,description,config,art,kit}=playableCopy(source)
        if(worldGame(config)&&(config.arena||config.npcChat))return error('Choose a standalone edition without network features.',409)
        if(!(worldGame(config)?checkWorld(config):checkCourse(config)).ok)return error('This draft failed the gameplay check. Fix it before listing.',422)
        if(compatibilitySource(config)===compatibilitySource(revision.config))
          return error('The premium edition needs different gameplay from the free release.',409)
        edition=JSON.stringify({title,description,config,art,kit})
      }
    }
    const saved=db.exec<{id:string}>(`INSERT INTO lab_offer VALUES(?,?,?,?,?,1,?) ON CONFLICT(project,version,kind)
      DO UPDATE SET active=1,price=excluded.price RETURNING id`,crypto.randomUUID(),id,version,kind,price,now).one().id
    if(pack)db.exec('INSERT OR IGNORE INTO lab_studio VALUES(?,?,?,?)',saved,pack.name,pack.pack,pack.digest)
    if(edition)db.exec('INSERT OR IGNORE INTO lab_edition VALUES(?,?,?)',saved,body.draftVersion as number,edition)
    if(body.stripe===true)db.exec('INSERT OR IGNORE INTO market_optin VALUES(?)',saved)
    else db.exec('DELETE FROM market_optin WHERE offer=?',saved)
    if(['frame','pass','premium'].includes(kind))db.exec('INSERT OR IGNORE INTO lab_campaign VALUES(?,?)',saved,crypto.randomUUID())
  }else if(action==='hide'&&fork&&typeof id==='string'){
    db.exec('UPDATE lab_offer SET active=0 WHERE id=? AND project IN(SELECT id FROM projects WHERE owner=?)',id,user)
  }else if(action==='settle'&&fork){
    if(heldPartner(db,user)||db.exec('SELECT 1 FROM game_trade_holds WHERE owner=?',user).toArray().length)
      return error('Settlement is paused while a game is under review.',409)
    if(db.exec(sellerCases+' LIMIT 1',user).toArray().length)return error('Resolve open cases before settling test earnings.',409)
    const {earned,paid}=wallet()
    if(earned<=paid||body.amount!==earned-paid)return error('Refresh your available test earnings.',409)
    db.exec('UPDATE lab_wallet SET paid=earned WHERE owner=?',user)
    db.exec('INSERT INTO lab_payout VALUES(?,?,?)',user,now,earned-paid)
  }else if(action==='buy'||action==='reward'){
    if(typeof id!=='string')return error('Choose a listing.')
    const offer=db.exec<Offer>(listed+' AND o.id=?',id).toArray()[0]
    if(!offer||offer.owner===user||(!fork&&!['frame','pass','premium'].includes(offer.kind)))return error('This offer is unavailable.',404)
    if(offer.paused)
      return error('Sales for this game are paused for review.',409)
    if(action==='reward'){
      if(offer.kind!=='frame')return error('Select a frame first.')
      const claim=db.exec(`UPDATE lab_visit SET reward=? WHERE viewer=? AND offer=? AND first_seen<=? AND reward=0 RETURNING reward`,
        now,user,id,now-5000).toArray()
      if(!claim.length)return error('Preview the offer for five seconds. One test reward per frame.',409)
      db.exec('UPDATE lab_wallet SET coins=coins+10 WHERE owner=?',user)
    }else{
      if(db.exec("SELECT 1 FROM lab_claim WHERE buyer=? AND offer=? AND state='refunded'",user,id).toArray().length)return error('This order was refunded.',409)
      const existing=db.exec<{copy:string|null}>('SELECT copy FROM lab_order WHERE buyer=? AND offer=?',user,id).toArray()[0]
      if(existing)return fork&&copied(offer.kind)?renewCopy(db,user,id,fork):Response.json({ok:true,copy:existing.copy})
      const sale=market?.grant
      if(!sale&&pendingStripe(db,user,id))return error('Finish or cancel your Stripe checkout first.',409)
      if(sale&&(sale.buyer!==user||sale.offer!==id||sale.seller!==offer.owner||sale.amount!==price||!currentTerms(db,sale)))
        return error('The listing or recipients changed.',409)
      if(db.exec(`SELECT 1 FROM lab_team t WHERE t.offer=? AND t.accepted IS NOT NULL AND
        (t.partner=? OR EXISTS(SELECT 1 FROM user_limits u WHERE u.username=t.partner AND u.suspended=1))`,id,user).toArray().length)
        return error('This collaboration is unavailable for purchase.',409)
      if(!db.exec('SELECT 1 FROM lab_visit WHERE viewer=? AND offer=?',user,id).toArray().length||price!==offer.price||!sale&&price>wallet().coins)return error('Price changed or not enough test coins. Refresh the store.',409)
      const full=noRoom(db,user,offer)
      if(full)return full
      if(isStudioProduct(offer.kind)){
        const failure=grantStudioPack(db,user,id,offer.version,(JSON.parse(offer.contents) as Revision).title,now,!!market?.checkOnly)
        if(failure)return failure
      }
      if(market?.checkOnly)return Response.json({ok:true})
      let copy:string|null=null
      if(offer.kind==='models'||offer.kind==='art'){
        for(const item of packAssets(db,offer.project,offer.version,offer.owner,offer.kind)){
          const newId=crypto.randomUUID()
          const label=offer.kind==='models'?'Marketplace model from @':'Marketplace artwork from @'
          db.exec('INSERT INTO art_assets VALUES(?,?,?,?,?,?,0)',newId,user,item.slot,label+offer.owner,item.style,now)
          db.exec('INSERT INTO art_chunks SELECT ?,part,bytes FROM art_chunks WHERE asset=?',newId,item.id)
          db.exec('INSERT INTO lab_art_license(asset,offer) VALUES(?,?)',newId,id)
        }
      }
      if(moduleType(offer.kind)){
        const files=helpers(JSON.parse(offer.contents),offer.kind)
        if(!files.length)return error('No matching files in this release.',409)
        db.exec('INSERT INTO lab_modules VALUES(?,?,?,?)',user,id,now,JSON.stringify(files))
      }
      if(copied(offer.kind)){
        const created=fork!(playableCopy(JSON.parse(offer.contents)))
        if(typeof created!=='string')return created
        copy=created
        attributeCopy(db,copy,offer.project)
        db.exec('INSERT INTO lab_copy_license(project,offer) VALUES(?,?)',copy,id)
      }
      if(offer.kind==='contest')grantContest(db,user,offer,now)
      if(copy||moduleType(offer.kind))credit(JSON.parse(offer.contents),offer.kind)
      if(sale){
        db.exec('INSERT INTO lab_order VALUES(?,?,?,?,?,?)',user,id,price,sale.owner_amount,now,copy)
        db.exec('INSERT INTO market_grants VALUES(?,?,?)',user,id,sale.token)
        const release=db.exec<{number:number}>('SELECT max(number) number FROM game_releases WHERE project=?',offer.project).one().number
        db.exec('INSERT INTO lab_allocation VALUES(?,?,?,?,?,?,?)',user,id,sale.partner,sale.partner_amount,sale.platform,sale.direct,release)
      }else allocateSale(db,offer,user,price,now,copy)
      return Response.json({ok:true,copy})
    }
  }else if(action!=='browse')return error('Unsupported store operation.')
  if(action!=='browse')return Response.json({ok:true})
  const slug=typeof body.slug==='string'?body.slug:''
  if(!fork&&!slug)return error('Choose a game.')
  // Keep previous buyers' purchases visible for check-in, access and refund
  // requests. A trade hold only stops new transactions, including ad rewards.
  const focus=fork&&typeof body.focus==='string'&&body.focus.length===36?body.focus:undefined
  const storefront=!fork?" AND p.slug=? AND o.kind IN ('frame','pass','premium')":
    body.studio===true?" AND o.kind IN ('prefab','material','scene')":''
  const filter=fork?storeFilter(body):{sql:'',values:[]}
  if(filter instanceof Response)return filter
  const rows=db.exec<Offer>(listed+(focus?' AND o.id=?':'')+storefront+filter.sql+
    ` AND (h.id IS NULL
      OR EXISTS(SELECT 1 FROM lab_order WHERE buyer=? AND offer=o.id)
      OR (o.kind='pass' AND EXISTS(SELECT 1 FROM game_identities i JOIN lab_member m ON m.game=i.game_id
        WHERE i.project=p.id AND m.buyer=? AND m.customer IS NOT NULL))) ORDER BY o.created DESC,o.id DESC LIMIT ?`,
    ...(focus?[focus]:[]),...(fork?[]:[slug]),...filter.values,user,user,pageSize+1).toArray()
  const last=rows.length>pageSize?rows[pageSize-1]:undefined
  const next=last?last.created+'.'+last.id:null
  const offers=rows.slice(0,pageSize).map(row=>{
    const revision=JSON.parse(row.contents) as Revision
    const {title}=revision
    const includes=offerContents(db,row,revision)
    const own=row.owner===user
    if(!own&&!fork&&typeof body.channel==='string'&&body.channel.length===36&&
      db.exec('SELECT 1 FROM lab_campaign WHERE offer=? AND token=?',row.id,body.channel).toArray().length){
      const first=db.exec('INSERT OR IGNORE INTO lab_visit(viewer,offer,variant,first_seen,last_seen) VALUES(?,?,?,?,?)',
        user,row.id,crypto.getRandomValues(new Uint8Array(1))[0]%2,now,now)
      if(first.rowsWritten)db.exec('INSERT INTO lab_channel VALUES(?,?)',user,row.id)
    }
    if(!own)db.exec(`INSERT INTO lab_visit(viewer,offer,variant,first_seen,last_seen) VALUES(?,?,?,?,?)
      ON CONFLICT(viewer,offer) DO UPDATE SET last_seen=excluded.last_seen`,user,row.id,crypto.getRandomValues(new Uint8Array(1))[0]%2,now,now)
    const visit=db.exec<{variant:number;reward:number}>('SELECT variant,reward FROM lab_visit WHERE viewer=? AND offer=?',user,row.id).toArray()[0]
    const order=db.exec<{copy:string|null;gross:number;created:number;trashed:number}>(`SELECT t.gross,t.created,cp.id copy,l.trashed_at IS NOT NULL trashed
      FROM lab_order t LEFT JOIN projects cp ON cp.id=t.copy AND cp.owner=t.buyer
      LEFT JOIN project_lifecycle l ON l.project=cp.id WHERE t.buyer=? AND t.offer=?`,user,row.id).toArray().at(0)
    const claim=db.exec<{state:string}>('SELECT state FROM lab_claim WHERE buyer=? AND offer=?',user,row.id).toArray()[0]?.state
    const progress=row.kind==='pass'&&order?db.exec<{rank:number;last_day:number}>('SELECT rank,last_day FROM lab_pass WHERE buyer=? AND offer=?',user,row.id).toArray()[0]:undefined
    const premium=row.kind==='premium'?db.exec<{version:number;title:string;description:string}>(
      "SELECT version,json_extract(playable,'$.title') title,json_extract(playable,'$.description') description FROM lab_edition WHERE offer=?",row.id).toArray()[0]:undefined
    const connect=market?.enabled&&!row.paused&&!own&&!order&&row.price>=50&&recipients(db,row.id,row.owner,user)
    return {id:row.id,title,creator:row.owner,slug:row.slug,kind:row.kind,version:row.version,price:row.price,own,premium,includes,
      ...(connect?{stripe:true,stripeDemo:connect.demo}:{}),
      ...(row.paused?{paused:true}:{}),
      owned:!!order&&claim!=='refunded',claim,rank:progress?.rank??0,checkedIn:progress?.last_day===Math.floor(now/86400000),
      // The same rule as a dispute. The current price says nothing about this order.
      refundable:!!order&&!claim&&order.gross>0&&order.created>=now-refundWindow,
      copy:claim==='refunded'||order?.trashed?undefined:order?.copy,...(order?.trashed?{trashed:true}:{}),
      variant:visit?.variant,claimed:!!visit?.reward}
  })
  const sales=fork?db.exec(`SELECT o.id,o.project,o.version,o.kind,o.active,o.price,p.plays,
    (SELECT version FROM lab_edition WHERE offer=o.id) edition,json_extract(r.contents,'$.title') title,
    CASE WHEN p.visibility='public' AND p.live_version=o.version AND o.active=1 THEN p.slug END slug,
    (SELECT token FROM lab_campaign WHERE offer=o.id) channel,
    coalesce(sum(a.amount),0) shared,coalesce(sum(a.direct),0) direct,
    count(v.viewer) visitors,count(t.buyer) sales,coalesce(sum(t.gross),0) gross,coalesce(sum(t.share),0) net,
    sum(CASE WHEN v.variant=1 THEN 1 ELSE 0 END) viewsB,
    sum(CASE WHEN v.variant=1 AND t.buyer IS NOT NULL THEN 1 ELSE 0 END) salesB,
    sum(CASE WHEN v.last_seen-v.first_seen>=86400000 THEN 1 ELSE 0 END) repeatVisits
    FROM lab_offer o JOIN projects p ON p.id=o.project JOIN revisions r ON r.project=p.id AND r.version=o.version
    LEFT JOIN lab_visit v ON v.offer=o.id LEFT JOIN lab_order t ON t.buyer=v.viewer AND t.offer=v.offer
      AND NOT EXISTS(SELECT 1 FROM market_grants m WHERE m.buyer=t.buyer AND m.offer=t.offer)
      AND NOT EXISTS(SELECT 1 FROM lab_claim c WHERE c.buyer=t.buyer AND c.offer=t.offer AND c.state='refunded')
    LEFT JOIN lab_allocation a ON a.offer=t.offer AND a.buyer=t.buyer
    WHERE p.owner=? GROUP BY o.id ORDER BY o.created DESC LIMIT 100`,user).toArray():[]
  const modules=fork?purchasedPacks(db,user).flatMap(pack=>pack.files):[]
  const cases=fork?db.exec(sellerCases+' ORDER BY c.opened LIMIT 50',user).toArray():[]
  const settlementPaused=fork&&(heldPartner(db,user)||db.exec('SELECT 1 FROM game_trade_holds WHERE owner=?',user).toArray().length)
  // Past premiums remain playable through the ordinary shop, even for an
  // account without Studio access. A paid cosmetic ends with its release, but
  // its buyer keeps the refund request. Scope the query to this public game.
  const library=fork?marketDetails(db,user):{editions:db.exec(`SELECT t.offer,o.kind,coalesce(e.version,o.version) version,
      coalesce(json_extract(e.playable,'$.title'),json_extract(r.contents,'$.title')) title,
      coalesce(c.state,'active') state,t.created FROM lab_order t JOIN lab_offer o ON o.id=t.offer
      LEFT JOIN lab_edition e ON e.offer=t.offer JOIN projects p ON p.id=o.project JOIN game_releases g ON ${liveCondition}
      JOIN revisions r ON r.project=p.id AND r.version=o.version
      LEFT JOIN lab_claim c ON c.offer=t.offer AND c.buyer=t.buyer
      WHERE t.buyer=? AND p.slug=? AND p.visibility='public' AND (p.live_version<>o.version OR o.active=0)
      AND (o.kind='premium' OR o.kind IN ('frame','pass') AND t.gross>0 AND (t.created>=? OR c.state='open'))
      AND NOT EXISTS(SELECT 1 FROM blocked_games WHERE project=p.id)
      AND NOT EXISTS(SELECT 1 FROM user_limits WHERE username=p.owner AND suspended=1)
      ORDER BY t.created DESC LIMIT 100`,user,slug,now-refundWindow).toArray()}
  for(const sale of sales){
    const offer=sale.id as string
    if(db.exec('SELECT 1 FROM market_optin WHERE offer=?',offer).toArray().length){
      sale.stripe=1
      sale.stripeReady=+(!!market?.enabled&&!!recipients(db,offer,user))
    }
  }
  return Response.json({wallet:wallet(),offers,sales,modules,cases,...library,...(fork?{next,studioPacks:studioLibrary(db,user)}:{}),stripeEnabled:!!market?.enabled,...stripeHistory(db,user,!!fork,slug),...(settlementPaused?{settlementPaused:true}:{})},
    {headers:{'Cache-Control':'private, no-store'}})
}
export function revokeMarketLicense(db:SqlStorage,buyer:string,offer:string){
  endContestLicence(db,buyer,offer)
  db.exec('UPDATE lab_studio_grant SET ended=1 WHERE buyer=? AND offer=?',buyer,offer)
  db.exec('DELETE FROM lab_modules WHERE owner=? AND offer=?',buyer,offer)
  db.exec(`UPDATE lab_copy_license SET ended=1 WHERE offer=? AND project IN
    (SELECT id FROM projects WHERE owner=?)`,offer,buyer)
  db.exec(`UPDATE lab_art_license SET ended=1 WHERE offer=? AND asset IN
    (SELECT id FROM art_assets WHERE owner=?)`,offer,buyer)
  db.exec(`UPDATE lab_offer SET active=0 WHERE project IN
    (SELECT c.project FROM lab_copy_license c JOIN projects p ON p.id=c.project
      WHERE c.offer=? AND c.ended=1 AND p.owner=?)`,offer,buyer)
}
function purchasedPacks(db:SqlStorage,user:string){
  return db.exec<{offer:string;creator:string|null;version:number|null;title:string|null;files:string}>(`
    SELECT m.offer,p.owner creator,o.version,json_extract(r.contents,'$.title') title,m.files
    FROM lab_modules m LEFT JOIN lab_offer o ON o.id=m.offer LEFT JOIN projects p ON p.id=o.project
    LEFT JOIN revisions r ON r.project=p.id AND r.version=o.version
    WHERE m.owner=? ORDER BY m.created DESC LIMIT 100`,user)
    .toArray().map(v=>({...v,files:JSON.parse(v.files) as ScriptFile[]}))
}
