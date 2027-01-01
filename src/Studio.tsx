import {locale} from './i18n/language'
import {tr} from './i18n/translate'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight, Check, CloudCheck, Copy, FolderOpen, Gamepad2, Globe,
  GitCompareArrows, History, Layers, Link, LoaderCircle, RotateCcw, Save, Share2, Unlink,
} from 'lucide-react'
import { runnerOptions } from './game/engine'
import { gameEngine, worldGame } from './catalog'
import { GameArt } from './GameArt'
import {ArtDirection} from './ArtDirection'
import {heroOf,isHeroSlot,type Artwork,type ArtSlot} from './artwork'
import {artChanges} from './ArtStudio'
import {rosterNames} from './arena/catalog'
import {activeKit,atmospheres,carryKit,kitNames} from './artKits'
import { campaignSummary, gameChanges, RuleChanges, WorldSettings } from './game2d/WorldSettings'
import { audioLabel } from './game2d/audioSettings'
import { Brand, Modal, SceneArt, playIcon } from './ui'
import { Player } from './Player'
import {
  api, compatibilitySource, gameplayCompatibility, schemaVersion,
  type Draft, type Project, type Release, type Revision,
} from './projects'
import './studio.css'
import { AIButton, StudioAI, type EditSession } from './StudioAI'
import { ChatStudio } from './ChatStudio'
import { ProjectPanel, projectSummary } from './creative/ProjectPanel'
import { creativeWorld } from './creative/project'
import {pinKey} from './creative/pins'
import { projectFormat } from './creative/source'
import { LaunchKit } from './LaunchKit'
import { reviewMessage as releaseMessage } from './releaseReview'

const settings = [
  ['speed', 'Speed'], ['jumpCount', 'Jumps'], ['obstacles', 'Gaps'],
  ['durationSeconds', 'Seconds'], ['pointsPerItem', 'Points per coin'],
] as const
const scenes = ['Sunset', 'Coast', 'Blossom', 'Moonlit', 'Ember']
const choices = [
  ['public', 'Public', 'Anyone can find it in Explore and play.'],
  ['unlisted', 'Unlisted', 'Anyone with the link can play and forward it.'],
] as const
const errors = (reason: unknown) => reason instanceof Error ? reason.message : 'Could not connect. Try again.'
const ReleaseChecks=lazy(()=>import('./creative/ReleaseChecks'))

const pickDraft = ({ title, description, config, prompt, art, artwork, kit }: Draft): Draft =>
  carryKit({ title, description, config, prompt, art, artwork, kit })
const kitLabel=({kit}:Draft)=>kit?kitNames[kit.family]+' HD · '+kit.grade+' · '+atmospheres[kit.atmosphere]:'Standard'
const gameplaySummary = ({ config, art }: Draft) =>
  worldGame(config) && config.arena ? 'MOBA · '+config.arena.teamSize+'v'+config.arena.teamSize+' · '+config.arena.theme :
  worldGame(config) && config.creative ? 'Creative · '+projectSummary(config.creative) :
  worldGame(config) && config.scene3d?.maze ? 'Maze FPS · '+config.scene3d.maze.keys+' doors · '+config.scene3d.maze.enemies+' guards' :
  worldGame(config)?(config.scene3d?'3D · ':'Custom 2D · ')+(config.stages ? campaignSummary(config.stages) : config.theme+' · '+config.rules.length+' rules')+(config.audio?' · '+audioLabel(config.audio):''):
  [scenes[(art ?? -1) + 1], config.durationSeconds + 's', config.speed + ' pace',
    config.jumpCount === 2 ? 'Double jump' : 'Single jump', config.obstacles + ' gaps',
    config.pointsPerItem + ' points per coin'].join(' · ')
function summary(draft:Draft) {
  const slots=Object.keys(draft.artwork??{}) as ArtSlot[],heroes=new Set(slots.filter(isHeroSlot).map(heroOf)).size
  const named=[...slots.filter(slot=>!isHeroSlot(slot)),...(heroes?[heroes+(heroes===1?' hero':' heroes')]:[])]
  return gameplaySummary(draft)+(named.length?' · Custom art for '+named.join(', '):draft.kit?' · '+kitLabel(draft):'')
}
const formatTime = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' })

