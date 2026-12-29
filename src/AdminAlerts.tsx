import { useState } from 'react'
import type { AdminData } from './admin-types'

export function AdminAlerts({ data, save, date }: { data: AdminData; save: (email: string) => void; date: (time: number) => string }) {
  const current = data.alerts!.email ?? ''
  const [email, setEmail] = useState(current)
  const { incidents } = data.alerts!
  return <section>
    <h2>Email alerts</h2>
    <p>{current ? 'Problems with the site, AI costs, payments, copies and waiting games go to this address, each at most once a day.' :
      'Alerts are off. Add an address to hear about problems, AI costs and waiting games.'}</p>
    <form className="admin-inline admin-alerts" onSubmit={e => { e.preventDefault(); save(email.trim()) }}>
      <label className="admin-search"><input type="email" aria-label="Address for alerts" placeholder="you@example.com" value={email} maxLength={160}
        onChange={e => setEmail(e.target.value)}/></label>
      <button className="outline" disabled={!email.trim()}>{email.trim() === current ? 'Send a test' : 'Save and send a test'}</button>
      {current && <button type="button" className="admin-link" onClick={() => save('')}>Turn off</button>}
    </form>
    {!!incidents.length && <details><summary>Failed requests in the last day · {incidents.reduce((n, i) => n + i.hits, 0)}</summary>
      <ul>{incidents.map(i => <li key={i.place + i.error}>{i.hits} × {i.place} · {i.error} · {date(i.last)}</li>)}</ul></details>}
  </section>
}
