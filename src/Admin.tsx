import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight, ClipboardList, Cpu, ExternalLink, Gamepad2, House, KeyRound, LockKeyhole,
  Flag, Menu, Pause, Play, RefreshCw, Search, ShieldCheck, Star, Users, Wallet,
} from 'lucide-react'
import type { AdminAction, AdminData, AdminReview, CoinReport, Policy, ReviewDecision, UsagePeriod } from './admin-types'
import { Brand, Modal } from './ui'
import {issueTopics} from './reviewTypes'
import { dailyAttempts, platformName } from './deploymentTarget'
import { api } from './projects'
import { AdminFinance } from './AdminFinance'
import { AdminReleases } from './AdminReleases'
import { AdminAlerts } from './AdminAlerts'
import { coinMicros, coins } from './coins'
import { modelName, tierInfo, tiers } from './modelTiers'
import './admin.css'

const navigation = [
  ['Overview', House], ['AI & Usage', Cpu], ['Finance', Wallet], ['Users', Users], ['Games', Gamepad2], ['Approvals', ShieldCheck], ['Reports', Flag], ['Audit log', ClipboardList],
] as const
type Page = typeof navigation[number][0]
const guidance:Record<Page,string> = {
  Overview:'Check account activity and generation costs. Use AI & Usage to inspect individual requests.',
  'AI & Usage':'Review estimated charges and recent requests. Check the provider dashboard for the final billed amount.',
  Finance:'Review Studio sales, sponsorships and estimated AI costs in USD. Reporting periods use UTC.',
  Users:'Find a creator or player and review their access before changing an account.',
  Games:'Find a project by title or creator. Review its visibility before changing who can play it.',
  Approvals:'Play each game before it joins Explore. Approve it, or tell the creator what to change.',
  Reports:'Check flagged reviews and game issues. Review the context before taking action.',
  'Audit log':'Trace administrative changes and the reasons recorded for them.',
}
type Pending = AdminAction extends infer T ? T extends AdminAction ? Omit<T, 'reason'> : never : never
type Change = { title: string; detail: string; body: Pending }
type RequestChange = (change: Change) => void
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 })
const money = (micros: number) => usd.format(micros / 1e6)
const date = (time: number) => new Date(time).toLocaleString('en-US', {
  timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
}) + ' UTC'
const amount = (v: string) => /^\d{1,4}([.,]\d{1,6})?$/.test(v) ? Math.round(Number(v.replace(',', '.')) * 1e6) : -1
const count = (v: string) => /^\d{1,2}$/.test(v) && Number(v) <= 20 ? Number(v) : -1
const limits = (p: Policy) => ({
  daily: money(p.dailyMicros).slice(1).replaceAll(',', ''),
  monthly: money(p.monthlyMicros).slice(1).replaceAll(',', ''),
  allowance: String(p.defaultAllowance),
})
const matches = (search: string, ...fields: string[]) => fields.join(' ').toLowerCase().includes(search.toLowerCase().trim())

function Confirm({ change, busy, error, close, submit }: {
  change: Change; busy: boolean; error: string; close: () => void; submit: (body: AdminAction) => void
}) {
  const { body } = change
  const [reason, setReason] = useState('')
  const [value, setValue] = useState(body.action === 'allowance' ? String(body.allowance ?? '') : '')
  const invalid = body.action === 'allowance' ? value !== '' && count(value) < 0 :
    body.action === 'reconcile' && (amount(value) < 0 || amount(value) > 1e9)
  const blocked = invalid || busy || reason.trim().length < 4
  return <Modal title={change.title} busy={busy} close={close}>
    <p><strong>{platformName}</strong> · {change.detail}</p>
    <form className="admin-dialog" onSubmit={e => {
      e.preventDefault()
      if (blocked) return
      const action = body.action === 'allowance' ? { ...body, allowance: value === '' ? null : count(value) }
        : body.action === 'reconcile' ? { ...body, actualMicros: amount(value) } : body
      submit({ ...action, reason: reason.trim() })
    }}>
      {body.action === 'allowance' && <>
        <label>Daily allowance<input aria-label="Daily allowance" inputMode="numeric" maxLength={2}
          placeholder="Use default" value={value} onChange={e => setValue(e.target.value)} /></label>
        <p>Enter 0–20 successful generations per UTC day. Leave blank to use the default.</p>
      </>}
      {body.action === 'reconcile' && <>
        <label>Confirmed cost (USD)<input inputMode="decimal" value={value} maxLength={11}
          placeholder="0.000000" onChange={e => setValue(e.target.value)}/></label>
        <p>Only enter a charge verified with the AI provider. A zero amount releases the entire hold.</p>
      </>}
      {invalid && <p role="alert">{body.action === 'allowance' ? 'Use a whole number from 0 to 20.' :
        'Enter $0–$1,000 with up to six decimal places.'}</p>}
      <label>Reason<input aria-label="Reason" required minLength={4} maxLength={180} value={reason}
        placeholder="Why are you making this change?" onChange={e => setReason(e.target.value)} /></label>
      <p>Use 4–180 characters. This will be recorded in the audit log. Leave out passwords and keys.</p>
      {error && <p role="alert">{error}</p>}
      <div className="admin-actions">
        <button type="button" className="outline" disabled={busy} onClick={close}>Cancel</button>
        <button className="primary" disabled={blocked}>{busy ? 'Saving…' : 'Confirm'}</button>
      </div>
    </form>
  </Modal>
}