function Versions({ current, restore, busy }: {
  current: Project; restore: (revision: Revision) => void; busy: boolean
}) {
  const [history,setHistory]=useState<{versions:Revision[];verifiedVersion?:number}>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    api<{ versions: Revision[]; verifiedVersion?:number }>('/api/games/' + current.id + '/history').then(result => {
      if (active) setHistory(result)
    }).catch(reason => { if (active) setError(errors(reason)) })
    return () => { active = false }
  }, [current.id])
  if (error) return <p role="alert">{error}</p>
  if (!history) return <p role="status">Loading versions…</p>
  const {verifiedVersion,versions}=history
  const list=versions.slice().sort((a,b)=>Number(b.version===verifiedVersion)-Number(a.version===verifiedVersion))
  return <>
    <p>These are your saved drafts. Restoring creates a new draft and leaves your live game unchanged.</p>
    {list.map(v => <section key={v.version} className="saved-revision">
      <strong>Version {v.version}{v.version === current.version ? ' · Current' : ''}
        {v.version === current.live?.version && ' · Live in release ' + current.live.number}</strong>
      {v.version===verifiedVersion&&<p className="verified-draft">Last tested by AI Game Developer · Simulation and visual checks passed</p>}
      <small>{formatTime.format(v.updated)}</small>
      <h3 dir="auto">{v.title}</h3>
      <p dir="auto">{v.description}</p>
      <p>{summary(v)}</p>
      {v.version < current.version && <button className="outline" disabled={busy}
        onClick={() => restore(v)}><RotateCcw />Restore version {v.version}</button>}
    </section>)}
  </>
}

function SharedLink({ game, onManage }: {
  game: Project; onManage: (action: 'withdraw' | 'rotate') => void
}) {
  const [message, setMessage] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const live = game.live!
  const path = location.origin + live.path
  const current = game.version === live.version
  async function copy() {
    try {
      await navigator.clipboard.writeText(path)
      setMessage('Copied')
    } catch {
      field.current?.select()
      setMessage('Select the link and copy it.')
    }
  }
  return <>
    <div className="release-summary">
      {current && <div><GameArt game={game} /></div>}
      <section>
        {current && <h3 dir="auto">{game.title}</h3>}
        <span>{live.visibility === 'public' ? <><Globe />Public</> : <><Link />Unlisted</>} · Release {live.number} · Version {live.version}</span>
      </section>
    </div>
    {!current && <p>Version {game.version} is still a draft. This link opens the last published version.</p>}
    {game.review && <p role="status">{releaseMessage(game.review)}</p>}
    <label>Game link<input ref={field} readOnly value={path} onFocus={e => e.target.select()} /></label>
    <button className="primary" onClick={copy}>{message === 'Copied' ? <Check /> : <Copy />}Copy link</button>
    {message && <p role="status">{message}</p>}
    {typeof navigator.share === 'function' && <button className="outline" onClick={async () => {
      try { await navigator.share({ url: path }) }
      catch (e) { if (!(e instanceof Error && e.name === 'AbortError')) setMessage('Copy the link to share it.') }
    }}><Share2 />Share</button>}
    <a className="game-link" href={live.path} target="_blank" rel="noopener noreferrer">View game <ArrowUpRight /></a>
    <LaunchKit key={path} live={live} title={current ? game.title : undefined} />
    <div className="manage-release">
      {live.visibility === 'unlisted' && <button onClick={() => onManage('rotate')}><RotateCcw />Replace link</button>}
      <button onClick={() => onManage('withdraw')}><Unlink />Unpublish</button>
    </div>
  </>
}

const invalidNotes = (notes: string) => /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>]/.test(notes.replace(/[\r\n\t]/g, ''))

function ReleaseNotes({ notes, edit, busy }: { notes: string; edit: (notes: string) => void; busy: boolean }) {
  return <div className="release-notes">
    <label>Release notes <small>Optional · {notes.length}/280</small>
      <textarea aria-label="Release notes" rows={3} maxLength={280} value={notes} disabled={busy}
        placeholder="What changed in this release?" onChange={e => edit(e.target.value)} />
    </label>
    {invalidNotes(notes) ? <p role="alert">Remove angle brackets and special formatting characters.</p>
      : <p>Only you can see these notes in your release history.</p>}
  </div>
}

function Compatibility({ changed }: { changed: boolean }) {
  return <p className={'release-impact' + (changed ? ' warning' : '')}>
    {changed ? <><strong>Gameplay changes.</strong> Saves and personal bests stay separate. Players can use their old
      records again when the same gameplay settings return.</> :
      <><strong>Compatible gameplay.</strong> Players can keep using their saves and personal bests.</>}
  </p>
}

