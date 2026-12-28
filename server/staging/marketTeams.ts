import type {SqlStorage} from '@cloudflare/workers-types'
import {worldGame} from '../../src/catalog'
import type {Draft,Revision} from '../../src/projects'
import {liveCondition} from './releases'
import {missingStudioLicense,usesLicensedObjects} from './studioMarket'
import {releaseRisk} from './safety'

// Both payment methods use the same consent and allocation rules.
// Only the coin purchase route may change lab_wallet balances.
export function initMarketTeams(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS lab_campaign(
    offer TEXT PRIMARY KEY REFERENCES lab_offer(id) ON DELETE CASCADE,
    token TEXT UNIQUE NOT NULL)`)
  db.exec(`CREATE TABLE IF NOT EXISTS lab_channel(
    viewer TEXT,offer TEXT,PRIMARY KEY(viewer,offer),
    FOREIGN KEY(viewer,offer) REFERENCES lab_visit(viewer,offer) ON DELETE CASCADE)`)
  db.exec(`CREATE TABLE IF NOT EXISTS lab_team(
    id TEXT PRIMARY KEY,offer TEXT UNIQUE NOT NULL REFERENCES lab_offer(id) ON DELETE CASCADE,
    partner TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
    percent INTEGER NOT NULL CHECK(percent BETWEEN 5 AND 75),
    accepted INTEGER,copy TEXT REFERENCES projects(id) ON DELETE SET NULL)`)
  db.exec('CREATE INDEX IF NOT EXISTS lab_team_partner ON lab_team(partner)')
  db.exec(`CREATE TABLE IF NOT EXISTS lab_allocation(
    buyer TEXT,offer TEXT,partner TEXT,amount INTEGER NOT NULL,platform INTEGER NOT NULL,
    direct INTEGER NOT NULL,release INTEGER NOT NULL,PRIMARY KEY(buyer,offer),
    FOREIGN KEY(buyer,offer) REFERENCES lab_order(buyer,offer) ON DELETE CASCADE)`)
  db.exec('CREATE INDEX IF NOT EXISTS lab_split_partner ON lab_allocation(partner)')
  // A future registration under the same handle must never inherit a past
  // creator's statements, refund liability or partner income.
  db.exec(`CREATE TRIGGER IF NOT EXISTS lab_detach_partner AFTER DELETE ON accounts
    BEGIN UPDATE lab_allocation SET partner=NULL WHERE partner=OLD.username; END`)
  // Keep a hold until moderation resolves it, even if deleting the project
  // removes its orders. The owner has the same protection in game_trade_holds.
  db.exec(`CREATE TABLE IF NOT EXISTS lab_partner_hold(
    hold TEXT REFERENCES game_trade_holds(id) ON DELETE CASCADE,
    partner TEXT REFERENCES accounts(username) ON DELETE CASCADE,PRIMARY KEY(hold,partner))`)
  db.exec(`CREATE TRIGGER IF NOT EXISTS lab_hold_partners AFTER INSERT ON game_trade_holds
    BEGIN INSERT OR IGNORE INTO lab_partner_hold SELECT NEW.id,a.partner
      FROM lab_allocation a JOIN lab_offer o ON o.id=a.offer
      WHERE o.project=NEW.project AND a.partner IS NOT NULL AND a.amount>0; END`)
  db.exec(`CREATE TABLE IF NOT EXISTS lab_edition(
    offer TEXT PRIMARY KEY REFERENCES lab_offer(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,playable TEXT NOT NULL)`)
  // Keep the status of the buyer's independent copy across seller deletion.
  // The source listing may disappear without invalidating an existing grant.
  db.exec(`CREATE TABLE IF NOT EXISTS lab_copy_license(
    project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    offer TEXT NOT NULL,ended INTEGER NOT NULL DEFAULT 0)`)
  db.exec(`CREATE TABLE IF NOT EXISTS lab_art_license(
    asset TEXT PRIMARY KEY REFERENCES art_assets(id) ON DELETE CASCADE,
    offer TEXT NOT NULL,ended INTEGER NOT NULL DEFAULT 0)`)
  db.exec('CREATE INDEX IF NOT EXISTS lab_art_offer ON lab_art_license(offer)')
  db.exec('CREATE INDEX IF NOT EXISTS lab_copy_offer ON lab_copy_license(offer)')
}

export function endedLicense(db:SqlStorage,id:string,version:number) {
  return missingStudioLicense(db,id,version)||db.exec(`SELECT 1 FROM lab_copy_license WHERE project=? AND ended=1
    UNION ALL SELECT 1 FROM art_refs r JOIN lab_art_license a ON a.asset=r.asset
    WHERE r.project=? AND r.version=? AND a.ended=1 LIMIT 1`,id,id,version).toArray().length>0
}

export function playableCopy(row:Revision):Draft {
  const {title,description,config,art,kit}=row
  if(worldGame(config)&&config.creative)config.creative.memory=''
  return {title,description,config,art,kit,prompt:''}
}
export function attributeCopy(db:SqlStorage,id:string,source:string){
  db.exec(`INSERT INTO discover_origins SELECT ?,p.id,g.number FROM projects p
    JOIN game_releases g ON ${liveCondition} WHERE p.id=?`,id,source)
}
const active=` FROM lab_offer o JOIN projects p ON p.id=o.project AND p.live_version=o.version
  JOIN game_releases g ON ${liveCondition}
  JOIN revisions r ON r.project=p.id AND r.version=o.version
  WHERE p.visibility='public' AND p.slug IS NOT NULL AND o.active=1
  AND NOT EXISTS(SELECT 1 FROM project_lifecycle l WHERE l.project=p.id AND l.trashed_at IS NOT NULL)
  AND NOT EXISTS(SELECT 1 FROM blocked_games b WHERE b.project=p.id)
  AND NOT EXISTS(SELECT 1 FROM game_trade_holds h WHERE h.project=p.id)
  AND NOT EXISTS(SELECT 1 FROM user_limits u WHERE u.username=p.owner AND u.suspended=1)`
const fail=(error:string,status=409)=>Response.json({error},{status})
export function teamAction(db:SqlStorage,user:string,body:Record<string,unknown>,now:number,
  fork:(draft:Draft)=>string|Response,credit:(revision:Revision)=>void){
  const {id,action,partner,percent}=body
  if(typeof id!=='string')return fail('Choose a listing.',400)
  if(action==='invite'){
    if(typeof partner!=='string'||partner===user||typeof percent!=='number'||!Number.isInteger(percent)||
      percent<5||percent>75||percent%5!==0||body.allowCopy!==true)
      return fail('Choose another public creator and confirm the collaboration terms.',400)
    const listing=db.exec<{contents:string}>('SELECT r.contents '+active+' AND o.id=? AND p.owner=?',id,user).toArray()[0]
    if(!listing)return fail('Select an active listing you own.')
    const warning=releaseRisk(JSON.parse(listing.contents),'')
    if(warning)return fail(warning,422)
    // Invitations never disclose the existence of a private account.
    if(!db.exec(`SELECT 1 FROM projects p JOIN game_releases g ON ${liveCondition}
      WHERE p.owner=? AND p.visibility='public' AND p.slug IS NOT NULL AND NOT EXISTS(
      SELECT 1 FROM blocked_games b WHERE b.project=p.id) AND NOT EXISTS(
      SELECT 1 FROM user_limits u WHERE u.username=p.owner AND u.suspended=1) LIMIT 1`,partner).toArray().length)
      return fail('Choose a creator with a public game.')
    if(db.exec<{n:number}>('SELECT count(*) n FROM lab_team WHERE partner=? AND accepted IS NULL',partner).one().n>=40)
      return fail('This creator is unavailable.')
    const added=db.exec('INSERT OR IGNORE INTO lab_team VALUES(?,?,?,?,NULL,NULL)',crypto.randomUUID(),id,partner,percent)
    return added.rowsWritten?Response.json({ok:true}):fail('This listing already has a partner or invitation.')
  }
  const team=db.exec<{partner:string;owner:string;offer:string;accepted:number|null;copy:string|null}>(
    `SELECT t.partner,p.owner,t.offer,t.accepted,t.copy FROM lab_team t JOIN lab_offer o ON o.id=t.offer
      JOIN projects p ON p.id=o.project WHERE t.id=? AND (t.partner=? OR p.owner=?)`,id,user,user).toArray()[0]
  if(!team)return fail('Invitation unavailable.',404)
  if(action==='leave'){
    db.exec('DELETE FROM lab_team WHERE id=?',id)
    return Response.json({ok:true})
  }
  if(team.partner!==user)return fail('Only the invited creator can do this.',403)
  const source=db.exec<{contents:string;project:string}>('SELECT r.contents,p.id project '+active+' AND o.id=?',team.offer).toArray()[0]
  if(!source)return fail('This release is unavailable.')
  if(action==='accept'&&team.accepted===null&&body.agree===true){
    db.exec('UPDATE lab_team SET accepted=? WHERE id=?',now,id)
    return Response.json({ok:true})
  }
  if(action==='teamCopy'&&team.accepted!==null&&!team.copy){
    const revision=JSON.parse(source.contents)
    const warning=releaseRisk(revision,'')
    if(warning)return fail(warning,422)
    // The owner's 3D licenses do not cover a partner, who could never publish the copy.
    if(usesLicensedObjects(revision))
      return fail('This game uses licensed 3D items, so it cannot be copied. The revenue split is unaffected.')
    const copy=fork(playableCopy(revision))
    if(typeof copy!=='string')return copy
    credit(revision)
    attributeCopy(db,copy,source.project)
    db.exec('UPDATE lab_team SET copy=? WHERE id=?',copy,id)
    return Response.json({ok:true,copy})
  }
  return fail('Refresh the collaboration terms.')
}

// Percent applies to the creator pool. Keep rounding remainders with the
// listing owner. Exact amounts stay attached to each order through refunds.
export function splitCoins(gross:number,direct:boolean,percent:number){
  const pool=Math.floor(gross*(direct?90:80)/100)
  const amount=Math.floor(pool*percent/100)
  return {owner:pool-amount,amount,platform:gross-pool}
}
export function allocateSale(db:SqlStorage,offer:{id:string;owner:string;project:string},buyer:string,
  gross:number,now:number,copy:string|null){
  const team=db.exec<{partner:string;percent:number}>('SELECT partner,percent FROM lab_team WHERE offer=? AND accepted IS NOT NULL',offer.id).toArray()[0]
  const direct=db.exec('SELECT 1 FROM lab_channel WHERE viewer=? AND offer=?',buyer,offer.id).toArray().length>0
  const {owner,amount,platform}=splitCoins(gross,direct,team?.percent??0)
  const release=db.exec<{number:number}>('SELECT max(number) number FROM game_releases WHERE project=?',offer.project).one().number
  db.exec('UPDATE lab_wallet SET coins=coins-? WHERE owner=?',gross,buyer)
  db.exec('UPDATE lab_wallet SET earned=earned+? WHERE owner=?',owner,offer.owner)
  if(team)db.exec('UPDATE lab_wallet SET earned=earned+? WHERE owner=?',amount,team.partner)
  db.exec('INSERT INTO lab_order VALUES(?,?,?,?,?,?)',buyer,offer.id,gross,owner,now,copy)
  db.exec('INSERT INTO lab_allocation VALUES(?,?,?,?,?,?,?)',buyer,offer.id,team?.partner??null,amount,platform,+direct,release)
}
export function heldPartner(db:SqlStorage,user:string){
  return db.exec(`SELECT 1 FROM lab_partner_hold WHERE partner=? UNION ALL
    SELECT 1 FROM lab_allocation a JOIN lab_offer o ON o.id=a.offer
    LEFT JOIN game_trade_holds h ON h.project=o.project
    LEFT JOIN lab_claim c ON c.offer=a.offer AND c.buyer=a.buyer
    WHERE a.partner=? AND a.amount>0 AND (h.id IS NOT NULL OR c.state='open') LIMIT 1`,user,user).toArray().length>0
}
export function marketDetails(db:SqlStorage,user:string){
  const teams=db.exec(`SELECT t.id,t.offer,t.partner,t.percent,t.accepted,p.owner,o.kind,o.version,
    json_extract(r.contents,'$.title') title,
    CASE WHEN t.partner=? THEN t.copy END copy,
    CASE WHEN cp.visibility='public' AND cp.owner=t.partner AND NOT EXISTS(
      SELECT 1 FROM blocked_games WHERE project=cp.id) AND NOT EXISTS(
      SELECT 1 FROM user_limits WHERE username=cp.owner AND suspended=1) THEN cp.slug END proposal
    FROM lab_team t JOIN lab_offer o ON o.id=t.offer JOIN projects p ON p.id=o.project
    JOIN revisions r ON r.project=p.id AND r.version=o.version
    LEFT JOIN projects cp ON cp.id=t.copy
    WHERE p.owner=? OR (t.partner=? AND o.id IN (SELECT o.id ${active}))
    ORDER BY t.accepted ASC LIMIT 100`,user,user,user).toArray()
  const receipts=db.exec(`SELECT o.kind,o.version,t.created,t.gross,p.owner,
    CASE WHEN EXISTS(SELECT 1 FROM market_grants m JOIN market_sales s USING(token)
      WHERE m.buyer=t.buyer AND m.offer=t.offer AND s.state='refunding')
      THEN 'refunding' ELSE coalesce(c.state,'active') END state,
    EXISTS(SELECT 1 FROM market_grants m WHERE m.buyer=t.buyer AND m.offer=t.offer) stripe,
    CASE WHEN p.visibility='public' AND NOT EXISTS(SELECT 1 FROM blocked_games WHERE project=p.id)
      AND NOT EXISTS(SELECT 1 FROM user_limits WHERE username=p.owner AND suspended=1)
      THEN p.slug END slug,
    a.release,t.offer,cp.id copy,e.version premiumVersion,
    EXISTS(SELECT 1 FROM project_lifecycle WHERE project=t.copy AND trashed_at IS NOT NULL) trashed,
    coalesce(json_extract(e.playable,'$.title'),json_extract(r.contents,'$.title')) title,
    (SELECT group_concat(aa.slot,', ') FROM lab_art_license l JOIN art_assets aa ON aa.id=l.asset
      WHERE l.offer=t.offer AND aa.owner=t.buyer) slots
    FROM lab_order t JOIN lab_offer o ON t.offer=o.id JOIN projects p ON p.id=o.project
    LEFT JOIN projects cp ON cp.id=t.copy AND cp.owner=t.buyer
      AND NOT EXISTS(SELECT 1 FROM project_lifecycle WHERE project=cp.id AND trashed_at IS NOT NULL)
    JOIN revisions r ON r.project=p.id AND r.version=o.version
    LEFT JOIN lab_edition e ON e.offer=t.offer
    LEFT JOIN lab_allocation a ON a.offer=t.offer AND a.buyer=t.buyer
    LEFT JOIN lab_claim c ON c.offer=t.offer AND c.buyer=t.buyer
    WHERE t.buyer=? ORDER BY t.created DESC LIMIT 100`,user).toArray()
  const shares=db.exec(`SELECT o.id,o.kind,p.owner,o.version,json_extract(r.contents,'$.title') title,
    sum(a.amount) earned,count(*) orders FROM lab_allocation a JOIN lab_offer o ON o.id=a.offer
    JOIN projects p ON p.id=o.project JOIN revisions r ON r.project=p.id AND r.version=o.version
    WHERE a.partner=? AND NOT EXISTS(SELECT 1 FROM market_grants m WHERE m.offer=a.offer AND m.buyer=a.buyer)
      AND NOT EXISTS(SELECT 1 FROM lab_claim c WHERE c.offer=a.offer
      AND c.buyer=a.buyer AND c.state='refunded') GROUP BY o.id LIMIT 100`,user).toArray()
  return {teams,receipts,shares,viewer:user}
}