function BudgetMeter({ title, period, limit }: { title: string; period: UsagePeriod; limit?: number }) {
  if (limit === undefined) return <div className="admin-meter">
    <div className="admin-row"><strong>{title}</strong><span>{money(period.costMicros)} estimated</span></div>
    <p>{money(period.heldMicros)} held for pending or unconfirmed charges</p>
  </div>
  const used = period.costMicros + period.heldMicros
  const warning = used >= .8 * limit
  return <div className="admin-meter">
    <div className="admin-row"><strong>{title}</strong><span>{money(used)} / {money(limit)}</span></div>
    <progress aria-label={title} value={Math.min(used, limit)} max={limit} className={warning ? 'near-limit' : ''} />
    <p>{money(period.costMicros)} estimated · {money(period.heldMicros)} held</p>
    {warning && <p className="admin-alert">{used >= limit ? 'Budget reached.' : 'At least 80% of this budget is in use.'}</p>}
  </div>
}

const usual = (n: number) => n.toLocaleString('en')
function CoinSection({ report }: { report: CoinReport }) {
  const { free, paid, used, usedPaid, costMicros, models } = report
  return <section className="admin-section">
    <h2>Coins · this month</h2>
    <div className="admin-metrics">
      {Object.entries({'Coins used': usual(used), 'Of which bought': usual(usedPaid), 'AI cost of coin accounts': money(costMicros),
        'AI cost per coin': used ? money(Math.round(costMicros / used)) : '—',
        'Free coins not used yet': usual(free), 'Bought coins not used yet': usual(paid)})
        .map(([title, value]) => <div className="admin-metric" key={title}><span>{title}</span><strong>{value}</strong></div>)}
    </div>
    <p>One coin covers {money(coinMicros)} of AI and sells for about one cent. The cost per coin also includes failed attempts, repairs and checks,
      which are free for creators. Below one cent, bought coins cover their AI cost. If all coins above were used today, they would cover up to {money((free + paid) * coinMicros)} of AI.</p>
    {models.length > 0 && <div className="admin-list">{models.map(row => <article key={row.model}>
      <section><h3>{modelName(row.model)}</h3><p>{usual(row.requests)} {row.requests === 1 ? 'request' : 'requests'}</p></section>
      <span>{coins(row.coins)}</span><strong>{money(row.costMicros)}</strong>
    </article>)}</div>}
  </section>
}

function Usage({ data, ask }: { data: AdminData; ask: RequestChange }) {
  const { usage, provider, policy } = data
  const [month, setMonth] = useState(false)
  const period = month ? usage.month : usage.today
  // With coins, only those accounts count toward the saved limits.
  const spend = usage.wallets ?? usage
  return <>
    <section className="admin-section">
      <div className="admin-row"><h2>Estimated spend</h2>
        <a className="admin-link" target="_blank" rel="noreferrer" href="https://platform.openai.com/usage">OpenAI usage <ExternalLink/></a>
        {provider.claude && <a className="admin-link" target="_blank" rel="noreferrer" href="https://platform.claude.com/">Claude Console <ExternalLink/></a>}
      </div>
      <div className="admin-pair">
        <BudgetMeter title="Today" period={spend.today} limit={provider.unlimited ? undefined : policy.dailyMicros} />
        <BudgetMeter title="This month" period={spend.month} limit={provider.unlimited ? undefined : policy.monthlyMicros} />
      </div>
      {usage.wallets && <p>These limits cover accounts that use coins. Invited testers spent {money(usage.month.costMicros - usage.wallets.month.costMicros)} more this month, outside the limits.</p>}
      <p>Estimates cover requests tracked here since metering began. Check {provider.claude ? 'OpenAI and Claude' : 'OpenAI'} for actual charges{!provider.unlimited && ' and credit balance'}.
        {!provider.unlimited && !usage.coins && provider.available && provider.enabled && ' ' + provider.remaining + ' of ' + dailyAttempts + ' attempts remain today, including earlier activity.'}</p>
    </section>
    {usage.coins && <CoinSection report={usage.coins}/>}
    <section className="admin-section">
      <div className="admin-row"><h2>AI request activity</h2>
        <div className="admin-inline">
          <button className="outline" aria-pressed={!month} onClick={() => setMonth(false)}>Today</button>
          <button className="outline" aria-pressed={month} onClick={() => setMonth(true)}>This month</button>
        </div>
      </div>
      <div className="admin-metrics">
        {Object.entries({Attempts: period.attempts, Successful: period.successes, Failed: period.failures,
          'Input tokens': period.inputTokens, 'Cached input': period.cachedTokens, 'Output tokens': period.outputTokens})
          .map(([title, value]) => <div className="admin-metric" key={title}><span>{title}</span><strong>{value.toLocaleString()}</strong></div>)}
      </div>
      <p>Totals include discussions and game builds.{!provider.unlimited && (usage.coins ? ' Failed requests use no coins. ' : ' Only successful builds and edits use a creator’s credits.')}
        Periods reset at midnight UTC. Cached input is included in the input total.</p>
    </section>
    {usage.review.length > 0 && <section className="admin-section">
      <h2>Charges to review</h2>
      <p>These requests have no confirmed cost. {provider.unlimited ? 'Reconcile each hold against the provider’s usage page.' :
        'Their holds count toward spending limits until you reconcile them.'}</p>
      <div className="admin-list">{usage.review.map(job => <article key={job.id}>
        <section><h3>@{job.username}</h3><p>{date(job.time)} · {job.id}</p></section>
        <strong>{money(job.heldMicros)} held</strong>
        <button className="outline" onClick={() => ask({ title: 'Reconcile charge',
          detail: 'Replace the ' + money(job.heldMicros) + ' hold for @' + job.username + ' on ' + date(job.time) + ' with the confirmed cost.',
          body: {action:'reconcile', id:job.id, actualMicros:0} })}>Reconcile</button>
      </article>)}</div>
    </section>}
    <section className="admin-section">
      <h2>Recent requests</h2>
      {!usage.recent.length ? <p>No requests recorded yet.</p> :
        <div className="admin-list">{usage.recent.map(job => <article key={job.id}>
          <section><h3>@{job.username}</h3><p>{job.operation} · {date(job.time)}</p></section>
          <span className="admin-badge">{job.status}</span>
          <strong>{job.heldMicros ? money(job.heldMicros) + ' held' : money(job.costMicros)}</strong>
        </article>)}</div>}
    </section>
  </>
}

