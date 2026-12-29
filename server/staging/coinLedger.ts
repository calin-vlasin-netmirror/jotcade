// What Stripe did with each coin purchase: tax, fees, refunds and disputes.
// The coins themselves stay in studio_grants and coin_grants. This file makes
// them follow the money: a refund takes its share back, a dispute holds them.
import type {SqlStorage} from '@cloudflare/workers-types'
import type {CoinCheck,CoinFinance} from '../../src/finance-types'
import type {CoinSale,PaymentState} from './coinShop'
import type {Problem} from './alerts'
import {managed} from './coinShop'
import {settleOrder} from './studioCredits'

const hour=3600000,day=24*hour
const fail=(error:string,status=409)=>Response.json({error},{status})
export function initCoinLedger(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS coin_sales(
    receipt TEXT PRIMARY KEY REFERENCES studio_grants(receipt), payment TEXT NOT NULL UNIQUE, coins INTEGER NOT NULL,
    gross INTEGER NOT NULL, tax INTEGER NOT NULL, country TEXT NOT NULL, refunded INTEGER NOT NULL DEFAULT 0,
    dispute TEXT NOT NULL DEFAULT '', seen INTEGER NOT NULL DEFAULT 0,
    currency TEXT, amount INTEGER, fee INTEGER, withheld INTEGER)`)
  db.exec('CREATE TABLE IF NOT EXISTS coin_checks(id INTEGER PRIMARY KEY CHECK(id=1), started INTEGER NOT NULL, done INTEGER, result TEXT, failed INTEGER, problem TEXT)')
}

const whole=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0
/** Stripe's newest answer decides. An older one that arrives late changes nothing. */
function follow(db:SqlStorage,s:PaymentState){
  const sale=db.exec<{receipt:string;coins:number;gross:number;seen:number}>('SELECT receipt,coins,gross,seen FROM coin_sales WHERE payment=?',s.payment).toArray()[0]
  if(!sale)return Response.json({ok:true,known:false})
  if(!whole(s.refunded)||!whole(s.seen)||!['','open','won','lost'].includes(s.dispute))return fail('Invalid payment.',400)
  if(s.seen<sale.seen)return Response.json({ok:true,known:true})
  db.exec('UPDATE coin_sales SET refunded=?,dispute=?,seen=? WHERE receipt=?',s.refunded,s.dispute,s.seen,sale.receipt)
  if(s.settled)db.exec('UPDATE coin_sales SET currency=?,amount=?,fee=?,withheld=? WHERE receipt=?',s.settled.currency,s.settled.amount,s.settled.fee,s.settled.withheld,sale.receipt)
  const gone=s.refunded>=sale.gross||s.dispute==='open'||s.dispute==='lost'
  db.exec('UPDATE studio_grants SET voided=? WHERE receipt=?',Number(gone),sale.receipt)
  // A partial refund takes its share of the coins, but never coins that already paid for a game.
  const spent=db.exec<{n:number}>(`SELECT coalesce(sum(c.coins),0) n FROM coin_spend c JOIN ai_usage a ON a.id=c.request
    WHERE c.receipt=? AND (a.finished IS NULL OR a.success=1)`,sale.receipt).one().n
  const left=Math.floor(sale.coins*Math.max(0,sale.gross-s.refunded)/sale.gross)
  db.exec('UPDATE coin_grants SET coins=? WHERE receipt=?',Math.min(sale.coins,Math.max(spent,left)),sale.receipt)
  return Response.json({ok:true,known:true})
}

/** Messages about coin payments that the site has already confirmed with Stripe. */
export function coinReceipt(db:SqlStorage,b:Record<string,unknown>,now:number):Response{
  if(b.action==='check')return checkStep(db,b,now)
  if(b.action==='state')return follow(db,b as unknown as PaymentState)
  if(b.action!=='sale')return ['expire','link','cancel'].includes(String(b.action))?settleOrder(db,b,'test'):fail('Unknown message.',400)
  const {gross,tax,country,state,...order}=b as unknown as CoinSale&{action:string}
  if(!whole(gross)||!whole(tax)||tax>=gross||typeof country!=='string'||!state||state.payment!==order.payment)return fail('Invalid receipt.',400)
  if(!db.exec('SELECT 1 FROM studio_orders WHERE token=? AND seller=?',order.token,managed).toArray().length)return fail('Order mismatch.')
  const answer=settleOrder(db,{...order,action:undefined},'test')
  if(!answer.ok)return answer
  db.exec(`INSERT OR IGNORE INTO coin_sales(receipt,payment,coins,gross,tax,country)
    SELECT receipt,?,coins,?,?,? FROM coin_grants WHERE receipt=?`,state.payment,gross,tax,country,order.receipt)
  return follow(db,state)
}

/** The daily comparison with Stripe asks in small steps, see coinCheck.ts. */
function checkStep(db:SqlStorage,b:Record<string,unknown>,now:number):Response{
  const texts=(x:unknown)=>Array.isArray(x)?x.filter((v):v is string=>typeof v==='string').slice(0,200):[]
  const list=(sql:string,...values:(string|number)[])=>db.exec<{id:string}>(sql,...values).toArray().map(r=>r.id)
  switch(b.step){
    case 'start':{
      const last=db.exec<{done:number|null;started:number}>('SELECT done,started FROM coin_checks WHERE id=1').toArray()[0]
      if(last?.done&&now-last.done<20*hour)return Response.json({due:false})
      db.exec('INSERT OR IGNORE INTO coin_checks(id,started) VALUES(1,?)',now)
      return Response.json({due:true,since:Math.min(now,last?.done??now)-(last?.done?7:30)*day,
        // An open dispute can end months later, and a slow payment has no fee yet.
        again:list(`SELECT payment id FROM coin_sales WHERE dispute='open' OR currency IS NULL ORDER BY seen LIMIT 50`),
        ours:list(`SELECT s.receipt id FROM coin_sales s JOIN studio_grants g USING(receipt) WHERE g.at>=? AND g.at<? ORDER BY g.at DESC LIMIT 500`,now-2*day,now-hour),
        // A plan whose last month is over blocks the next one until we know that it ended.
        plans:db.exec(`SELECT o.token,o.subscription FROM studio_orders o JOIN studio_grants g USING(token) WHERE o.seller=? AND o.closed=0 AND o.subscription IS NOT NULL
          GROUP BY o.token HAVING max(g.expires)<? ORDER BY max(g.expires) DESC LIMIT 20`,managed,now-day).toArray()})
    }
    case 'unknown':{
      const ids=texts(b.ids)
      const have=new Set(ids.length?list(`SELECT receipt id FROM coin_sales WHERE receipt IN (${ids.map(()=>'?').join()})`,...ids):[])
      return Response.json({ids:ids.filter(id=>!have.has(id))})
    }
    case 'changed':{
      // Payments whose refund or dispute is newer than what we last read.
      const rows=(Array.isArray(b.rows)?b.rows:[]).slice(0,200) as {payment:string;at:number}[]
      return Response.json({ids:[...new Set(rows.filter(r=>db.exec('SELECT 1 FROM coin_sales WHERE payment=? AND seen<=?',r.payment,r.at).toArray().length).map(r=>r.payment))]})
    }
    case 'done':
      db.exec('UPDATE coin_checks SET done=?,result=?,failed=NULL,problem=NULL WHERE id=1',now,JSON.stringify(b.result))
      return Response.json({ok:true})
    case 'failed':
      db.exec('UPDATE coin_checks SET failed=?,problem=? WHERE id=1',now,String(b.problem).slice(0,160))
      return Response.json({ok:true})
  }
  return fail('Unknown step.',400)
}
function lastCheck(db:SqlStorage):CoinCheck|undefined{
  const row=db.exec<{started:number;done:number|null;result:string|null;failed:number|null;problem:string|null}>('SELECT * FROM coin_checks WHERE id=1').toArray()[0]
  if(!row)return
  return {started:row.started,...(row.done&&row.result?{done:row.done,result:JSON.parse(row.result) as CoinCheck['result']}:{}),
    ...(row.failed?{failed:row.failed,problem:row.problem??''}:{})}
}

export function coinProblems(db:SqlStorage,now:number):Problem[]{
  const found:Problem[]=[],check=lastCheck(db),many=(n:number,one:string,more:string)=>n+' '+(n===1?one:more)
  if(check&&now-(check.done??check.started)>31*hour)
    found.push({key:'coins-check',text:'Coin payments were not compared with Stripe for '+Math.floor((now-(check.done??check.started))/hour)+' hours.'+(check.problem?' Reason: '+check.problem:'')})
  const {unmatched=0,missing=0}=check?.result??{}
  if(unmatched)found.push({key:'coins-unmatched',text:many(unmatched,'payment','payments')+' at Stripe got no coins in Jotcade. Give the buyer the coins or the money back. docs/coin-payments.md says how.'})
  if(missing)found.push({key:'coins-missing',text:many(missing,'coin purchase','coin purchases')+' in Jotcade cannot be found at Stripe.'})
  const open=db.exec<{n:number}>("SELECT count(*) n FROM coin_sales WHERE dispute='open'").one().n
  if(open)found.push({key:'coins-dispute',text:many(open,'coin payment is','coin payments are')+' disputed. Stripe answers for you, and the coins are on hold until it ends.'})
  return found
}

/** For the Finance page. Amounts in USD cents, except what Stripe settled in the bank currency. */
export function coinFinance(db:SqlStorage,bounds:[number,number]):CoinFinance|undefined{
  const check=lastCheck(db)
  const inside='FROM coin_sales s JOIN studio_grants g USING(receipt) WHERE g.at>=? AND g.at<?'
  const countries=db.exec<CoinFinance['countries'][number]>(`SELECT s.country,count(*) sales,sum(s.gross) grossCents,sum(s.tax) taxCents,
    sum(min(s.refunded,s.gross)) refundedCents ${inside} GROUP BY s.country ORDER BY grossCents DESC,s.country`,...bounds).toArray()
  if(!countries.length&&!check)return
  const settled=db.exec<CoinFinance['settled'][number]>(`SELECT s.currency,count(*) sales,sum(s.amount) amount,sum(s.fee-s.withheld) fees,
    sum(s.withheld) withheld,sum(s.amount-s.fee) net ${inside} AND s.currency IS NOT NULL GROUP BY s.currency ORDER BY sales DESC`,...bounds).toArray()
  const totals=db.exec<{waiting:number;open:number;lost:number;won:number}>(`SELECT count(*) FILTER(WHERE s.currency IS NULL) waiting,
    count(*) FILTER(WHERE s.dispute='open') open,count(*) FILTER(WHERE s.dispute='lost') lost,count(*) FILTER(WHERE s.dispute='won') won ${inside}`,...bounds).one()
  return {countries,settled,...totals,...(check?{check}:{})}
}
