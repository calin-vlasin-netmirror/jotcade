import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronRight, History, LoaderCircle, Sparkles, X } from 'lucide-react'
import { isRunnerConfig } from './game/engine'
import { worldGame, type GameConfig } from './catalog'
import { checkWorld, isWorldSpec } from './game2d/rules'
import { GameArt } from './GameArt'
import { carryKit } from './artKits'
import { projectFormat } from './creative/source'
import { RuleChanges, gameChanges } from './game2d/WorldSettings'
import { checkCourse } from './game/validator'
import { api, type Draft, type Project, type Revision } from './projects'
import { Modal, playIcon } from './ui'
import { dailyAttempts } from './deploymentTarget'
import { ceilings, coins } from './coins'
import './studio-ai.css'

type Allowance = { enabled: boolean; remaining: number; personalRemaining: number; unlimited?: boolean; coins?: number }
type Receipt = Omit<Allowance, 'enabled'> & { costMicros?: number; tokens?: number; used?: number }
type Candidate = Pick<Revision, 'config' | 'art' | 'version' | 'kit' | 'artwork'>
type Turn = { prompt: string; version: number; applied: boolean; changes: string }
export type EditSession = { prompt: string; proposal?: Candidate; receipt?: Receipt; history: Turn[] }

const scenes = ['Sunset', 'Coast', 'Blossom', 'Moonlit', 'Ember']
const fields = [
  ['speed', 'Speed'], ['jumpCount', 'Jumps'], ['obstacles', 'Gaps'],
  ['durationSeconds', 'Seconds'], ['pointsPerItem', 'Points per coin'],
] as const
const display = (value: string | number) => typeof value === 'string'
  ? value.charAt(0).toUpperCase() + value.slice(1) : String(value)
const scenery = (art?: number) => scenes[(art ?? -1) + 1]
const quota = (value: unknown, max = dailyAttempts): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max
const amount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

export function differences(before: Candidate, after: Candidate) {
  const a=before.config,b=after.config
  if(worldGame(a)||worldGame(b))return gameChanges(a,b).map(([label,from,to])=>({label,from,to}))
  const rows: { label: string; from: string; to: string }[] = fields.flatMap(([key, label]) => a[key] === b[key] ? [] :
    [{ label, from: display(a[key]), to: display(b[key]) }])
  if (before.art !== after.art) rows.push({ label: 'Scenery', from: scenery(before.art), to: scenery(after.art) })
  return rows
}

function examples(config: GameConfig, art?: number) {
  if(worldGame(config) && config.scene3d?.maze)return [config.scene3d.maze.behavior?'Make guards stationary':'Add guards that patrol and chase me','Use 3 keycards','Make the maze larger']
  if(worldGame(config) && config.scene3d)return ['Make the hero a robot','Switch to first person','Use a crystal path at sunset']
  if(worldGame(config))return ['Add a bonus pickup','Make the goal harder',config.theme==='space'?'Use a neon setting':'Move it to space']
  return [
    config.jumpCount === 1 ? 'Add a double jump' : 'Use one jump',
    config.speed === 'fast' ? 'Slow it down' : 'Speed it up',
    art === 2 ? 'Run at sunset' : 'Run at night',
  ]
}

function ReceiptLine({ receipt }: { receipt: Receipt }) {
  return <span className="ai-receipt">
    {receipt.unlimited ? 'Test mode' : receipt.used !== undefined ? coins(receipt.used) + ' used' : '1 credit used'}
    {receipt.tokens !== undefined && ' · ' + receipt.tokens.toLocaleString('en') + ' tokens'}
    {receipt.costMicros !== undefined && receipt.used === undefined && ' · Est. $' + (receipt.costMicros / 1e6).toFixed(6)}
  </span>
}