function Reports({data,ask}: {data:AdminData; ask:RequestChange}) {
  const grouped = {
    Reported: data.reviews.filter(item => item.reports > 0),
    Hidden: data.reviews.filter(item => item.hidden),
    Recent: data.reviews.filter(item => !item.hidden && !item.reports),
    'Game issues': data.issues,
    'Sales holds': data.tradeHolds??[],
  }
  type Queue = keyof typeof grouped
  const [view,setView] = useState<Queue>(!grouped.Reported.length && !data.commentFlags?.length && !data.contestFlags?.length && data.issues.length ? 'Game issues' : 'Reported')
  const [filter,setFilter] = useState('')
  const info = {
    Reported:'Reports leave the score unchanged until a moderator hides the review.',
    Hidden:'Hidden reviews and their stars are excluded from the public list and score.',
    Recent:'The latest 100 ratings without open reports, including ratings without comments.',
    'Game issues':'Private reports are grouped by urgency. Review the current release before acting. Closing a report leaves any sales hold or game block in place.',
    'Sales holds':'New transactions are paused for the affected games. Because test earnings share one wallet, settlement for the creator waits until all holds are cleared.',
  }
  const reviews = view === 'Game issues'||view==='Sales holds' ? [] : grouped[view].filter(r => matches(filter,r.title,r.author,r.text,...r.reasons))
  const issues = view === 'Game issues' ? data.issues.filter(i => matches(filter,i.title,i.reporter ?? 'Guest',i.text,issueTopics[i.topic]??'Gameplay')) : []
  const holds=view==='Sales holds'?grouped[view].filter(h=>matches(filter,h.title,h.owner)):[]
  function moderate(review: AdminReview, decision: ReviewDecision) {
    const who = '@' + review.author + ' on ' + review.title
    const actions = {
      hide: ['Hide review?', 'Remove the review by ' + who + ' from the public list and rating. Close any reports on it.'],
      restore: ['Restore review?', 'Include the rating and comment by ' + who + ' whenever the game is public.'],
      dismiss: ['Dismiss reports?', 'Close all open reports about ' + who + '. The review and rating will stay unchanged.'],
    }
    const [title,detail] = actions[decision]
    ask({ title,detail,body:{action:'moderateReview',id:review.id,revision:review.revision,decision} })
  }
  return <section className="admin-section admin-reports">
    <div className="admin-inline" role="group" aria-label="Report filters">
      {(Object.keys(grouped) as Queue[]).map(key => <button key={key} aria-pressed={key===view}
        className="outline" onClick={() => { setView(key); setFilter('') }}>
        {key}<span aria-hidden="true">{grouped[key].length+(key==='Reported'?(data.commentFlags?.length??0)+(data.contestFlags?.length??0):0)}</span>
      </button>)}
    </div>
    <div className="admin-row">
      <h2>{view === 'Game issues'||view==='Sales holds' ? view : view + ' reviews'}</h2>
      <label className="admin-search"><Search/><input type="search" aria-label="Search reports"
        value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Search game, player or text"/></label>
    </div>
    <p>{info[view]}</p>
    {!reviews.length && !issues.length && !holds.length && !(view==='Reported'&&(data.commentFlags?.some(c=>matches(filter,c.author,c.body))||data.contestFlags?.some(c=>matches(filter,c.owner,c.name,c.reason)))) && <p role="status">{filter ? 'No matches. Try another search.' :
      view === 'Sales holds' ? 'No active sales holds.' :
      view === 'Reported' ? 'No reviews need attention.' : view === 'Game issues' ? 'No open game issues.' :
      view === 'Hidden' ? 'No hidden reviews.' : 'No recent ratings.'}</p>}
    <div className="admin-list">
      {view==='Reported'&&data.contestFlags?.filter(c=>matches(filter,c.owner,c.name,c.reason)).map(c=><article key={c.id}>
        <section><h3>Contest “{c.name}” by @{c.owner}</h3>
          <p>{c.reports} {c.reports===1?'report':'reports'} · {date(c.created)} · <a href={'/c/'+c.slug} target="_blank" rel="noopener">Open contest</a></p>
          <p className="admin-message" dir="auto">{c.reason}</p></section>
        <div className="admin-commands">{[true,false].map(hide=><button key={String(hide)} className="outline"
          onClick={()=>ask({title:hide?'Close contest?':'Dismiss reports?',detail:hide?'The contest page stops working for everyone. The organiser keeps the results.':'Close the reports on “'+c.name+'”. The contest keeps running.',
            body:{action:'contestDecision',id:c.id,hide}})}>{hide?'Close contest':'Dismiss reports'}</button>)}</div>
      </article>)}
      {view==='Reported'&&data.commentFlags?.filter(c=>matches(filter,c.author,c.body)).map(c=><article key={c.id}>
        <section><h3>Comment by @{c.author}</h3>
          <p>{c.reports} reports · Release {c.release} · {date(c.created)}</p>
          <p className="admin-message" dir="auto">{c.body}</p></section>
        <div className="admin-commands">{[true,false].map(hide=><button key={String(hide)} className="outline"
          onClick={()=>ask({title:hide?'Hide comment?':'Dismiss reports?',detail:'Close the reports on this comment by @'+c.author+'. Ratings stay unchanged.',
            body:{action:'commentDecision',id:c.id,hide}})}>{hide?'Hide comment':'Dismiss reports'}</button>)}</div>
      </article>)}
      {reviews.map(review => <article key={review.id}>
        <section>
          <div className="admin-inline"><h3>{review.title}</h3>
            <span className="admin-stars"><Star aria-hidden="true" fill="currentColor"/>{review.stars}/5</span>
          </div>
          <p>@{review.author} · Release {review.release} · {date(review.updated)}</p>
          {review.text ? <p className="admin-message" dir="auto">{review.text}</p> : <p>Rating only</p>}
          {review.reports>0 && <div className="admin-inline">
            <span className="admin-badge warn">{review.reports} {review.reports===1?'report':'reports'}</span>
            {review.reasons.map(reason => <span className="admin-badge" key={reason}>{reason[0].toUpperCase()+reason.slice(1)}</span>)}
          </div>}
        </section>
        <div className="admin-commands">
          {review.reports>0 && <button className="outline" onClick={()=>moderate(review,'dismiss')}>Dismiss</button>}
          {review.hidden ? <button className="outline" onClick={()=>moderate(review,'restore')}>Restore review</button> :
            <button className="outline" onClick={()=>moderate(review,'hide')}>Hide review</button>}
        </div>
      </article>)}
      {issues.map(issue => <article key={issue.id}>
        <section>
          <div className="admin-inline">
            <span className={'admin-badge'+(issue.topic==='safety'||issue.topic==='fraud'?' warn':'')}>{issueTopics[issue.topic]??'Gameplay'}</span>
            {issue.paused&&<span className="admin-badge warn">Sales paused</span>}
          </div>
          <h3>{issue.title}</h3>
          <p>{issue.reporter ? '@'+issue.reporter : 'Guest'} · {date(issue.created)}{issue.release?' · Release '+issue.release:''}</p>
          {!issue.current&&!issue.gameId.startsWith('builtin-')&&<p>The reported release is no longer current or its release number is unknown. Check Games for the latest status.</p>}
          <p className="admin-message" dir="auto">{issue.text}</p>
        </section>
        <div className="admin-commands">
          {(issue.current||issue.gameId.startsWith('builtin-'))&&<a className="admin-link" href={'/play/'+issue.slug} target="_blank" rel="noreferrer">View game <ArrowUpRight/></a>}
          {issue.current&&!issue.paused&&<button className="outline" onClick={()=>ask({title:'Pause game sales?',
            detail:'Leave '+issue.title+' playable. Stop new sales, rewards and sponsor bookings for this project and hold the creator’s test settlement. Remove this hold from Sales holds.',
            body:{action:'issueDecision',id:issue.id,decision:'pauseSales'}})}>Pause sales</button>}
          {issue.current&&<button className="outline" onClick={()=>ask({title:'Block reported game?',
            detail:'Disable player access to '+issue.title+' and prevent republication until restored in Games. Any sales hold remains separate.',
            body:{action:'issueDecision',id:issue.id,decision:'block'}})}>Block game</button>}
          <button className="outline" onClick={()=>ask({title:'Resolve game issue?',
            detail:'Close this private report for '+issue.title+'. Ratings will stay unchanged.',
            body:{action:'resolveIssue',id:issue.id}})}>Resolve issue</button>
        </div>
      </article>)}
      {holds.map(hold=><article key={hold.id}>
        <section>
          <h3>{hold.title}</h3>
          <p>@{hold.owner} · Release {hold.release} · {date(hold.held)}</p>
          {hold.removed&&<p>Project removed. Settlement remains on hold.</p>}
          <p>Hold {hold.id.slice(0,8)} · Search Audit log for the recorded reason.</p>
        </section>
        <div className="admin-commands">
          <button className="outline" onClick={()=>ask({title:'Release sales hold?',
            detail:'Remove this hold for '+hold.title+'. Other holds, open refund cases and game blocks remain in force.',
            body:{action:'resumeSales',id:hold.id}})}>Release hold</button>
        </div>
      </article>)}
    </div>
  </section>
}

