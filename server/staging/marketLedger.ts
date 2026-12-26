import type {SqlStorage} from '@cloudflare/workers-types'
import {validRecipient} from './creatorConnect'
import {splitCoins} from './marketTeams'

// The listing price is also the USD-cent quote only when its seller opts in.
// Cash events never mutate lab_wallet. Grant rows link the delivery of a
// product to its Stripe receipt, even if the seller later changes the terms.
export function initMarketLedger(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS market_optin(
    offer TEXT PRIMARY KEY REFERENCES lab_offer(id) ON DELETE CASCADE)`)
  db.exec(`CREATE TABLE IF NOT EXISTS market_sales(
    token TEXT PRIMARY KEY, offer TEXT NOT NULL, title TEXT NOT NULL,
    buyer TEXT REFERENCES accounts(username) ON DELETE SET NULL,
    seller TEXT REFERENCES accounts(username) ON DELETE SET NULL,
    partner TEXT REFERENCES accounts(username) ON DELETE SET NULL,
    amount INTEGER NOT NULL, owner_amount INTEGER NOT NULL, partner_amount INTEGER NOT NULL,
    platform INTEGER NOT NULL, direct INTEGER NOT NULL, team TEXT,
    destination TEXT NOT NULL, partner_destination TEXT, return_path TEXT NOT NULL,
    created INTEGER NOT NULL, state TEXT NOT NULL, lease INTEGER NOT NULL DEFAULT 0,
    session TEXT UNIQUE,url TEXT,payment TEXT UNIQUE,charge TEXT UNIQUE,fulfilled INTEGER,
    refund TEXT UNIQUE, retry INTEGER, attempts INTEGER NOT NULL DEFAULT 0,
    CHECK(amount=owner_amount+partner_amount+platform AND amount>=50 AND amount<=1000),
    CHECK(partner_destination IS NULL OR partner_destination<>destination))`)
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS market_once ON market_sales(buyer,offer)
    WHERE state NOT IN ('expired','refunded')`)
  db.exec('CREATE INDEX IF NOT EXISTS market_buyer ON market_sales(buyer,offer)')
  db.exec('CREATE INDEX IF NOT EXISTS market_seller ON market_sales(seller,created)')
  db.exec('CREATE INDEX IF NOT EXISTS market_partner ON market_sales(partner,created)')
  db.exec('CREATE INDEX IF NOT EXISTS market_retry ON market_sales(retry)')
  db.exec(`CREATE TABLE IF NOT EXISTS market_transfers(
    token TEXT REFERENCES market_sales(token),role TEXT NOT NULL,id TEXT UNIQUE NOT NULL,
    amount INTEGER NOT NULL,currency TEXT NOT NULL,reversal TEXT UNIQUE,PRIMARY KEY(token,role))`)
  db.exec(`CREATE TABLE IF NOT EXISTS market_grants(
    buyer TEXT,offer TEXT, token TEXT UNIQUE NOT NULL REFERENCES market_sales(token),
    PRIMARY KEY(buyer,offer), FOREIGN KEY(buyer,offer) REFERENCES lab_order(buyer,offer) ON DELETE CASCADE)`)
}

