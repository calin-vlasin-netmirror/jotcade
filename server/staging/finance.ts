import type { SqlStorage } from '@cloudflare/workers-types'
import { financePeriods, type Allocation, type FinancePeriod, type FinanceReport, type SalesLedger, type MarketAmounts, type MarketFinance } from '../../src/finance-types'
import { coinFinance } from './coinLedger'
import { sponsorFee, sponsorPrice, clubFee, clubPrice, refundable } from './connectRefunds'

const day = 86400000
function interval(period: FinancePeriod, now: number): [number, number] {
  const date = new Date(now)
  const start = (offset: number) => Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+offset,1)
  switch (period) {
    case 'today': return [Math.floor(now/day)*day,now+1]
    case 'month': return [start(0),now+1]
    case 'previous': return [start(-1),start(0)]
    case 'all': return [0,now+1]
  }
}
const blank = ():SalesLedger => ({
  sales:0,studioCents:0,packCents:0,clubCents:0,sponsorshipCents:0,creatorCents:0,platformCents:0,reversals:0,reversedCents:0,
})

// These orders are separate charges and transfers in the staging sandbox.
// Keep the original USD quote. Stripe transfer records can be denominated
// in another currency and must never multiply the gross or shift the period.
function marketFinance(db:SqlStorage,bounds:[number,number]):MarketFinance|undefined {
  if(!db.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name='market_sales'").toArray().length)return
  const zero=():MarketAmounts=>({orders:0,grossCents:0,creatorCents:0,partnerCents:0,platformCents:0})
  const report:MarketFinance={paid:zero(),refunded:zero(),pending:0,refunding:0,review:0,reversals:0}
  const rows=db.exec<MarketAmounts & {bucket:string;reversed:number}>(`WITH history AS (
    SELECT token,amount,owner_amount,partner_amount,platform,
      CASE WHEN state IN ('open','opening','processing') THEN 'pending'
           WHEN state='refunding' THEN 'refunding'
           WHEN state IN ('paid','refunded') AND length(payment)>0 AND length(charge)>0
             AND (state='refunded' OR fulfilled IS NOT NULL) AND owner_amount>0 AND partner_amount>=0
             AND platform>0 AND amount=owner_amount+partner_amount+platform THEN state
           ELSE 'review' END bucket
    FROM market_sales WHERE coalesce(fulfilled,created)>=? AND coalesce(fulfilled,created)<? AND state<>'expired'
  ) SELECT bucket,count(*) orders,sum(amount) grossCents,sum(owner_amount) creatorCents,
      sum(partner_amount) partnerCents,sum(platform) platformCents,
      sum((SELECT count(*) FROM market_transfers t WHERE t.token=history.token AND t.reversal IS NOT NULL)) reversed
    FROM history GROUP BY bucket`,...bounds).toArray()
  for(const {bucket,reversed,...amounts} of rows){
    if(bucket==='paid'||bucket==='refunded')report[bucket]=amounts
    else if(bucket==='pending'||bucket==='refunding')report[bucket]=amounts.orders
    else report.review+=amounts.orders
    if(bucket==='refunded')report.reversals=reversed
  }
  return report
}

// Never infer sales from a checkout attempt, redirect, active subscription,
// marketplace test coins or click. A reversed sale restates its original period.
// Club receipts are verified destination charges from the dedicated sandbox.
// Club access or a subscription state change alone is never a paid receipt.
const posted = `SELECT CASE WHEN o.sku IN ('creator','pro','studio','pack')
      AND typeof(g.amount)='integer' AND g.amount>0 AND g.voided IN (0,1)
      THEN o.mode END AS mode, o.owner AS account, NULL AS project, o.sku AS kind,
    g.amount-CASE WHEN g.voided=0 THEN coalesce(s.refunded,0) ELSE 0 END AS amount, 0 AS creator, g.voided,
    CASE WHEN g.voided=0 THEN coalesce(s.refunded,0) ELSE 0 END AS refunded
  FROM studio_grants g LEFT JOIN studio_orders o ON o.token=g.token LEFT JOIN coin_sales s ON s.receipt=g.receipt
  WHERE g.at>=? AND g.at<?
  UNION ALL
  SELECT CASE WHEN b.mode IN ('live','test') AND b.voided IN (0,1) AND length(b.payment)>0
      THEN b.mode END, b.owner, p.id, 'placement', ${sponsorPrice}-coalesce(f.refunded,0),
      ${sponsorPrice-sponsorFee}-(coalesce(f.refunded,0)*4+2)/5,b.voided,coalesce(f.refunded,0)
  FROM sponsor_bookings b LEFT JOIN game_identities i ON i.game_id=b.game
  LEFT JOIN sponsor_routes d ON d.token=b.token
  LEFT JOIN connect_refunds f ON b.mode='test' AND f.payment=b.payment AND f.transfer=d.transfer AND f.amount=${sponsorPrice}
  LEFT JOIN projects p ON p.id=i.project AND p.owner=b.owner
  WHERE b.paid>=? AND b.paid<?
  UNION ALL
  SELECT CASE WHEN o.game=c.game AND o.owner=c.owner AND length(o.destination)>0
      AND c.amount=${clubPrice} AND c.creator=${clubPrice-clubFee} AND c.voided IN (0,1)
      AND length(c.payment)>0 AND length(c.invoice)>0 AND length(c.transfer)>0
      THEN 'test' END, c.owner, p.id, 'club', c.amount-coalesce(f.refunded,0),
      c.creator-(coalesce(f.refunded,0)*4+2)/5, c.voided,coalesce(f.refunded,0)
  FROM club_receipts c LEFT JOIN club_orders o ON o.subscription=c.subscription
  LEFT JOIN connect_refunds f ON f.payment=c.payment AND f.transfer=c.transfer AND f.amount=c.amount
  LEFT JOIN game_identities i ON i.game_id=c.game
  LEFT JOIN projects p ON p.id=i.project AND p.owner=c.owner
  WHERE c.paid>=? AND c.paid<?`

// An account can have multiple games. A matching owner and exact linked
// request are required. Never spread unrelated AI costs across that portfolio.
const spending = `SELECT a.username AS account, p.id AS project, a.cost, a.held,
    a.success, a.finished
  FROM ai_usage a LEFT JOIN studio_cost_links l ON l.request=a.id
  LEFT JOIN studio_chats c ON c.id=l.thread AND c.owner=a.username
  LEFT JOIN projects p ON p.id=c.id AND p.owner=a.username
  WHERE a.started>=? AND a.started<?`

function allocations(db: SqlStorage, bounds: [number,number], games:boolean) {
  return db.exec<Allocation>(`WITH costs AS (${spending}), receipts AS (${posted}),
    combined AS (
      SELECT account,project,1 AS requests,cost,held,
        CASE WHEN success=0 THEN cost ELSE 0 END AS failed,0 AS platform,0 AS creator FROM costs
      UNION ALL
      SELECT account,project,0,0,0,0,amount-creator,creator FROM receipts
        WHERE mode='live' AND voided=0 AND amount>=creator
    ), ranked AS (
      SELECT u.username AS account, ${games?'x.project':'NULL'} AS project,
        sum(requests) AS requests,sum(cost) AS costMicros,sum(held) AS heldMicros,
        sum(failed) AS failedMicros,sum(platform) AS platformCents,sum(creator) AS creatorCents
      FROM combined x LEFT JOIN accounts u ON u.username=x.account
      ${games?'WHERE x.project IS NOT NULL':''}
      GROUP BY u.username${games?',x.project':''}
      ORDER BY costMicros DESC, heldMicros DESC, platformCents DESC, account, project LIMIT 50
    )
    SELECT k.account,k.requests,k.costMicros,k.heldMicros,k.failedMicros,k.platformCents,k.creatorCents,
      json_extract(r.contents,'$.title') AS title
    FROM ranked k LEFT JOIN projects p ON p.id=k.project AND p.owner=k.account
      AND p.visibility='public' AND NOT EXISTS(SELECT 1 FROM blocked_games b WHERE b.project=p.id)
    LEFT JOIN revisions r ON r.project=p.id AND r.version=p.live_version
    ORDER BY k.costMicros DESC,k.heldMicros DESC,k.platformCents DESC,k.account,k.project`,
    ...bounds,...bounds,...bounds,...bounds).toArray()
}

export function finance(db:SqlStorage, now:number, period:unknown):Response {
  if(typeof period!=='string'||!Object.hasOwn(financePeriods,period))return Response.json({error:'Choose a finance period.'},{status:400})
  const selected=period as FinancePeriod
  const bounds=interval(selected,now)
  const sales={preview:blank(),test:blank(),live:blank()}
  let unclassified=0
  const rows=db.exec<SalesLedger & {mode:string|null; entries:number}>(`WITH receipts AS (${posted})
    SELECT mode,count(*) AS entries,count(CASE WHEN voided=0 THEN 1 END) AS sales,
    sum(CASE WHEN kind IN ('creator','pro','studio') AND voided=0 THEN amount ELSE 0 END) AS studioCents,
    sum(CASE WHEN kind='pack' AND voided=0 THEN amount ELSE 0 END) AS packCents,
    sum(CASE WHEN kind='placement' AND voided=0 THEN amount ELSE 0 END) AS sponsorshipCents,
    sum(CASE WHEN kind='club' AND voided=0 THEN amount ELSE 0 END) AS clubCents,
    sum(CASE WHEN voided=0 THEN creator ELSE 0 END) AS creatorCents,
    sum(CASE WHEN voided=0 THEN amount-creator ELSE 0 END) AS platformCents,
    sum(refunded+CASE WHEN voided<>0 THEN amount ELSE 0 END) AS reversedCents,
    count(CASE WHEN voided<>0 OR refunded>0 THEN 1 END) AS reversals
    FROM receipts GROUP BY mode`,...bounds,...bounds,...bounds).toArray()
  for(const {mode,entries,...row} of rows){
    if(mode==='live'||mode==='test'||mode==='preview')sales[mode]=row
    else unclassified+=entries
  }
  const usage=db.exec<FinanceReport['usage']>(`WITH costs AS (${spending}) SELECT
    count(*) AS attempts, count(CASE WHEN success=0 THEN 1 END) AS failures,
    coalesce(sum(CASE WHEN success=0 THEN cost ELSE 0 END),0) AS failedMicros,
    coalesce(sum(cost),0) AS costMicros,
    coalesce(sum(CASE WHEN finished IS NULL THEN held ELSE 0 END),0) AS pendingMicros,
    coalesce(sum(CASE WHEN finished IS NOT NULL THEN held ELSE 0 END),0) AS reviewMicros,
    coalesce(sum(CASE WHEN project IS NULL THEN cost ELSE 0 END),0) AS unassignedMicros,
    count(CASE WHEN project IS NULL THEN 1 END) AS unassignedRequests
    FROM costs`,...bounds).one()
  return Response.json({period:selected,updated:now,usage,sales,marketplace:marketFinance(db,bounds),coinSales:coinFinance(db,bounds),unclassified,refundable:refundable(db,bounds),
    accounts:allocations(db,bounds,false),games:allocations(db,bounds,true)} satisfies FinanceReport)
}
