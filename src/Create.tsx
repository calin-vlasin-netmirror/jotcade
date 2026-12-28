import { useEffect, useRef, useState } from 'react'
import { MessagesSquare, Sparkles } from 'lucide-react'
import { demo, examples, worlds, type Game } from './catalog'
import { checkWorld, isWorldSpec } from './game2d/rules'

import { openStudio } from './studioHandoff'
import { suggestsMaze3D } from './game3d/intent'
import './game2d/editor.css'
import { baseConfig, isRunnerConfig, runnerOptions, type RunnerConfig } from './game/engine'
import { Modal, playIcon } from './ui'
import { hosted, dailyAttempts, platformName } from './deploymentTarget'
import { ceilings, coins as amount } from './coins'

const controls = [
  ['speed', 'Speed'], ['jumpCount', 'Jumps'], ['obstacles', 'Gaps'],
  ['durationSeconds', 'Seconds'], ['pointsPerItem', 'Points per coin'],
] as const


const hasPreviewApi = import.meta.env.DEV || hosted

function validQuota(value: unknown, max = hosted ? dailyAttempts : 5): value is number {
  return typeof value === 'number' && Number.isInteger(value) &&
    value >= 0 && value <= max
}

async function previewData(response: Response): Promise<Record<string, unknown>> {
  // An expired Access session may return a login page instead of an API response.
  if (response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new Error('Unexpected response type')
  }
  const data = await response.json()
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid response')
  return data
}