function Invitations({ data, ask }: { data: AdminData; ask: RequestChange }) {
  const [note, setNote] = useState('')
  const list = data.invites ?? []
  return <article className="admin-invites">
    <section><h3>Invitations</h3>
      <p>One code lets one person create games while Studio is by invitation. It works for 60 days.</p>
      {data.inviteCode && <p role="status">New code: <strong className="admin-code">{data.inviteCode}</strong> Copy it now. It is not shown again.</p>}
      <label>Who is it for? <input value={note} maxLength={60} placeholder="Name or company, optional" onChange={e => setNote(e.target.value)}/></label>
      {!!list.length && <details><summary>{list.length} {list.length === 1 ? 'invitation' : 'invitations'}, {list.filter(i => i.used).length} used</summary>
        <ul>{list.map(i => <li key={i.id}>{i.note || 'No name'} · {i.used ? 'used' + (i.username ? ' by @' + i.username : '') : 'open until ' + date(i.expires)}
          {!i.used && <> <button className="auth-link" onClick={() => ask({ title: 'Cancel invitation?', detail: 'The code for “' + (i.note || 'No name') + '” stops working.', body: { action: 'cancelInvite', id: i.id } })}>Cancel</button></>}</li>)}</ul>
      </details>}
    </section>
    <div className="admin-commands"><button className="outline" onClick={() => ask({ title: 'Create invitation?',
      detail: 'A new code for ' + (note.trim() || 'one creator') + '.', body: { action: 'invite', note: note.trim() } })}>Create code</button></div>
  </article>
}