export type MarketSale={
  token:string;buyer:string;seller:string;partner:string|null;offer:string;title:string;team:string|null
  amount:number;owner_amount:number;partner_amount:number;platform:number;direct:number
  destination:string;partner_destination:string|null;return_path:string;created:number;state:string
  session:string|null;url:string|null;payment:string|null;charge:string|null;fulfilled:number|null;retry:number|null
  refund:string|null;lease:number;attempts:number
}
export function pendingStripe(db:SqlStorage,buyer:string,offer:string){
  return db.exec<MarketSale>("SELECT * FROM market_sales WHERE offer=? AND buyer=? AND state NOT IN ('expired','refunded')",offer,buyer).toArray()[0]
}
export function boundAccount(db:SqlStorage,user:string){
  const row=db.exec<{account:string|null;active:number}>('SELECT account,active FROM creator_connect WHERE owner=?',user).toArray()[0]
  return row?.active&&validRecipient(row.account)?row.account:null
}
export function recipients(db:SqlStorage,offer:string,seller:string,buyer?:string){
  if(!db.exec('SELECT 1 FROM market_optin WHERE offer=?',offer).toArray().length)return
  const team=db.exec<{partner:string;percent:number;id:string}>(
    'SELECT partner,percent,id FROM lab_team WHERE offer=? AND accepted IS NOT NULL',offer).toArray()[0]
  if(team&&(team.partner===buyer||db.exec('SELECT 1 FROM user_limits WHERE username=? AND suspended=1',team.partner).toArray().length))return
  const destination=boundAccount(db,seller)
  const partnerDestination=team?boundAccount(db,team.partner):null
  if(!destination||team&&(!partnerDestination||partnerDestination===destination))return
  return {destination,partnerDestination,team,demo:false}
}
export function reserveSale(db:SqlStorage,buyer:string,offer:string,seller:string,title:string,amount:number,path:string,now:number){
  const accounts=recipients(db,offer,seller,buyer)
  if(!accounts)return
  const {destination,partnerDestination,team}=accounts
  const direct=!!db.exec('SELECT 1 FROM lab_channel WHERE viewer=? AND offer=?',buyer,offer).toArray().length
  const split=splitCoins(amount,direct,team?.percent??0)
  const token=crypto.randomUUID()
  db.exec(`INSERT INTO market_sales(token,offer,title,buyer,seller,partner,amount,owner_amount,partner_amount,platform,direct,
    team,destination,partner_destination,return_path,created,state,retry) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'opening',?)`,
    token,offer,title,buyer,seller,team?.partner??null,amount,split.owner,split.amount,split.platform,+direct,
    team?.id??null,destination,partnerDestination,path,now,now+60000)
  return token
}
export function currentTerms(db:SqlStorage,sale:MarketSale){
  const a=recipients(db,sale.offer,sale.seller,sale.buyer)
  return !!a&&a.destination===sale.destination&&a.partnerDestination===sale.partner_destination&&
    (a.team?.id??null)===sale.team&&(a.team?.partner??null)===sale.partner
}
export function stripeHistory(db:SqlStorage,user:string,studio:boolean,slug:string){
  const stripeSales=studio?db.exec(`SELECT s.offer,s.title,s.amount gross,s.owner_amount owner,s.partner_amount partner,
    s.platform,s.direct,s.state,s.created,CASE WHEN s.seller=? THEN 'owner' ELSE 'partner' END role,
    (SELECT count(*) FROM market_transfers t WHERE t.token=s.token) transfers,
    (SELECT count(*) FROM market_transfers t WHERE t.token=s.token AND t.reversal IS NOT NULL) reversals
    FROM market_sales s WHERE (s.seller=? OR s.partner=?) AND s.payment IS NOT NULL ORDER BY s.created DESC LIMIT 100`,
    user,user,user).toArray():[]
  const pending=db.exec(`SELECT token,offer,title,amount gross,state FROM market_sales
    WHERE buyer=? AND state NOT IN ('expired','paid','refunded') AND (? OR return_path=?) ORDER BY created DESC LIMIT 20`,
    user,+studio,'/play/'+slug).toArray()
  return {stripeSales,pending}
}
export function openMarketOrder(db:SqlStorage,user:string){
  return !!db.exec(`SELECT 1 FROM market_sales s WHERE ? IN (s.buyer,s.seller,s.partner) AND
    (s.state NOT IN ('paid','expired','refunded') OR EXISTS(SELECT 1 FROM lab_claim c
      WHERE c.buyer=s.buyer AND c.offer=s.offer AND c.state='open')) LIMIT 1`,user).toArray().length
}