export function Create({ idea:input, updateIdea, close, play, signIn, engine, choose }: {
  updateIdea:(value:string)=>void
  idea: string; close: () => void; play: (game: Game) => void; signIn?: () => void
  engine?: 'world'|'runner'|'3d'; choose: (engine:'world'|'runner'|'3d') => void
}) {
  const idea=input.trim()
  const longPrompt=hosted && input.length>500
  function studio(creative:boolean) {
    if(!openStudio(idea,!creative&&three?'3d':engine,creative)){
      setError('Your browser blocked the transfer. Copy your idea, then open Studio and paste it there.')
    }
  }
  const example = examples.find(e => e.prompt === idea)
  const three = hosted && (engine ? engine==='3d' : suggestsMaze3D(idea) ||
    (/\b3[ -]?d\b/i.test(idea) && !/\b(?:no|not|f[ăa]r[ăa]) 3[ -]?d\b/i.test(idea)))
  const world = three || hosted && (engine ? engine === 'world' : !example && !/\brunner\b/i.test(idea))
  const [config, setConfig] = useState({ ...baseConfig, ...example?.settings })
  const [remaining, setRemaining] = useState<number>()
  const [personal, setPersonal] = useState<number>()
  const [unlimited, setUnlimited] = useState(false)
  const [coins, setCoins] = useState<number>()
  const [checking, setChecking] = useState(hosted)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const price = world ? ceilings.world : ceilings.create
  const short = coins !== undefined && coins < price

  useEffect(() => {
    if (!hasPreviewApi) return
    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), 8_000)
    fetch('/api/preview', {
      cache: 'no-store', redirect: 'error', signal: abort.signal,
    }).then(async response => {
      const data = await previewData(response)
      const testing = hosted && data.unlimited === true
      if (!response.ok || typeof data.enabled !== 'boolean' ||
          !validQuota(data.remaining, testing ? Number.MAX_SAFE_INTEGER : undefined)) {
        throw new Error('Invalid preview status')
      }
      setUnlimited(testing)
      if (hosted && !testing && validQuota(data.coins, Number.MAX_SAFE_INTEGER)) setCoins(data.coins)
      if (data.enabled) setRemaining(data.remaining)
      if (hosted && validQuota(data.personalRemaining, 20)) setPersonal(data.personalRemaining)
    }).catch(() => {
      if (hosted) setError('Could not check OpenAI availability. You can still preview settings.')
    }).finally(() => {
      clearTimeout(timer)
      setChecking(false)
    })
    return () => { clearTimeout(timer); abort.abort() }
  }, [])

  function preview(settings: RunnerConfig, ai = false, generation?: Game['generation']) {
    play({
      ...demo, title: ai ? 'Your AI runner' : 'Your rooftop run', preview: true,
      description: settings.durationSeconds + 's · ' + settings.speed + ' pace · ' +
        (settings.jumpCount === 2 ? 'Double jump' : 'Single jump') + ' · ' +
        settings.obstacles + ' gaps · ' + settings.pointsPerItem + ' points per coin',
      config: settings, generation,
    })
  }
  async function generate() {
    if (!idea || longPrompt || !hasPreviewApi || pending.current || !remaining || (!unlimited && personal === 0) || short) return
    pending.current = true
    setBusy(true)
    setError('')
    if (!hosted) setRemaining(remaining - 1)
    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), world ? 75_000 : 35_000)
    try {
      const response = await fetch('/api/preview', {
        method: 'POST', redirect: 'error', signal: abort.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(hosted ? { 'Idempotency-Key': crypto.randomUUID() } : {}),
        },
        body: JSON.stringify({ prompt: idea, ...(world && {mode:'world', dimension:three?'3d':engine==='world'?'2d':undefined}) }),
      })
      const result = await previewData(response)
      const testing = hosted && (result.unlimited === true || (result.unlimited === undefined && unlimited))
      if (hosted) {
        setUnlimited(testing)
        setRemaining(validQuota(result.remaining, testing ? Number.MAX_SAFE_INTEGER : undefined) ? result.remaining : undefined)
      }
      const bill = result.receipt as {costMicros?:unknown;coins?:unknown} | undefined
      const cost = bill?.costMicros
      const left = !testing && validQuota(result.coins, Number.MAX_SAFE_INTEGER) ? result.coins : undefined
      if (hosted) setCoins(left)
      const generation = hosted && validQuota(result.personalRemaining, 20) ? {
        unlimited: testing,
        personalRemaining: result.personalRemaining as number,
        ...(left !== undefined && validQuota(bill?.coins, Number.MAX_SAFE_INTEGER) && {coins: {used: bill.coins, left}}),
        costMicros: typeof cost === 'number' && Number.isSafeInteger(cost) && cost >= 0 ? cost : undefined,
      } : undefined
      if(response.ok && world && isWorldSpec(result.config) && checkWorld(result.config).ok) {
        const {title,description}=result.config
        play({title,description,config:result.config,slug:'preview',generation,preview:true})
      } else if (!response.ok || world || !isRunnerConfig(result.config)) {
        const message = result.error
        setError(typeof message === 'string' && message.length > 0 && message.length <= 240 && !/[<>]/.test(message)
          ? message : (world ? 'Your game could not be verified.' : 'Your runner could not be verified.'))
      } else {
        preview(result.config, true, generation)
      }
    } catch {
      // A lost response may already have consumed a request. Never retry on its own.
      if (hosted) setRemaining(undefined)
      setError((abort.signal.aborted ? 'Generation timed out.' : 'Connection lost.') +
        ' Check your usage before trying again.')
    } finally {
      clearTimeout(timer)
      setBusy(false)
      pending.current = false
    }
  }

  return <Modal title="Create game" close={close} busy={busy}>
    {hosted ? <textarea className="idea-revision" aria-label="Edit game idea" maxLength={2400} rows={longPrompt?6:3}
      disabled={busy} value={input} onChange={e=>{updateIdea(e.target.value);if(engine)choose(engine);setError('')}}/>
      : <blockquote>{idea}</blockquote>}
    {error && <p role="alert">{error}</p>}
    {longPrompt ? <>
      <p>{input.length}/2400 · Build a custom 2D or 3D game in Creative. Other modes accept up to 500 characters.</p>
      <button className="primary" onClick={()=>studio(true)}><Sparkles/>Open Creative Studio</button>
    </> : <>
    {hosted && <>
      <p>Take this idea to Studio to chat, build and play a private draft. You choose when to generate.</p>
      <button className="primary" disabled={busy} onClick={()=>studio(true)}><Sparkles/>Open Creative Studio</button>
      <h3 className="create-quick">Quick preview</h3>
    </>}
    {hosted && <div className="engine-picker" role="group" aria-label="Game engine">
      <button aria-pressed={world&&!three} disabled={busy} onClick={()=>{choose('world');setError('')}}>Custom 2D</button>
      <button aria-pressed={three} disabled={busy} onClick={()=>{choose('3d');setError('')}}>3D Game</button>
      <button aria-pressed={!world} disabled={busy} onClick={()=>{choose('runner');setError('')}}>Runner</button>
    </div>}
    {three ? <p>Build a first-person maze or a platform adventure. Playing in 3D requires WebGL 2.</p>
      : world ? <p>Describe the controls, objects and goal for a single-player game. Try it before saving.</p> : hosted && <p>A rooftop runner with automatic movement. Set the speed, jumps and gaps below.</p>}
    {unlimited && <p><strong>Test mode</strong> · OpenAI charges still apply. We track usage and estimated costs.</p>}
    <div className="quick-studio">
      {hosted && <button className="outline" disabled={busy} onClick={()=>studio(false)}><MessagesSquare/>Open Studio chat</button>}
    {remaining !== undefined && <>
      {coins !== undefined ? <p>Up to {amount(price)} per game. Failed attempts are free. You have {amount(coins)}.
        {short && <> <a href="/my-games?plans=1">Get coins</a></>}</p> : !unlimited &&
      <p>{world?'1 credit per generated game. Up to $0.05 reserved from the shared budget.':'OpenAI can turn your idea into a rooftop runner. This uses API credits.'} {hosted
        ? `${platformName} has ${remaining} of ${dailyAttempts} requests left today (UTC).`
        : `${remaining} local requests left.`}
        {personal !== undefined && <><br/>You have {personal} {personal === 1 ? 'generation' : 'generations'} left today.</>}</p>}
      {signIn ? <button className={hosted?"outline":"primary"} onClick={signIn}><Sparkles/>Log in to generate</button> :
      <button className={hosted?"outline":"primary"} onClick={generate} disabled={!idea || !remaining || (!unlimited && personal === 0) || short || busy}>
        <Sparkles />{busy ? 'Building and testing…' : 'Generate with OpenAI'}
      </button>}
    </>}
    </div>
    {checking && <p role="status">Checking OpenAI availability…</p>}
    {world ? <>
      {!unlimited && remaining===0 && <p role="status">Generation resets at 00:00 UTC. You can still play and save an example.</p>}
      {remaining===undefined && !checking && !error && <p>AI generation is off.</p>}
      <div className="world-starters">
        <strong>Try a free example</strong>
        {worlds.map(game=><button key={game.slug} disabled={busy} onClick={()=>play({...game,preview:true})}>
          <span><img src={'/brand/'+game.slug+'-hd.webp'} alt=""/></span>{game.title}
        </button>)}
      </div>
    </> : <><p>{remaining === undefined && !checking && !error ? 'AI generation is off. ' : ''}{example ?
      'Try this preset for free or adjust it below.' : 'Set up a free preview manually with the rooftop template.'}</p>
    <div className="options">
      {controls.map(([name, label]) => <label key={name}>{label}
        <select value={config[name]} disabled={busy} onChange={event => {
          const value = runnerOptions[name].find(v => String(v) === event.target.value)
          if (value !== undefined) setConfig({ ...config, [name]: value })
        }}>
          {runnerOptions[name].map(value => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>)}
    </div>
    <button className={remaining === undefined ? 'primary' : 'outline'} disabled={busy}
      onClick={() => preview(config)}>{playIcon}Preview settings</button></>}
    </>}
  </Modal>
}