function Balance({ allowance }: { allowance: Pick<Allowance, 'personalRemaining' | 'remaining' | 'coins'> }) {
  const { personalRemaining, remaining } = allowance
  if (allowance.coins !== undefined) return <>{coins(allowance.coins)}</>
  return <>{personalRemaining} {personalRemaining === 1 ? 'credit' : 'credits'} left ·{' '}
    {remaining} shared {remaining === 1 ? 'attempt' : 'attempts'} left</>
}

export function AIButton({ session, open, disabled }: {
  session: EditSession; open: () => void; disabled: boolean
}) {
  const { proposal, history, receipt } = session
  const last = history[0]
  return <div className="ai-launch">
    <button type="button" aria-label="Edit with AI" disabled={disabled} aria-haspopup="dialog" onClick={open}>
      <Sparkles aria-hidden="true" />Edit with AI<ChevronRight aria-hidden="true" />
    </button>
    {receipt && <div role="status">
      <strong>{proposal ? 'Review pending changes' : last?.applied ? 'Applied to draft v' + last.version : 'Changes discarded'}</strong>
      <ReceiptLine receipt={receipt} />
      {!receipt.unlimited && <span><Balance allowance={receipt} /> at last edit</span>}
    </div>}
  </div>
}

export function StudioAI({ game, session, update, busy, saveError, resetError, close, preview, save }: {
  game: Project; session: EditSession; update: (next: EditSession) => void; busy: boolean
  saveError: string; resetError: () => void; close: () => void; preview: (draft: Draft) => void
  save: (revision: Revision) => Promise<Project | false>
}) {
  const { prompt, proposal, receipt, history } = session
  const [allowance, setAllowance] = useState<Allowance>()
  const [checking, setChecking] = useState(true)
  const [refresh, setRefresh] = useState(0)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const result = useRef<HTMLDivElement>(null)
  const working = generating || busy
  const world=worldGame(game.config)
  const unlimited = allowance?.unlimited === true
  const wallet = unlimited ? undefined : allowance?.coins
  const price = world ? ceilings.worldEdit : ceilings.edit
  const canSend = !working && !checking && !!allowance?.enabled && !(wallet !== undefined && wallet < price) &&
    (unlimited || (allowance.personalRemaining > 0 && allowance.remaining > 0)) &&
    !!prompt.trim() && prompt.length <= 500 && !proposal
  const stale = proposal && proposal.version !== game.version
  const changes = proposal ? differences(game, proposal) : []

  useEffect(() => {
    let current = true
    setChecking(true)
    api<Allowance>('/api/preview').then(data => {
      if (current) setAllowance(typeof data.enabled === 'boolean' &&
        quota(data.remaining, data.unlimited === true ? Number.MAX_SAFE_INTEGER : undefined) &&
        quota(data.personalRemaining, 20) ? data : undefined)
    }).catch(() => { if (current) setAllowance(undefined) })
      .finally(() => { if (current) setChecking(false) })
    return () => { current = false }
  }, [refresh])

  useEffect(() => {
    if (!generating) return
    const guard = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [generating])

  useEffect(() => {
    if (proposal) result.current?.focus()
  }, [proposal])

  function change(text: string) {
    update({ ...session, prompt: text })
    setError('')
  }

  async function generate() {
    if (!canSend || pending.current) return
    pending.current = true
    setGenerating(true)
    setError('')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), world ? 75000 : 35000)
    try {
      const response = await fetch('/api/preview', {
        method: 'POST', redirect: 'error', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ prompt: prompt.trim(), projectId: game.id, version: game.version }),
      })
      if (!response.headers.get('content-type')?.startsWith('application/json')) throw new Error()
      const data = await response.json()
      if (!response.ok) {
        setError(typeof data.error === 'string' && data.error.length <= 300 && data.error.trim() &&
          !/[<>]/.test(data.error) ? data.error : 'Could not generate changes. Your prompt is still here.')
        setRefresh(n => n + 1)
        return
      }
      const { config, art, version, remaining, personalRemaining, receipt: bill } = data
      const left = amount(data.coins) ? data.coins : undefined
      const testing = data.unlimited === true || (data.unlimited === undefined && unlimited)
      const playable=worldGame(game.config)?
        isWorldSpec(config) && art==null && checkWorld(config).ok :
        isRunnerConfig(config) && config.seed===game.config.seed && checkCourse(config).ok &&
          (art===null || (amount(art) && art < 4))
      if (!playable || version !== game.version ||
        !quota(remaining, testing ? Number.MAX_SAFE_INTEGER : undefined) || !quota(personalRemaining, 20)) {
        setError(testing ? 'Unexpected edit result. Check your draft and OpenAI usage before trying again.' :
          'Unexpected edit result. Check your draft and balance before trying again.')
        setRefresh(n => n + 1)
        return
      }
      setAllowance({ enabled: true, remaining, personalRemaining, unlimited:testing, coins:left })
      const candidate = carryKit({ config, art: art ?? undefined, version, kit:game.kit, artwork:game.artwork })
      if (!differences(game, candidate).length) {
        setError('Those settings are already in your draft. Try another change.')
        return
      }
      const tokens = amount(bill?.tokens) ? bill.tokens : undefined
      update({ ...session, proposal: candidate, receipt: { remaining, personalRemaining, tokens, unlimited:testing, coins:left,
        used: amount(bill?.coins) ? bill.coins : undefined,
        costMicros: amount(bill?.costMicros) ? bill.costMicros : undefined } })
    } catch {
      // Never retry a paid call automatically, even if its outcome is unknown.
      setError((controller.signal.aborted ? 'Generation timed out.' : 'Connection lost.') +
        (unlimited ? ' Check OpenAI usage before trying again.' : ' Check your balance before trying again.'))
      setRefresh(n => n + 1)
    } finally {
      clearTimeout(timer)
      pending.current = false
      setGenerating(false)
    }
  }

  async function finish(apply: boolean) {
    if (!proposal || pending.current || busy || (apply && stale)) return
    pending.current = true
    const saved = apply && await save({ ...game, ...proposal })
    pending.current = false
    if (apply && !saved) return
    const turn = {
      prompt: prompt.trim(), applied: apply, version: saved ? saved.version : proposal.version,
      changes: changes.map(({label, to}) => label + ' ' + to).join(' · '),
    }
    update({ prompt: apply ? '' : prompt, receipt, history: [turn, ...history].slice(0, 10) })
    resetError()
    if (apply) close()
    else requestAnimationFrame(() => input.current?.focus())
  }

  const status = checking ? 'Checking OpenAI availability…' : !allowance ? 'Could not check OpenAI availability.' :
    !allowance.enabled ? 'AI editing is currently unavailable.' :
    unlimited ? '' :
    wallet !== undefined && wallet < price ? 'This needs up to ' + coins(price) + '. Get coins in My Games.' :
    !allowance.personalRemaining ? 'You have no credits left today.' :
    !allowance.remaining ? 'The shared daily limit has been reached.' : ''
  return <Modal title={proposal ? 'Review changes' : 'Edit with AI'} close={close} busy={working}>
    <div className="studio-ai">
      {proposal ? <div className="ai-result" ref={result} tabIndex={-1}>
        <blockquote dir="auto">{prompt.trim()}</blockquote>
        {stale ? <p role="alert">Your draft has changed. Discard this proposal and generate a new one.</p> : <>
          <button className="ai-play" aria-label="Play preview" onClick={() => preview({ ...game, ...proposal })}
            disabled={working}>
            <GameArt game={proposal} /><span>{playIcon}Play preview</span>
          </button>
          <div className="ai-check" role="status"><Check aria-hidden="true" />{world?'Simulation passed. Play to check the goal.':'Test player finished the course'}</div>
          <table className="ai-diff" aria-label="Proposed changes">
            <thead><tr><th>Setting</th><th>Draft v{game.version}</th><th>Proposed</th></tr></thead>
            <tbody>{changes.map(row => <tr key={row.label}>
              <th scope="row">{row.label}</th><td>{row.from}</td>
              <td><ArrowRight aria-hidden="true" />{row.to}</td>
            </tr>)}</tbody>
          </table>
          <RuleChanges before={game.config} after={proposal.config}/>
          {game.kit && !proposal.kit && <p>The new objects or map need standard art. This version will drop the HD kit.</p>}
          <p>Apply to save a new draft.{game.live && ' Your live game stays unchanged.'}</p>
        </>}
      </div> : <>
        <div className="ai-current">
          <div><GameArt game={game} /></div>
          <div><strong dir="auto">{game.title}</strong><span>Draft v{game.version} · {worldGame(game.config)?
            (game.config.creative?'Creative · '+projectFormat(game.config.creative):game.config.scene3d?'3D · '+game.config.scene3d.style:'Custom 2D · '+game.config.rules.length+' rules'):scenery(game.art)+' · '+game.config.durationSeconds+'s'}</span></div>
        </div>
        {history.length > 0 && <details className="ai-history">
          <summary><History aria-hidden="true" />Recent prompts in this tab ({history.length})</summary>
          {history.map((turn, index) => <article key={index}>
            <strong>{turn.applied ? 'Applied to draft v' : 'Discarded for draft v'}{turn.version}</strong>
            <p dir="auto">{turn.prompt}</p>
            {turn.applied && <small>{turn.changes}</small>}
            <button type="button" disabled={working} onClick={() => {
              change(turn.prompt)
              input.current?.focus()
            }}>Reuse prompt</button>
          </article>)}
        </details>}
        <div className="ai-compose">
          <label htmlFor="ai-prompt">Describe your changes</label>
          <span>{prompt.length}/500</span>
          <textarea id="ai-prompt" ref={input} value={prompt} disabled={working} maxLength={500} rows={3}
            placeholder={world?'Add a shield that absorbs the first hit.':'Make it harder, add a double jump and switch to night.'}
            onChange={event => change(event.target.value)} aria-describedby="ai-help"
            onKeyDown={e => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void generate()
              }
            }} />
          <p id="ai-help">{world?'Change objects, controls, rules, visuals or the goal.':'Change speed, jumps, gaps, duration, coin values or scenery.'}</p>
        </div>
        {!prompt && <div className="ai-examples">{examples(game.config, game.art).map(example =>
          <button key={example} disabled={working} onClick={() => {
            change(example)
            input.current?.focus()
          }}>{example}</button>)}</div>}
      </>}
      {(saveError || error) && <p role="alert">{saveError || error}</p>}
      <div className="ai-balance">
        {receipt && <div>{!proposal && 'Last edit · '}<ReceiptLine receipt={receipt} /></div>}
        {unlimited ? <strong>{!receipt?.unlimited && 'Test mode · '}OpenAI charges still apply. We track usage and estimated costs.</strong> :
          !proposal && wallet !== undefined ? <strong>Up to {coins(price)} per generated edit, even if discarded. Failed attempts are free.</strong> :
          !proposal && allowance && <strong>1 credit per generated edit, even if discarded{world?' · $0.05 budget reservation':''}</strong>}
        {status && <span role="status">{status} {!checking &&
          <button disabled={working} onClick={() => setRefresh(n => n + 1)}>Check again</button>}</span>}
        {allowance && !unlimited && !checking && <span><Balance allowance={allowance} />{wallet === undefined && ' today (UTC)'}</span>}
      </div>
      {proposal ? <div className="ai-actions">
        <button className="outline" disabled={working} onClick={() => void finish(false)}><X aria-hidden="true" />Discard</button>
        <button className="primary" disabled={working || stale} onClick={() => void finish(true)}>
          <Check aria-hidden="true" />{busy ? 'Saving…' : 'Apply changes'}
        </button>
      </div> :
        <button className="primary" disabled={!canSend} onClick={() => void generate()} aria-live="polite">
          {generating ? <><LoaderCircle className="ai-loading" aria-hidden="true" />Building and testing…</> :
            <><Sparkles aria-hidden="true" />Generate changes</>}
        </button>}
    </div>
  </Modal>
}