function Compare({ game, release, list }: { game: Project; release: Release; list: Release[] }) {
  const [against, setAgainst] = useState(game.live?.number === release.number ? 0 : game.live?.number ?? 0)
  const other = list.find(item => item.number === against)
  const current = release.snapshot
  const target = other?.snapshot ?? game
  const title = other ? 'Release ' + other.number : 'Draft v' + game.version
  const changed = other ? release.compatibility !== other.compatibility :
    release.engine !== gameEngine(target.config) || release.schema !== schemaVersion ||
    compatibilitySource(current.config) !== compatibilitySource(target.config)
  const left=current.config,right=target.config
  const ofHeroes=({artwork}:Draft)=>Object.fromEntries(Object.entries(artwork??{}).filter(([slot])=>isHeroSlot(slot))) as Artwork
  const names=Object.assign({},...[left,right].map(config=>worldGame(config)?rosterNames(config.arena):{})) as Record<string,string>
  const rows = [
    ['Title', current.title, target.title], ['Description', current.description, target.description],
    ['Artwork kit',kitLabel(current),kitLabel(target)],
    // Everything that was painted for a hero is one line.
    ...artChanges(ofHeroes(current),ofHeroes(target),names).map(({label,from,to})=>[label,from,to]),
    ...Array.from(new Set([...Object.keys(current.artwork??{}), ...Object.keys(target.artwork??{})] as ArtSlot[])).filter(slot=>!isHeroSlot(slot)).map(slot=>{
      const label=(d:Draft)=>d.artwork?.[slot] ? 'Library · '+d.artwork[slot].slice(0,8) : 'Default'
      return ['Art · '+slot,label(current),label(target)]
    }),
    ...(worldGame(left)||worldGame(right)?gameChanges(left,right):[
      ['Cover', scenes[(current.art ?? -1) + 1], scenes[(target.art ?? -1) + 1]],
      ...settings.map(([key, label]) => [label, left[key], right[key]]),
      ['Level seed', left.seed, right.seed],
    ]),
    ['Engine', release.engine, other?.engine ?? gameEngine(right)],
    ['Schema', release.schema, other?.schema ?? schemaVersion],
  ].filter(([,left,right]) => left !== right)
  return <>
    <label className="compare-with">Compare with
      <select aria-label="Compare with" value={against} onChange={e => setAgainst(Number(e.target.value))}>
        <option value={0}>Current draft · Version {game.version}</option>
        {list.filter(v => v.number !== release.number).map(v =>
          <option key={v.number} value={v.number}>Release {v.number}{v.number === game.live?.number && ' · Live'}</option>)}
      </select>
    </label>
    {rows.length > 0 ? <table className="release-diff">
      <thead><tr><th>Change</th><th>Release {release.number}</th><th>{title}</th></tr></thead>
      <tbody>{rows.map(([key, left, right]) => <tr key={key}>
        <th scope="row">{key}</th><td>{left === '' ? '—' : left}</td><td>{right === '' ? '—' : right}</td>
      </tr>)}</tbody>
    </table> : <p>The title, description, cover and gameplay settings match.</p>}
    <RuleChanges before={left} after={right}/>
    <Compatibility changed={changed} />
  </>
}

type ReleaseAction = 'compare' | 'rollback' | 'duplicate' | 'restore'
type Selection = { action: ReleaseAction; release: Release }
const releaseTitles = { compare: 'Compare', rollback: 'Roll back to', duplicate: 'Duplicate', restore: 'Restore' }

