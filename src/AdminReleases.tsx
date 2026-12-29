import { lazy, Suspense, useState } from 'react'
import { ArrowUpRight, Play } from 'lucide-react'
import type { AdminAction, AdminData } from './admin-types'
import type { Game } from './catalog'
import { topicNames, type ReviewRequest } from './releaseReview'
import { api } from './projects'

const Player = lazy(() => import('./Player').then(m => ({ default: m.Player })))
type Pending = AdminAction extends infer T ? T extends AdminAction ? Omit<T, 'reason'> : never : never
const modes = [
  ['all', 'Every new game', 'A person approves each game before it joins Explore. Later versions join at once unless the check notices something.'],
  ['flagged', 'Only what the check notices', 'Other games join Explore at once.'],
] as const

export function AdminReleases({ data, ask, date }: {
  data: AdminData; ask: (change: { title: string; detail: string; body: Pending }) => void; date: (time: number) => string
}) {
  const [game, setGame] = useState<Game>()
  const [opening, setOpening] = useState('')
  const [error, setError] = useState('')
  const { approval, waiting } = data.releases!
  async function preview(q: ReviewRequest) {
    if (opening) return
    setOpening(q.id)
    setError('')
    try {
      const found = await api<{ game: Omit<Game, 'slug'> }>('/api/admin', { action: 'heldGame', id: q.id })
      setGame({ ...found.game, slug: q.id, preview: true } as Game)
    } catch (e) { setError((e as Error).message) }
    finally { setOpening('') }
  }
  if (game) return <div className="admin-preview"><Suspense fallback={<p role="status">Opening the game…</p>}>
    <Player game={game} onExit={() => setGame(undefined)}/></Suspense></div>
  return <section className="admin-section">
    <fieldset className="admin-choice"><legend>Who needs an approval</legend>
      {modes.map(([key, title, hint]) => <label key={key}><input type="radio" name="approval" checked={approval === key}
        onChange={() => ask({ title: 'Change who needs an approval?', detail: title + '. ' + hint, body: { action: 'approval', approval: key } })}/>
        <span><strong>{title}</strong><small>{hint}</small></span></label>)}
    </fieldset>
    <h2>Waiting for you</h2>
    <p>What the check notices is never live until you approve it. The creator sees the reason you write when you decline.</p>
    {error && <p role="alert">{error}</p>}
    {!waiting.length && <p role="status">Nothing is waiting.</p>}
    <div className="admin-list">{waiting.map(q => <article key={q.id}>
      <section>
        <div className="admin-inline"><h3>{q.title}</h3>
          <span className={'admin-badge' + (q.held ? ' warn' : '')}>{q.held ? 'Not live' : 'Live by link'}</span></div>
        <p>@{q.creator} · Version {q.version} · for {q.visibility === 'public' ? 'Explore' : 'sharing by link'} · {date(q.created)}</p>
        {q.findings.map(f => <p key={f.topic} className="admin-message" dir="auto"><strong>{topicNames[f.topic]}</strong>
          {f.topic !== 'size' && ' ' + Math.round(f.score * 100) + '%'}{f.picture ? ' · in a picture' : f.sample ? ' · “' + f.sample + '”' : ''}</p>)}
      </section>
      <div className="admin-commands">
        {q.path ? <a className="admin-link" href={q.path} target="_blank" rel="noreferrer">Play game <ArrowUpRight/></a> :
          <button className="outline" disabled={!!opening} onClick={() => void preview(q)}><Play/>{opening === q.id ? 'Opening…' : 'Play game'}</button>}
        {[true, false].map(approve => <button key={String(approve)} className="outline" onClick={() => ask({
          title: approve ? 'Approve this game?' : 'Decline this game?',
          detail: approve ? '“' + q.title + '” by @' + q.creator + (q.visibility === 'public' ? ' joins Explore now.' : ' goes live for anyone with the link.') :
            '“' + q.title + '” by @' + q.creator + (q.held ? ' stays private.' : ' stays out of Explore. The link keeps working. Use Block on the Games page to stop it.') + ' The creator reads the reason below.',
          body: { action: 'releaseDecision', id: q.id, version: q.version, approve },
        })}>{approve ? 'Approve' : 'Decline'}</button>)}
      </div>
    </article>)}</div>
  </section>
}