function Inventory({ page, data, ask }: { page: 'Users' | 'Games' | 'Audit log'; data: AdminData; ask: RequestChange }) {
  const [filter, setFilter] = useState('')
  const label = 'Search ' + page.toLowerCase()
  const users = data.users.filter(user => matches(filter, user.username, user.creator?'creator':'player',user.owner ? 'owner' : user.suspended ? 'suspended' : 'active'))
  const games = data.games.filter(game => matches(filter, game.title, game.creator, game.visibility, game.blocked ? 'blocked' : ''))
  const audit = data.audit.filter(entry => matches(filter, entry.target, entry.actor, entry.reason, entry.action))
  const total = page === 'Users' ? users.length : page === 'Games' ? games.length : audit.length
  return <section className="admin-section">
    {page === 'Users' && !filter && <div className="admin-list"><Invitations data={data} ask={ask}/></div>}
    <div className="admin-row">
      <label className="admin-search"><Search/><input type="search" aria-label={label} placeholder={label}
        value={filter} onChange={e => setFilter(e.target.value)} /></label>
      <p>{total} {total === 1 ? 'result' : 'results'}</p>
    </div>
    <p>{page === 'Users' ? (data.provider.unlimited ? 'Daily totals include successful builds and edits.' :
      data.usage.coins ? 'Coin accounts pay with their balance. An allowance of 0 turns AI off for an account.' :
      'Only successful builds and edits use credits. The default is ' + data.policy.defaultAllowance + ' per UTC day. Discussions have a separate limit.') :
      page === 'Games' ? 'Review public and unlisted releases. Private drafts stay with their creators.' :
      'The last 100 administrator changes, newest first.'}</p>
    {!total && <p role="status">{filter ? 'No matches. Try another search.' : 'Nothing to show yet.'}</p>}
    <div className="admin-list">
      {page === 'Users' && users.map(user => <article key={user.username}>
        <section><div className="admin-inline"><h3>@{user.username}</h3>
          <span className={'admin-badge' + (user.suspended ? ' warn' : '')}>{user.owner ? 'Owner' : user.suspended ? 'Suspended' : 'Active'}</span></div>
          {user.creator ? <p>Creator · {user.games} {user.games === 1 ? 'game' : 'games'} · {user.used}
            {data.provider.unlimited ? ' successful today' :
              <> of {user.allowance ?? data.policy.defaultAllowance} used today{user.allowance === null && ' (default)'}</>}</p> :
            <p>Player</p>}
        </section>
        <div className="admin-commands">
          {user.creator && !data.provider.unlimited && <button className="outline" onClick={() => ask({ title: 'Set allowance',
            detail: 'Update the daily generation limit for @' + user.username + '.',
            body: { action: 'allowance', username: user.username, allowance: user.allowance } })}>Set allowance</button>}
          {!user.owner && <button className="outline" onClick={() => ask({ title: user.suspended ? 'Reactivate account?' : 'Suspend account?',
            detail: user.suspended ? 'Restore account access for @' + user.username + '.' :
              'Sign @' + user.username + ' out and prevent login. Published games will remain playable.',
            body: { action: 'suspend', username: user.username, suspended: !user.suspended } })}>
            {user.suspended ? 'Reactivate' : 'Suspend'}</button>}
        </div>
      </article>)}
      {page === 'Games' && games.map(game => <article key={game.id}>
        <section><div className="admin-inline"><h3>{game.title}</h3>
          <span className={'admin-badge' + (game.blocked ? ' warn' : '')}>{game.blocked ? 'Blocked' : game.visibility === 'public' ? 'Public' : 'Unlisted'}</span></div>
          <p>@{game.creator} · Version {game.version} · {game.plays} {game.plays === 1 ? 'play' : 'plays'}</p>
        </section>
        <div className="admin-commands">
          {!game.blocked && <a className="admin-link" href={game.path} target="_blank" rel="noreferrer">View game <ArrowUpRight/></a>}
          <button className="outline" onClick={() => ask({ title: game.blocked ? 'Restore game?' : 'Block game?',
            detail: game.blocked && !game.path ? 'Remove the block. The creator will have to publish again.' :
              (game.blocked ? 'Restore ' + game.visibility + ' access to ' : 'Disable player access and prevent republication of ') +
              game.title + ' by @' + game.creator + '.',
            body: {action:'block', id:game.id, blocked:!game.blocked} })}>{game.blocked ? 'Restore' : 'Block'}</button>
        </div>
      </article>)}
      {page === 'Audit log' && audit.map((entry,i) => <article key={entry.time + '-' + i}>
        <section><h3>{entry.action} · {entry.target}</h3><p>@{entry.actor} · {date(entry.time)}</p><p>{entry.reason}</p>
          {(entry.before || entry.after) && <details><summary>View changes</summary>
            <p>Before · {entry.before || '—'}</p><p>After · {entry.after || '—'}</p>
          </details>}
        </section>
      </article>)}
    </div>
  </section>
}