function ReleaseHistory({ game, busy, error, resetError, close, preview, apply }: {
  game: Project; busy: boolean; error: string; resetError: () => void; close: () => void
  preview: (snapshot: Revision) => void; apply: (selection: Selection, notes: string) => void
}) {
  const [list, setList] = useState<Release[]>()
  const [problem, setProblem] = useState('')
  const [selection, setSelection] = useState<Selection>()
  const [notes, setNotes] = useState('')
  useEffect(() => {
    let active = true
    api<{ releases: Release[] }>('/api/games/' + game.id + '/releases').then(result => {
      if (active) setList(result.releases)
    }).catch(reason => { if (active) setProblem(errors(reason)) })
    return () => { active = false }
  }, [game.id])
  if (selection && list) {
    const { action, release } = selection
    return <Modal key={action} title={releaseTitles[action] + ' release ' + release.number} busy={busy} close={close}>
      {action === 'compare' ? <Compare game={game} release={release} list={list} /> : <>
        <div className="release-summary">
          <div><GameArt game={release.snapshot} /></div>
          <section><h3 dir="auto">{release.snapshot.title}</h3><p>{summary(release.snapshot)}</p></section>
        </div>
        {action === 'restore' && <>
          <p>Save this release as a new private draft. Version {game.version} stays in Versions. Your live game stays the same.</p>
          <button className="primary" disabled={busy} onClick={() => apply(selection, '')}>Restore as draft</button>
        </>}
        {action === 'duplicate' && <>
          <p>Create a separate private draft in My Games. Links, player records and release history stay with the original game.</p>
          <button className="primary" disabled={busy} onClick={() => apply(selection, '')}>Duplicate game</button>
        </>}
        {action === 'rollback' && game.live && <>
          <p>Replace release {game.live.number} with a new release at the same {game.live.visibility} link.
            Your draft stays at version {game.version}. Rounds already running can finish.</p>
          <Compatibility changed={release.compatibility !== game.live.compatibility} />
          <ReleaseNotes notes={notes} edit={setNotes} busy={busy} />
          <button className="primary" disabled={busy || invalidNotes(notes)} onClick={() => apply(selection, notes)}>Roll back now</button>
        </>}
      </>}
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} onClick={() => { resetError(); setSelection(undefined); setNotes('') }}>Back to releases</button>
    </Modal>
  }
  return <Modal title="Release history" close={close}>
    {problem ? <p role="alert">{problem}</p> : !list ? <p role="status">Loading releases…</p> :
      !list.length ? <p>No releases yet. Publish your first game to create a release. Saved drafts are in Versions.</p> : <>
        <p>These are the releases you published. Previews are private and do not count as plays.</p>
        {game.plays > list.reduce((sum, item) => sum + (item.plays ?? 0), 0) &&
          <p>Earlier plays without a release number are included in the game total in My Games.</p>}
        <div className="release-list">
          {list.map(item => {
            const live = item.number === game.live?.number
            const choose = (action: ReleaseAction) => setSelection({ action, release: item })
            return <article key={item.number}>
              <header>
                <h3>Release {item.number}</h3>
                {live && <strong>Live · {game.live?.visibility}</strong>}
              </header>
              <small>{formatTime.format(item.published)} · Version {item.version}
                {item.plays !== undefined && ' · ' + item.plays.toLocaleString() + (item.plays === 1 ? ' play' : ' plays')}
                {item.restoredFrom && ' · From release ' + item.restoredFrom}</small>
              <div className="release-summary">
                <div><GameArt game={item.snapshot} /></div>
                <section><strong dir="auto">{item.snapshot.title}</strong><p>{summary(item.snapshot)}</p></section>
              </div>
              {item.changelog && <p className="release-changelog">{item.changelog}</p>}
              {item.gameplayChanged && <small>Gameplay changed in this release</small>}
              <div className="release-actions">
                <button className="outline" onClick={() => preview(item.snapshot)}>{playIcon}Preview</button>
                <button className="outline" onClick={() => choose('compare')}><GitCompareArrows />Compare</button>
                <button onClick={() => choose('restore')}>Restore draft</button>
                <button onClick={() => choose('duplicate')}>Duplicate</button>
                {!live && game.live && <button onClick={() => choose('rollback')}>Roll back</button>}
              </div>
            </article>
          })}
        </div>
      </>}
  </Modal>
}

const dialogs = {
  publish: 'Publish game', share: 'Your game is live!', history: 'Versions',
  withdraw: 'Unpublish game?', rotate: 'Replace this link?', duplicate: 'Game duplicated',
  held: 'Waiting for a review',
}
type Dialog = keyof typeof dialogs | 'releases' | 'ai'

