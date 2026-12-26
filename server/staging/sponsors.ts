import type {SqlStorage} from '@cloudflare/workers-types'
import {publicReviewGame} from './reviews'
import {salesPaused} from './gameTrade'
import type {PlanStatus} from '../../src/studioOffers'
import {gameRoute,initConnectSessions} from './connectRouting'
import {sponsorPrice,sponsorFee,initRefunds,creatorSales,recordRefund} from './connectRefunds'
const week=7*86400000
const fail=(error:string,status=409)=>Response.json({error},{status})
type Mode=PlanStatus['mode']
export {sponsorPrice,sponsorFee}
// A creator activates a named, seven-day placement. No ad network or arbitrary URLs.
export function initSponsors(db:SqlStorage){
  initConnectSessions(db)
  initRefunds(db)
  db.exec(`CREATE TABLE IF NOT EXISTS sandbox_connect_games(
    game TEXT PRIMARY KEY REFERENCES game_identities(game_id) ON DELETE CASCADE,
    owner TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,destination TEXT NOT NULL)`)
  db.exec(`CREATE TABLE IF NOT EXISTS sponsor_games(game TEXT PRIMARY KEY REFERENCES game_identities(game_id) ON DELETE CASCADE)`)
  db.exec(`CREATE TABLE IF NOT EXISTS sponsor_bookings(
    token TEXT PRIMARY KEY,game TEXT NOT NULL,mode TEXT NOT NULL,buyer TEXT REFERENCES accounts(username) ON DELETE SET NULL,
    owner TEXT REFERENCES accounts(username) ON DELETE SET NULL,created INTEGER,paid INTEGER,payment TEXT UNIQUE,voided INTEGER DEFAULT 0)`)
  db.exec('CREATE INDEX IF NOT EXISTS booked_game ON sponsor_bookings(game,mode,created)')
  db.exec('CREATE INDEX IF NOT EXISTS booked_owner ON sponsor_bookings(owner,mode,paid)')
  // Keep the original recipient even if an operator changes the game mapping
  // after a buyer starts Checkout. Never expose Stripe identifiers in earnings.
  db.exec(`CREATE TABLE IF NOT EXISTS sponsor_routes(
    token TEXT PRIMARY KEY REFERENCES sponsor_bookings(token) ON DELETE CASCADE,
    destination TEXT NOT NULL,transfer TEXT UNIQUE)`)
}
export function sponsorAction(db:SqlStorage,viewer:string|null,b:Record<string,unknown>,mode:Mode,destinations:string|undefined,now:number,includeClub=false){
  if(b.action==='earnings'&&viewer){
    if(mode==='test')return Response.json({mode,rows:creatorSales(db,viewer,includeClub)})
    const rows=db.exec(`SELECT 'sponsor' kind,? gross,? creator,? platform,paid,0 refunded
      FROM sponsor_bookings WHERE owner=? AND mode=? AND paid IS NOT NULL AND voided=0
      ORDER BY paid DESC LIMIT 50`,sponsorPrice,sponsorPrice-sponsorFee,sponsorFee,viewer,mode).toArray()
    return Response.json({mode,rows})
  }
  if(typeof b.slug!=='string'||!/^[a-z0-9-]{1,64}$/.test(b.slug))return fail('Choose a published game.',400)
  const game=publicReviewGame(db,b.slug)
  if(!game||game.gameId.startsWith('builtin-')||db.exec('SELECT 1 FROM user_limits WHERE username=? AND suspended=1',game.owner).toArray().length)return fail('Game unavailable.',404)
  const {gameId:id,owner}=game
  const paused=salesPaused(db,id)
  const enabled=()=>!!db.exec('SELECT 1 FROM sponsor_games WHERE game=?',id).toArray().length
  if(b.action==='configure'){
    if(viewer!==owner||typeof b.enabled!=='boolean'||game.number!==b.release)return fail('Reload the current release.',403)
    if(paused&&b.enabled)return fail('New sponsorships are paused for review.')
    if(b.enabled)db.exec('INSERT OR IGNORE INTO sponsor_games VALUES(?)',id)
    else db.exec('DELETE FROM sponsor_games WHERE game=?',id)
    return Response.json({ok:true})
  }
  const {test,destination,recipient}=gameRoute(db,destinations,id,owner)
  if(b.action==='connect'){
    if(!viewer||viewer!==owner||typeof b.enabled!=='boolean'||game.number!==b.release||mode!=='test'||!test)
      return fail('Sandbox recipient unavailable for this release.',403)
    if(paused&&b.enabled)return fail('Sales are paused for review.')
    if(b.enabled)db.exec('INSERT OR REPLACE INTO sandbox_connect_games(game,owner,destination) VALUES(?,?,?)',id,owner,test)
    else db.exec('DELETE FROM sandbox_connect_games WHERE game=? AND owner=?',id,owner)
    return Response.json({ok:true})
  }
  const ready=!paused&&mode==='test'&&!!destination
  const booking=db.exec<{paid:number|null;token:string;buyer:string|null;created:number}>(`SELECT paid,token,buyer,created FROM sponsor_bookings
    WHERE game=? AND mode=? AND voided=0 AND (paid>? OR (paid IS NULL AND (created>? OR
      EXISTS(SELECT 1 FROM connect_sessions s WHERE s.token=sponsor_bookings.token)))) ORDER BY created DESC LIMIT 1`,
      id,mode,now-week,now-3600000).toArray()[0]
  const canResume=booking&&!booking.paid&&booking.buyer===viewer&&booking.created>=now-1500000&&booking.created<=now&&ready&&
    !!db.exec('SELECT 1 FROM sponsor_routes WHERE token=? AND destination=?',booking.token,destination).toArray().length
  if(b.action==='status')return Response.json({mode,enabled:enabled(),ready,active:booking?.paid?booking.buyer:null,
    ...(viewer===owner&&mode==='test'&&recipient?{recipient,sandboxConnected:!!destination}:{}),
    ...(paused&&viewer===owner?{paused:true}:{}),
    canBook:!!(ready&&enabled()&&viewer&&viewer!==owner&&(!booking||canResume)),viewer})
  if(b.action!=='book'||!viewer||viewer===owner||viewer!==b.viewer||!enabled()||!ready)return fail('Sponsorship is unavailable.',403)
  if(booking&&!canResume)return fail('This placement is reserved.')
  const token=booking?.token??crypto.randomUUID()
  if(!booking){
    db.exec('INSERT INTO sponsor_bookings(token,game,mode,buyer,owner,created) VALUES(?,?,?,?,?,?)',token,id,mode,viewer,owner,now)
    db.exec('INSERT INTO sponsor_routes(token,destination) VALUES(?,?)',token,destination)
    if(recipient==='individual')db.exec('INSERT INTO connect_individual_orders VALUES(?)',token)
  }
  return Response.json({action:'sponsor',token,destination,slug:b.slug,created:booking?.created??now})
}
export function sponsorReceipt(db:SqlStorage,b:Record<string,unknown>,mode:Mode){
  if(b.action==='sponsorExpire'&&typeof b.token==='string'&&mode==='test'){
    db.exec('UPDATE sponsor_bookings SET voided=1 WHERE token=? AND mode=? AND paid IS NULL',b.token,mode)
    return Response.json({ok:true})
  }
  if(typeof b.token!=='string'||typeof b.at!=='number'||!Number.isSafeInteger(b.at)||b.at<=0||
    typeof b.payment!=='string'||!/^pi_[A-Za-z0-9]+$/.test(b.payment)||b.amount!==sponsorPrice||
    typeof b.transfer!=='string'||!/^tr_[A-Za-z0-9]+$/.test(b.transfer)||typeof b.destination!=='string'||
    mode!=='test')return fail('Invalid sponsorship receipt.',400)
  // Deliveries can repeat after a reversal. A retry must never restore a voided
  // placement, replace its payment, or credit the same payment to two games.
  const route=db.exec<{payment:string|null;transfer:string|null}>(`SELECT b.payment,r.transfer
    FROM sponsor_bookings b JOIN sponsor_routes r USING(token)
    WHERE b.token=? AND b.mode=? AND r.destination=?`,b.token,mode,b.destination).toArray()[0]
  if(!route||route.payment&&route.payment!==b.payment||route.transfer&&route.transfer!==b.transfer||
    db.exec('SELECT 1 FROM sponsor_bookings WHERE payment=? AND token<>?',b.payment,b.token).toArray().length||
    db.exec('SELECT 1 FROM sponsor_routes WHERE transfer=? AND token<>?',b.transfer,b.token).toArray().length)
    return fail('Sponsorship receipt does not match this booking.')
  // Both updates run in the StudioStore transaction. A reversal arriving first
  // or observed directly on a charge must survive every redelivery.
  db.exec('UPDATE sponsor_routes SET transfer=? WHERE token=?',b.transfer,b.token)
  db.exec(`UPDATE sponsor_bookings SET payment=?,paid=coalesce(paid,?),
    voided=voided OR ? OR EXISTS(SELECT 1 FROM studio_reversals WHERE reference=?)
    WHERE token=?`,b.payment,b.at,Number(b.refunded===true),b.payment,b.token)
  if(b.partial)return recordRefund(db,{action:'connectRefund',payment:b.payment,transfer:b.transfer,amount:sponsorPrice,refunded:b.partial},Date.now())
  return Response.json({ok:true})
}