export function Admin({ initial, lock }: { initial: AdminData; lock: () => void }) {
  const [data,setData] = useState(initial)
  const [page,setPage] = useState<Page>('Overview')
  const [drawer,setDrawer] = useState(false)
  const [draft,setDraft] = useState(() => limits(initial.policy))
  const [change,setChange] = useState<Change>()
  const [busy,setBusy] = useState(false)
  const pending = useRef(false)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const { policy, provider, usage } = data
  const original = limits(policy)
  const dirty = !provider.unlimited && (draft.daily !== original.daily || draft.monthly !== original.monthly || draft.allowance !== original.allowance)
  const daily = amount(draft.daily)
  const monthly = amount(draft.monthly)
  const allowance = count(draft.allowance)
  const problem = daily < 5000 || daily > 100e6 ? 'Enter a daily budget between $0.005 and $100.' :
    monthly < 5000 || monthly > 1000e6 ? 'Enter a monthly budget between $0.005 and $1,000.' :
    monthly < daily ? 'The monthly budget must cover at least one day.' :
    allowance < 0 ? 'Enter a whole number from 0 to 20 for generations per user.' : ''
  const {today:day,month:monthTotal} = usage.wallets ?? usage
  const availableMicros = Math.min(policy.dailyMicros - day.costMicros - day.heldMicros,
    policy.monthlyMicros - monthTotal.costMicros - monthTotal.heldMicros)
  const generation = policy.paused ? 'Paused' : !provider.available ? 'Unknown' : !provider.enabled ? 'Disabled' :
    provider.unlimited ? 'Enabled' :
    provider.remaining === 0 || availableMicros < 5000 ? 'At limit' : usage.coins && availableMicros < 310_000 ? 'Budget too low for a build' : availableMicros < 10000 ? 'Runner only' :
      availableMicros < 50000 ? 'Runner + discussion' : 'Enabled'

  useEffect(() => {
    if (!dirty) return
    function guard(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = true }
    window.addEventListener('beforeunload',guard)
    return () => window.removeEventListener('beforeunload',guard)
  },[dirty])

  function ask(next: Change) {
    if (pending.current) return
    setError('')
    setNotice('')
    setChange(next)
  }
  const close = () => { setChange(undefined); setError('') }
  async function update(action?: AdminAction) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const next = await api<AdminData>('/api/admin', action)
      setData(next)
      if (next.provider.unlimited || action?.action === 'budget' || !dirty) setDraft(limits(next.policy))
      setChange(undefined)
      setNotice(action ? 'Changes saved.' : 'Dashboard updated.')
    } catch (e) {
      const msg = (e as Error).message
      if (msg === 'Verify your administrator identity.') lock()
      else setError(msg)
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  const reports = data.reviews.filter(r=>r.reports>0).length + data.issues.length + (data.commentFlags?.length??0) + (data.contestFlags?.length??0)
  const nav = <nav className="admin-nav" aria-label="Super Admin">
    {navigation.filter(([title]) => title !== 'Approvals' || data.releases?.active).map(([title, Icon]) => <button key={title} aria-current={page === title ? 'page' : undefined}
      onClick={() => {
        setPage(title)
        setDrawer(false)
        setError('')
        setNotice('')
        window.scrollTo(0,0)
      }}><Icon/>{title}{title==='Reports' && reports>0 &&
        <span className="admin-queue" aria-hidden="true">{reports>99?'99+':reports}</span>}{title==='Approvals' && !!data.releases?.waiting.length &&
        <span className="admin-queue" aria-hidden="true">{data.releases.waiting.length}</span>}</button>)}
  </nav>
  const toggle = policy.paused ? 'Resume generation' : 'Pause generation'
  const pause = <button aria-label={toggle} className="outline admin-toggle" disabled={busy} onClick={() => ask({
    title: toggle + '?',
    detail: policy.paused ? (provider.unlimited ? 'Resume AI requests without staging limits. AI charges still apply.' :
      'Allow new AI requests under the saved limits. Requests may incur charges.') :
      'Stop new AI requests. Requests already submitted may still cost money. Published games stay playable.',
    body: { action: 'pause', paused: !policy.paused },
  })}>{policy.paused ? <Play/> : <Pause/>}<span>{toggle}</span><b>{policy.paused ? 'Resume AI' : 'Pause AI'}</b></button>
  const owner = <div className="admin-id">
    <span className="admin-avatar" aria-hidden="true">{data.username.slice(0,2)}</span>
    <div><strong>Owner</strong><small>@{data.username}</small></div>
    <button aria-label="Lock admin" title="Lock admin" className="icon" onClick={lock} disabled={busy}><LockKeyhole/></button>
  </div>
  const actions = <div className="admin-actions">
    <button className="outline" disabled={!dirty || busy} onClick={() => {
      setDraft(original); setNotice(''); setError('')
    }}>Discard</button>
    <button className="primary" disabled={!dirty || busy || !!problem} onClick={() => ask({
      title:'Save spending limits?',
      detail: money(daily) + ' per day · ' + money(monthly) + ' per month · ' + allowance +
        ' successful generations per user each day. Individual overrides stay in effect.',
      body: {action:'budget',dailyMicros:daily,monthlyMicros:monthly,defaultAllowance:allowance},
    })}>Save changes</button>
  </div>
  const refresh = <button className="icon" aria-label="Refresh dashboard" title="Refresh dashboard" disabled={busy}
    onClick={() => void update()}><RefreshCw /></button>
  const state = <span className={'admin-badge ' + (generation === 'Enabled' ? 'ok' : 'warn')}>{generation}</span>
  return <div className="admin">
    <aside className="admin-rail">
      <header><Brand/><div className="admin-caption">Super Admin</div></header>
      {nav}
      <footer>{pause}{owner}</footer>
    </aside>
    <header className="admin-bar">
      <button className="icon" aria-label="Menu" aria-expanded={drawer} onClick={() => setDrawer(true)}><Menu/></button>
      <Brand/><div className="admin-caption">Super Admin</div>{pause}
    </header>
    <main className="admin-main">
      <div className="admin-heading">
        <div className="admin-inline"><h1>{page}</h1><span className="admin-badge">{platformName}</span></div>
        {page === 'AI & Usage' ? !provider.unlimited && actions : refresh}
      </div>
      <p className="admin-context">{guidance[page]}</p>
      {provider.unlimited && <p className="admin-notice"><strong>Test mode</strong> · Staging limits are off.
        AI charges still apply. We track usage and estimated costs.</p>}
      {provider.publicAccess && <p className="admin-notice"><strong>Open to everyone</strong> · These limits apply to accounts created after the
        staging password was removed. Earlier creators have no limit, and their usage counts toward the same budget.</p>}
      {!change && error && <p className="admin-notice" role="alert">{error}</p>}
      {notice && <p className="admin-notice" role="status">{notice}</p>}
      {page === 'Overview' && <section className="admin-section">
        {data.signals&&<section>
          <h2>Operations · last 24 hours</h2>
          <p>{data.signals.requests} AI requests · {data.signals.failures} failed · ${(data.signals.cost/1e6).toFixed(4)} estimated spend · {data.signals.published} releases</p>
          <p>{data.health?'Last check '+new Date(data.health.at).toLocaleString()+' · '+data.health.latencyMs+' ms · site '+(data.health.assets?'OK':'failed')+' · AI service '+(data.health.service?'OK':'failed')+' · recovery marker '+(data.health.checkpoint?'saved':'missing'):'No scheduled health record yet.'}</p>
          <p>{data.backup?'Last copy of the data '+date(data.backup.at)+' · '+data.backup.rows.toLocaleString('en')+' rows · '+(data.backup.bytes/1048576).toFixed(1)+' MB · '+data.backup.images.toLocaleString('en')+' images'+
            (data.backup.drill?' · restore rehearsal '+date(data.backup.drill.at)+' '+(data.backup.drill.ok?'passed':'failed'):' · restore not rehearsed yet'):'No copy of the data yet.'}</p>
          {(!data.backup||data.updated-data.backup.at>31*3600000||data.backup.failed||!data.backup.drill?.ok||data.backup.waiting>0)&&
            <p className="admin-alert">Check the daily copy{data.backup?.failed?': '+data.backup.failed.problem:data.backup?.drill?.problem?': '+data.backup.drill.problem:''}.</p>}
          {(!data.health||data.updated-data.health.at>7*3600000||!data.health.assets||!data.health.service||!data.health.checkpoint)&&
            <p className="admin-alert">Check the scheduled Worker and recovery markers before rollout.</p>}
          {(data.signals.stale>0||data.signals.requests>=5&&data.signals.failures/data.signals.requests>=.2)&&
            <p className="admin-alert">Review provider failures and {data.signals.stale} long-running reservations in AI &amp; Usage.</p>}
          {data.signals.safety>0&&<button className="admin-link" onClick={()=>setPage('Reports')}>Review {data.signals.safety} open safety or fraud reports</button>}
          {data.signals.patterns>0&&<p className="admin-alert">{data.signals.patterns} groups of five or more matching replays in the past hour. Check unusual activity before issuing prizes. Identical runs can be legitimate.</p>}
        </section>}
        {data.alerts&&<AdminAlerts key={data.alerts.email??''} data={data} date={date} save={email=>ask({title:email?'Send alerts to this address?':'Turn alerts off?',
          detail:email?email+' gets a test email now.':'Nobody will be told when something breaks.',body:{action:'alertAddress',email}})}/>}
        <div className="admin-row"><div className="admin-inline"><h2>Game generation</h2>{state}</div>
          <button className="admin-link" onClick={() => setPage('AI & Usage')}>{provider.unlimited ? 'View usage' : 'Manage limits'} <ArrowUpRight/></button>
        </div>
        <div className="admin-metrics admin-totals">
          {Object.entries({
            'Active accounts':data.users.filter(u => !u.suspended).length,
            'Published games':data.games.filter(g => !g.blocked).length,
            'In progress':usage.pending, 'Failed today':usage.today.failures,
            'Charges to review':usage.review.length,
          }).map(([label,n]) => <div className="admin-metric" key={label}><span>{label}</span><strong>{n}</strong></div>)}
        </div>
      </section>}
      {page === 'AI & Usage' && <>
        <section className="admin-section">
          <div className="admin-row">
            <div className="admin-inline"><h2>AI services</h2>
              <span className="admin-badge">{!provider.available ? 'Unavailable' : provider.enabled ? 'Key configured' : 'Disabled'}</span>
            </div>
            {refresh}
          </div>
          <div className="admin-pair">
            <div className="admin-inline">
              <strong>API key</strong>
              <a target="_blank" rel="noreferrer" href="https://dash.cloudflare.com/"><KeyRound/>Managed in Cloudflare <ExternalLink/></a>
            </div>
            <div className="admin-inline"><strong>Model</strong><span className="admin-readout">gpt-5.4-mini</span></div>
          </div>
          <p>{provider.claude ? 'Studio picks a Claude model for each game build by its size. ' +
            tiers.map(t => tierInfo[t].label + ' · ' + tierInfo[t].model).join(', ') + '. Chat, plans, art and visual checks use OpenAI.' :
            'No Claude key is installed, so OpenAI builds every game.'}</p>
        </section>
        {!provider.unlimited && <section className="admin-section">
          <h2>Spending limits</h2>
          <div className="admin-pair admin-settings">
            {(['daily','monthly'] as const).map(key => <label className="admin-field" key={key}>
              {key === 'daily' ? 'Daily budget' : 'Monthly budget'}
              <span className="admin-currency"><span aria-hidden="true">$</span>
                <input inputMode="decimal" maxLength={11} value={draft[key]} disabled={busy}
                  aria-label={key === 'daily' ? 'Daily budget' : 'Monthly budget'}
                  onChange={e => { setNotice(''); setDraft({...draft,[key]:e.target.value}) }}/>
              </span>
            </label>)}
            <div className="admin-inline"><span>Budget warning</span><span className="admin-badge">80%</span></div>
            <label className="admin-field">Generations per user per day
              <input inputMode="numeric" maxLength={2} value={draft.allowance} disabled={busy}
                onChange={e => { setNotice(''); setDraft({...draft,allowance:e.target.value}) }}/>
            </label>
          </div>
          {problem && <p role="alert">{problem}</p>}
          {usage.coins ? <p>A small, medium or large game holds up to $0.31, $0.70 or $1.40 for one build step, then returns what was not used.
            All coin accounts share these budgets. When less than that is left, new builds wait until the next period.</p> : <>
          <p>Creative reserves $0.05 for Discuss or Plan and $0.31 for Build, including up to two repairs. Each successful build or edit uses one credit.</p>
          <p>Other modes reserve $0.005 for Runner, $0.01 for a discussion or a Runner edit in chat, or $0.05 for a Custom 2D or 3D build or edit.</p>
          <p>All requests share the budget and the daily limit of {dailyAttempts} attempts per UTC day.
            Each creator can make up to 10 discussion requests a day. Only successful builds and edits use generation credits.</p></>}
        </section>}
        <section className="admin-section">
          <div className="admin-inline"><h2>Game generation</h2>{state}</div>
          <p>Pausing stops new discussions, builds and edits immediately. Published games stay playable.</p>
        </section>
      </>}
      {page === 'Overview' || page === 'AI & Usage' ? <Usage data={data} ask={ask}/> :
        page === 'Finance' ? <AdminFinance lock={lock} revision={data.updated}/> :
        page === 'Reports' ? <Reports data={data} ask={ask}/> :
        page === 'Approvals' ? <AdminReleases data={data} ask={ask} date={date}/> :
        <Inventory key={page} page={page} data={data} ask={ask}/>}
      {page !== 'Finance' && <p className="admin-help">Last updated {date(data.updated)}</p>}
      {page === 'AI & Usage' && !provider.unlimited && <div className="admin-bottom">{actions}</div>}
    </main>
    {drawer && <Modal title="Super Admin" close={() => setDrawer(false)}>{nav}{owner}</Modal>}
    {change && <Confirm change={change} close={close} error={error} busy={busy} submit={update}/>}
  </div>
}