export function Studio({ initial, username }: { initial: Project; username: string }) {
  const [manual, setManual] = useState(location.search==='?settings')
  const [chatLocked,setChatLocked] = useState(false)
  function switchView(settings:boolean){
    window.history.replaceState(null,'',location.pathname+(settings?'?settings':''))
    setManual(settings)
  }
  const [game, setGame] = useState(initial)
  const [draft, setDraft] = useState(() => pickDraft(initial))
  const [assets, setAssets] = useState(false)
  const [preview, setPreview] = useState<Draft>()
  // Keep proposed edits out of autosave. The session survives playing a preview.
  const [ai, setAI] = useState<EditSession>({ prompt: '', history: [] })
  const [panel, setPanel] = useState<Dialog|undefined>(()=>location.hash==='#versions'?'history':undefined)
  useEffect(()=>{
    if(location.hash==='#versions')window.history.replaceState(null,'',location.pathname+location.search)
  },[])
  const [visibility, setVisibility] = useState<'public' | 'unlisted'>()
  const [notes, setNotes] = useState('')
  const [copy, setCopy] = useState('')
  const [impact, setImpact] = useState<'checking' | 'first' | 'unknown' | 'compatible' | 'changed'>('checking')
  const [busy, setBusy] = useState(false)
  const [opening, setOpening] = useState(false)
  const lock = useRef(false)
  const [error, setError] = useState('')
  const changed = JSON.stringify(draft) !== JSON.stringify(pickDraft(game))
  const badText = /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>]/.test(draft.title + draft.description)
  const valid = Boolean(draft.title.trim()) && !badText
  const path = '/api/games/' + game.id
  const publishNew = game.live?.version !== game.version
  const followBuild=useCallback((next:Project)=>{
    if(lock.current||changed||manual||panel||busy||opening||next.id!==game.id||next.version<game.version)return
    setGame(next)
    setDraft(pickDraft(next))
  },[game,changed,manual,panel,busy,opening])
  const [reviewMessage,setReviewMessage]=useState('')
  // A creator can spend the whole review playing the draft. Re-read the gate
  // when they open Publish, without replacing an active session or local edits.
  useEffect(()=>{
    if(panel!=='publish'||!game.reviewPending)return
    let active=true
    setReviewMessage('Checking review status…')
    void api<{game:Project}>(path).then(({game:latest})=>{
      if(!active)return
      if(latest.version!==game.version){
        setReviewMessage('There is a newer draft. Open the latest version in My Games before publishing.')
      }else if(latest.reviewPending){
        setReviewMessage('You can play v'+game.version+' privately. Check progress in AI Game Developer before publishing.')
      }else setGame(current=>current===game?latest:current)
    }).catch(()=>{if(active)setReviewMessage('Could not check review status. Reopen Publish to try again.')})
    return ()=>{active=false}
  },[panel,game,path])
  const publishBlocked = game.reviewPending || !visibility || (publishNew && (invalidNotes(notes) || impact === 'checking'))
  const edit = (patch: Partial<Draft>) => {
    setError('')
    setDraft(value => carryKit({ ...value, ...patch }))
  }

  // Save one snapshot at a time. Edits made in flight remain dirty for the next pass.
  const save = useCallback(async (restore?: Revision, chatCursor?:number,localChange?:{prompt:string;after:number}) => {
    if (lock.current || !valid) return false
    if (!restore && !changed) return game
    lock.current = true
    setBusy(true)
    setError('')
    try {
      const { game: next } = await api<{ game: Project }>(path, {
        version: game.version, draft: restore ? pickDraft(restore) : draft, chatCursor,localChange,
      })
      setGame(next)
      setDraft(current => current === draft ? pickDraft(next) : current)
      return next
    } catch (reason) {
      setError(errors(reason))
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [path, game, draft, valid, changed])
  useEffect(() => {
    if (!changed || !valid || busy || error || panel) return
    const timer = setTimeout(() => void save(), 1000)
    return () => clearTimeout(timer)
  }, [changed, valid, busy, error, panel, save])
  useEffect(() => {
    if (!changed && !busy) return
    function guard(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [changed, busy])
  useEffect(() => {
    if (panel !== 'publish' || !publishNew || game.reviewPending) return
    let active = true
    async function check() {
      // A withdrawn game can still have older releases with player records.
      const previous = game.live ?? (await api<{releases: Release[]}>(path + '/releases')).releases[0]
      const compatible = previous && previous.compatibility === await gameplayCompatibility(game.config)
      if (active) setImpact(!previous ? 'first' : compatible ? 'compatible' : 'changed')
    }
    void check().catch(() => { if (active) setImpact('unknown') })
    return () => { active = false }
  }, [game, path, panel, publishNew])

  async function open(which: Dialog) {
    if (lock.current || !valid) return
    setOpening(true)
    const current = await save()
    if (current) {
      setVisibility(current.live?.visibility)
      setImpact('checking')
      setNotes('')
      setError('')
      setPanel(which)
    }
    setOpening(false)
  }
  const close = () => { setPanel(undefined); setError('') }
  async function release(selection?: Selection, changelog = notes) {
    if (lock.current || changed || (panel === 'publish' && publishBlocked)) return
    if (selection?.action === 'restore') {
      if (await save(selection.release.snapshot)) close()
      return
    }
    lock.current = true
    setBusy(true)
    setError('')
    try {
      if (selection?.action === 'duplicate') {
        const source = pickDraft(selection.release.snapshot)
        const title = ('Copy of ' + source.title).slice(0, 60).replace(/[\ud800-\udbff]$/, '')
        const result = await api<{ game: Project }>('/api/games', { draft: { ...source, title } })
        setCopy(result.game.id)
        setPanel('duplicate')
        return
      }
      const expected = { version: game.version, expectedRelease: game.live?.number ?? null }
      // The safety check looks at every new picture before a game goes live.
      const request = (suffix: string, fields = {}) => api<{ game: Project }>(path + suffix, { ...expected, ...fields }, suffix === '/publish' ? 120000 : undefined)
      const { game: next } = await (
        selection?.action === 'rollback' ? request('/rollback', { number: selection.release.number, changelog }) :
        panel === 'withdraw' ? request('/unpublish') :
        panel === 'rotate' ? request('/publish', { visibility, rotate: true, previousPath: game.live?.path }) :
        request('/publish', { visibility, ...(publishNew ? { changelog } : {}) })
      )
      setGame(next)
      setDraft(pickDraft(next))
      setPanel(panel === 'withdraw' ? undefined : next.review?.state === 'held' ? 'held' : 'share')
    } catch (reason) {
      setError(errors(reason))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  function play(snapshot: Draft) { setPreview(snapshot); window.scrollTo(0, 0) }
  const config=draft.config
  const world=worldGame(config)
  if (preview) return <Player game={{ title: preview.title, description: preview.description, config: preview.config,
    art: preview.art, artwork:preview.artwork, kit:preview.kit, slug: game.id, preview: true }} onExit={() => setPreview(undefined)}
    project={JSON.stringify(preview.config)===JSON.stringify(game.config)?{projectId:game.id,version:game.version}:undefined}/>
  return <div className={'page studio'+(manual?'':' chat-workspace')}>
    <header className="studio-nav">
      <Brand />
      <a href="/my-games"><FolderOpen />My Games</a>
      <h1 dir="auto">{draft.title || tr('Untitled')}</h1>
      <button className="save-game" aria-label="Save" onClick={() => void save()} disabled={chatLocked || busy || !valid}>
        {busy ? <LoaderCircle /> : changed ? <Save /> : <CloudCheck />}
        <span role="status">{busy ? 'Saving…' : changed ? 'Save' : 'Saved'}</span>
      </button>
      <button onClick={() => void open('history')} aria-label="Versions" disabled={chatLocked || busy || !valid}>
        <History /><span>Versions</span>
      </button>
      {game.live && <button aria-label="Share" onClick={() => void open('share')} disabled={chatLocked || busy || !valid}>
        <Share2 /><span>Share</span>
      </button>}
      <button className="primary" disabled={chatLocked || busy || !valid} onClick={() => void open('publish')}>
        {game.live ? 'Publish update' : 'Publish'}<ArrowUpRight />
      </button>
    </header>
    {!panel && error && <div className="studio-error" role="alert">{error} <button onClick={() => location.reload()}>Reload</button></div>}
    <ChatStudio owner={username} game={game} hidden={manual} suspended={!!panel} busy={opening || busy || changed} followBuild={followBuild}
      settings={()=>switchView(true)} lock={setChatLocked}
      save={(candidate,chatCursor,localChange)=>save({...game,...candidate},chatCursor,localChange)}/>
    {manual && <><button className="return-chat" disabled={busy || opening || !valid || !!ai.proposal} onClick={async()=>{
      if(await save())switchView(false)
    }}>← Back to chat</button>
    <main className="workbench">
      <section className="editor">
        <div className="editor-switch">
          <button aria-pressed={!assets} onClick={() => setAssets(false)}>Game</button>
          <button aria-pressed={assets} onClick={() => setAssets(true)}>{world && config.creative ? 'Files' : 'Assets'}</button>
          <button onClick={() => void open('releases')} disabled={busy || !valid} aria-haspopup="dialog">Releases</button>
        </div>
        <button className="small-preview preview-art" aria-label="Preview" onClick={() => play(draft)}>
          <GameArt game={draft} /><span className="primary">{playIcon}Preview</span>
        </button>
        {!(world && (config.creative||config.arena)) && <AIButton session={ai} open={() => void open('ai')} disabled={opening || busy || !valid} />}
        <fieldset className="draft-fields" disabled={opening}>
          {assets && <ArtDirection draft={draft} edit={edit}/>}
          {assets && world && config.creative ? <ProjectPanel project={config.creative} disabled={busy||changed}
            apply={next=>edit({
              config:creativeWorld(next),
              title:draft.title===config.title ? next.title : draft.title,
              description:draft.description===config.description ? next.objective : draft.description,
            })}/> : assets && world && config.arena?<p>Open Arena editor in chat for map, heroes, gear and match settings.</p>:assets && world?!activeKit(draft)&&<WorldSettings spec={config} assets edit={config=>edit({config})}/>:assets ? <>
            <h2>Cover and scenery</h2>
            <p>Pick a world for your fox. The cover and the in-game background change together.</p>
            <div className="scene-options">{scenes.map((scene, i) => {
              const art = i === 0 ? undefined : i - 1
              return <button key={scene} aria-pressed={draft.art === art} onClick={() => edit({ art })}>
                <div>{activeKit(draft)?<GameArt game={{...draft,art}}/>:<SceneArt art={art} />}</div>
                {scene}{draft.art === art && <Check />}
              </button>
            })}</div>
          </> : <>
            <label>Game title<input required maxLength={60} value={draft.title}
              onChange={e => edit({ title: e.target.value })} /></label>
            {!draft.title.trim() && <p role="alert">Enter a game title to save changes.</p>}
            <label>Description<textarea aria-label="Description" maxLength={180} rows={3} value={draft.description}
              onChange={e => edit({ description: e.target.value.replace(/[\r\n\t]+/g, ' ') })} /></label>
            {badText && <p role="alert">Remove angle brackets or special formatting characters to save changes.</p>}
            {world && config.arena?<p>Use Arena editor in chat to preview gameplay changes.</p>:world?<WorldSettings spec={config} assets={false} edit={config=>edit({config})}/>:<div className="level-settings">
              {settings.map(([name, label]) => <label key={name}>{label}
                <select value={config[name]} onChange={e => {
                  const option = runnerOptions[name].find(value => String(value) === e.target.value)
                  if (option !== undefined) edit({ config: { ...config, [name]: option } })
                }}>
                  {runnerOptions[name].map(value => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>)}
            </div>}
            {draft.prompt && <details className="private-prompt">
              <summary>Original prompt · Private</summary><p dir="auto">{draft.prompt}</p>
            </details>}
          </>}
        </fieldset>
        <div className="editor-state">
          <span><Layers />Draft version {game.version}</span>
          {game.live && <span><Globe />Live release {game.live.number} · {game.live.visibility}</span>}
        </div>
      </section>
      <section className="studio-preview">
        <div className="preview-top">
          <h2><Gamepad2 />Preview</h2>
          <span>{world?(config.arena?'MOBA · '+config.arena.theme:config.creative?'Creative · '+projectFormat(config.creative):config.scene3d?.maze?'3D · Maze FPS':(config.scene3d?'3D · ':'Custom 2D · ')+(config.stages ? campaignSummary(config.stages) : config.theme)):config.durationSeconds+'s · '+(config.jumpCount === 2 ? 'Double jump' : 'Single jump')}</span>
        </div>
        <button className="preview-art" aria-label="Preview" onClick={() => play(draft)}>
          <GameArt game={draft} /><span className="primary">{playIcon}Play preview</span>
        </button>
        {world?<p>{config.instructions}</p>:<div className="preview-keys"><span><kbd>←</kbd><kbd>→</kbd> Pace</span><span><kbd>Space</kbd> Jump</span>
          {config.jumpCount === 2 && <span><kbd>Space</kbd> × 2 Double jump</span>}</div>}
      </section>
    </main></>}
    {panel === 'ai' ? <StudioAI game={game} session={ai} update={setAI} busy={busy} saveError={error}
      resetError={() => setError('')} close={close} preview={play} save={save} /> :
    panel === 'releases' ? <ReleaseHistory game={game} busy={busy} error={error} resetError={() => setError('')}
      close={close} preview={play} apply={release} /> : panel && <Modal key={panel} title={dialogs[panel]} busy={busy} close={close}>
      {panel === 'duplicate' && <>
        <p>Your new private draft is in My Games. The original game has not changed.</p>
        <a className="primary" href={'/studio/' + copy}>Open copy <ArrowUpRight /></a>
        <button onClick={close}>Keep editing original</button>
      </>}
      {panel === 'history' && <Versions current={game} busy={busy} restore={async v => { if (await save(v)) close() }} />}
      {panel === 'publish' && game.reviewPending && <>
        <p role="status">{reviewMessage}</p>
        {game.live&&<p>Your live release is unchanged.</p>}
        <button className="primary" onClick={close}>Return to draft</button>
      </>}
      {panel === 'publish' && !game.reviewPending && <>
        <div className="release-cover"><GameArt game={draft} /></div>
        <section className="release-details">
          <h3 dir="auto">{draft.title}</h3>
          <p>by {username} · Draft version {game.version}</p>
          {game.live && <p>Currently live · Release {game.live.number}</p>}
          {draft.description && <p dir="auto">{draft.description}</p>}
          {world?<p>{config.instructions} Test the controls and goal before publishing.</p>:
            <p>Tap or press Space to jump{config.jumpCount === 2 ? ' twice' : ''}.</p>}
        </section>
        {publishNew&&world&&config.creative?.format&&<Suspense fallback={null}>
          <ReleaseChecks project={config.creative} pinScope={pinKey(username,game.id)}/>
        </Suspense>}
        <fieldset className="visibility" disabled={busy}>
          <legend>Visibility</legend>
          {choices.map(([key, title, hint]) => <label key={key}>
            <input name="visibility" type="radio" aria-label={title} checked={visibility === key}
              onChange={() => setVisibility(key)} />
            <span><strong>{title}</strong><small>{hint}{key === 'public' && game.joinsAfterReview && ' A person checks each new game first. Until then your link already works.'}</small></span>
          </label>)}
        </fieldset>
        {game.review?.state === 'declined' && <p role="alert">{releaseMessage(game.review)}</p>}
        {game.live && visibility !== game.live.visibility && (visibility === 'public' && game.joinsAfterReview ?
          game.review?.state === 'listing' && <p role="status">{releaseMessage(game.review)}</p> :
          <p>This changes visibility and disables the current link. Share the new link after publishing.</p>)}
        {publishNew ? <>
          {impact === 'checking' && <p role="status">Checking saved game compatibility…</p>}
          {impact === 'unknown' && <p role="alert">Could not check compatibility. If gameplay changed, saves and personal bests will stay separate.</p>}
          {(impact === 'changed' || impact === 'compatible') && <Compatibility changed={impact === 'changed'} />}
          <ReleaseNotes notes={notes} edit={setNotes} busy={busy} />
        </> : <p>Version {game.version} is already live. Visibility changes keep the same release and notes.</p>}
        <button className="primary" disabled={busy || publishBlocked} onClick={() => void release()}>
          {busy ? 'Checking game…' : 'Publish game'}<ArrowUpRight />
        </button>
        <button disabled={busy} onClick={close}>{publishNew ? 'Keep as draft' : 'Cancel'}</button>
      </>}
      {panel === 'held' && game.review && <>
        <p role="status">{releaseMessage(game.review)}</p>
        <p>{game.live ? 'Players still see release ' + game.live.number + '. ' : ''}You can keep working on the game. Publishing a new version replaces this request.</p>
        <button className="primary" onClick={close}>Back to the game</button>
      </>}
      {panel === 'share' && <SharedLink game={game} onManage={setPanel} />}
      {(panel === 'withdraw' || panel === 'rotate') && <>
        <p>{panel === 'withdraw' ? 'Players will lose access through the link and Explore. Your draft will stay in My Games.'
          : 'The previous link will stop working. Send the replacement to anyone who should have access.'}</p>
        <button className="primary" disabled={busy} onClick={() => void release()}>{panel === 'withdraw' ? 'Unpublish' : 'Replace link'}</button>
        <button disabled={busy} onClick={() => setPanel('share')}>Cancel</button>
      </>}
      {error && <p role="alert">{error}</p>}
    </Modal>}
  </div>
}
