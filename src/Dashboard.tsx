import {tr} from './i18n/translate'
import {locale} from './i18n/language'
import {LanguageChoice} from './i18n/LanguageChoice'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowDownUp, ArrowRight, Check, ChevronRight, Cloud, Gamepad2, Globe, Heart, History, Library,
  LockKeyhole, Play, Pencil, Plus, Search, Trophy, UserRound,
} from 'lucide-react'
import { Account } from './Account'
import { Avatar } from './Avatar'
import { IdentitySettings } from './IdentitySettings'
import { PlayerAccount } from './PlayerAccount'
import { demo, worldGame } from './catalog'
import { GameArt } from './GameArt'
import { avatars, type Dashboard as DashboardData, type LibraryGame, type PlayerProfile } from './library'
import { api } from './projects'
import { playIcon } from './ui'
import { PersonalBar } from './PersonalBar'
import './dashboard.css'
import { SocialPanel } from './SocialPanel'

const pages = { '/dashboard': 'Dashboard', '/library': 'My Library', '/profile': 'My profile' }
const views = { all: 'All games', paused: 'Continue', favorites: 'Favorites', recent: 'Recent', saved: 'Cloud saves' }
type View = keyof typeof views
const date = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', year: 'numeric' })
const titleCase = (name: string) => name.charAt(0).toUpperCase() + name.slice(1)
const byline = (game: LibraryGame) => game.release.gameId.startsWith('builtin-') ? 'Jotcade' : '@' + game.creator
const browse = (view: View) => '/library?view=' + view
const play = (game: { slug: string }) => '/play/' + game.slug
const select = (games: LibraryGame[], view: View) => {
  switch (view) {
    case 'favorites': return games.filter(g => g.favorite)
    case 'paused': return games.filter(g => g.save?.status === 'paused').sort((a, b) => b.save!.updated - a.save!.updated)
    case 'recent': return games.filter(g => g.lastPlayed).sort((a, b) => b.lastPlayed! - a.lastPlayed!)
    case 'saved': return games.filter(g => g.save || g.incompatible)
    default: return games
  }
}

function Profile({ data, update }: { data: DashboardData; update: (profile: PlayerProfile) => void }) {
  const [draft, setDraft] = useState(data.profile)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const dirty = draft.avatar !== data.profile.avatar || draft.displayName !== data.profile.displayName ||
    draft.bio !== data.profile.bio
  const invalid = !draft.displayName.trim() ? 'Enter a display name.' :
    /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>]/.test(draft.displayName + draft.bio.replace(/\n/g, '')) ?
      'Remove angle brackets and special formatting characters.' : ''
  useEffect(() => {
    if (!dirty) return
    function guard(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = true }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty])
  function edit(patch: Partial<PlayerProfile>) {
    setDraft(current => ({ ...current, ...patch }))
    setSaved(false)
    setError('')
  }
  return <div className="dash-profile">
    <form className="dash-panel dash-editor" onSubmit={async event => {
      event.preventDefault()
      if (busy || !dirty || invalid) return
      setBusy(true)
      setError('')
      try {
        const result = await api<{ profile: PlayerProfile }>('/api/player/profile', { ...draft, playerId: data.player.id })
        update(result.profile)
        setDraft(result.profile)
        setSaved(true)
      } catch (e) { setError((e as Error).message) }
      finally { setBusy(false) }
    }}>
      <div className="dash-person">
        <Avatar avatar={draft.avatar} size={84} />
        <div><h2>{draft.displayName.trim() || data.player.username}</h2>
          <p>@{data.player.username} · {data.player.creator ? 'Creator' : 'Player'}</p></div>
      </div>
      <p className="dash-private"><LockKeyhole aria-hidden="true"/>Your display name, avatar and bio are private.
        {data.player.creator && ' Players see your username on published games.'}</p>
      <fieldset className="dash-avatar-grid" disabled={busy}>
        <legend>Choose an avatar</legend>
        {avatars.map((name, i) => <label key={name}>
          <input type="radio" name="avatar" aria-label={titleCase(name)} value={i} checked={draft.avatar === i}
            onChange={() => edit({ avatar: i })}/>
          <Avatar avatar={i} size={54}/>{titleCase(name)}{draft.avatar === i && <Check className="dash-checked" aria-hidden="true"/>}
        </label>)}
      </fieldset>
      <label className="dash-field">Display name
        <input aria-label="Display name" required maxLength={40} value={draft.displayName} disabled={busy}
          onChange={e => edit({ displayName: e.target.value })}/>
      </label>
      <label className="dash-field">Bio <small>{draft.bio.length}/160</small>
        <textarea aria-label="Bio" rows={4} maxLength={160} disabled={busy} value={draft.bio}
          placeholder="What do you love to play?" onChange={e => edit({ bio: e.target.value })}/>
      </label>
      {(error || invalid) && <p role="alert">{error || invalid}</p>}
      {saved && <p role="status"><Check aria-hidden="true"/> Profile saved.</p>}
      <LanguageChoice/>
      <div className="dash-actions">
        <button className="primary" disabled={busy || !!invalid || !dirty}>{busy ? 'Saving…' : 'Save profile'}</button>
        <button type="button" className="outline" disabled={busy || !dirty} onClick={() => edit(data.profile)}>Discard</button>
        {dirty && !busy && <span className="dash-dirty" role="status">Unsaved changes</span>}
      </div>
    </form>
    <div className="dash-side">
      <section className="dash-panel dash-identities"><IdentitySettings/></section>
      <section className="dash-panel">
        <h2>Account</h2>
        <p>{data.player.creator ? 'Manage your session on this device.' : 'Log out on this device or delete your player account.'}</p>
        <PlayerAccount player={{ ...data.player, avatar: data.profile.avatar }}/>
      </section>
    </div>
  </div>
}

function pauseSummary(game:LibraryGame,percent:number) {
  if(!worldGame(game.config))return percent+'% complete'
  const count=game.config.stages?.length
  return count ? 'Stage '+(1+Math.round(count*percent/100))+' of '+count : 'Paused'
}

function Featured({ data }: { data: DashboardData }) {
  const game = select(data.library, 'paused')[0] ?? select(data.library, 'recent')[0]
  const save = game?.save
  const resume = save?.status === 'paused'
  return <section className="dash-feature">
    <div className="dash-feature-art"><GameArt game={game}/></div>
    <div className="dash-feature-info">
      <span><Play aria-hidden="true" fill="currentColor"/>{resume ? 'Continue playing' : game ? 'Last played' : 'Try your first game'}</span>
      <h2>{game?.title ?? demo.title}</h2>
      {resume ? <>
        <p>{pauseSummary(game,save.percent)} · Score {save.score.toLocaleString()}</p>
        {(!worldGame(game.config) || game.config.stages) && <progress aria-label="Saved progress" value={save.percent} max={100}/>}
      </> : game?.incompatible ? <p>The course changed. Your earlier save is kept separately.</p> :
        <p>{game ? 'by ' + byline(game) : demo.description}</p>}
      <a className="primary" href={play(game ?? demo)}>{playIcon}{resume ? 'Continue' : game ? 'Play again' : 'Play now'}</a>
    </div>
  </section>
}

function PersonalSummary({ data }: { data: DashboardData }) {
  const { profile, stats, player } = data
  return <section className="dash-panel dash-summary">
    <div className="dash-person">
      <Avatar avatar={profile.avatar} size={66}/>
      <div><h2 dir="auto">{profile.displayName}</h2><p>@{player.username} · {player.creator ? 'Creator' : 'Player'}</p></div>
      <a className="icon" href="/profile" aria-label="Edit profile" title="Edit profile"><Pencil/></a>
    </div>
    {profile.bio && <p className="dash-bio" dir="auto">{profile.bio}</p>}
    <div className="dash-stats">
      <a href={browse('saved')}><Cloud/>Cloud saves<strong>{stats.saved}</strong><ChevronRight/></a>
      <a href={browse('favorites')}><Heart/>Favorites<strong>{stats.favorites}</strong><ChevronRight/></a>
      <div><Trophy/>Personal best<strong>{stats.best.toLocaleString()}</strong></div>
    </div>
  </section>
}

type Actions = { favorite: (game: LibraryGame) => void; pending: boolean }

function Cards({ games, actions, showcase = false, summary = false }: {
  games: LibraryGame[]; actions: Actions; showcase?: boolean; summary?: boolean
}) {
  return <div className="dash-cards">
    {games.map(game => {
      const { save, favorite, release } = game
      const paused = save?.status === 'paused'
      const action = showcase ? 'View game' : paused ? 'Continue' : game.lastPlayed ? 'Play again' : 'Play'
      return <article className="dash-card" key={release.gameId}>
        <a href={play(game)} className="dash-tile">
          <div className="dash-art"><GameArt game={game}/></div>
          <h3 dir="auto">{game.title}</h3>
          <p>by {byline(game)} · Release {release.number}</p>
        </a>
        {showcase ? <p>{game.plays.toLocaleString()} {game.plays === 1 ? 'play' : 'plays'}
          {game.published && ' · ' + date.format(game.published)}</p> : <>
          <button className="dash-heart" aria-label={favorite ? 'Remove from favorites' : 'Add to favorites'}
            title={favorite ? 'Remove from favorites' : 'Add to favorites'} aria-pressed={favorite}
            disabled={actions.pending} onClick={() => actions.favorite(game)}>
            <Heart fill={favorite ? 'currentColor' : 'none'}/>
          </button>
          {!summary && (save ? <div className="dash-save">
            <strong>{paused ? worldGame(game.config)?pauseSummary(game,save.percent):'Paused · ' + save.percent + '%' : save.status === 'won' ? 'Won' : 'Run ended'}</strong>
            {paused && !worldGame(game.config) && <progress aria-label="Saved progress" value={save.percent} max={100}/>}
            <p>Score {save.score.toLocaleString()} · Best {save.best.toLocaleString()}</p>
            <p className="dash-synced"><Cloud aria-hidden="true"/>Saved {date.format(save.updated)}</p>
          </div> : game.incompatible ? <p>New course. Earlier progress is kept separately.</p> :
            game.lastPlayed ? <p>Played {date.format(game.lastPlayed)}</p> : worldGame(game.config)?<p dir="auto">{game.description}</p>:<p>{game.config.durationSeconds}s · {game.config.speed} pace</p>)}
        </>}
        {!summary && <a className="dash-play" href={play(game)}>{playIcon}{action}</a>}
      </article>
    })}
  </div>
}

function Overview({ data, actions }: { data: DashboardData; actions: Actions }) {
  const recent = select(data.library, 'recent')
  const favorites = select(data.library, 'favorites')
  return <>
    <div className="dash-overview"><Featured data={data}/><PersonalSummary data={data}/></div>
    <SocialPanel playerId={data.player.id}/>
    <section className="dash-section">
      <div className="dash-row"><h2>Recent activity</h2>
        {recent.length > 0 && <a href={browse('recent')}>All activity <ArrowRight/></a>}
      </div>
      {recent.length ? <div className="dash-recent">
        {recent.slice(0, 4).map(game => {
          const { save } = game
          const result = save?.status === 'paused' ? 'Paused at ' + save.percent + '%' :
            save?.status === 'won' ? 'Won' : save ? 'Run ended' : 'Played'
          return <a href={play(game)} key={game.release.gameId}>
            <div className="dash-art"><GameArt game={game}/></div>
            <div><h3 dir="auto">{game.title}</h3>
              <p>{result}{save && ' · Score ' + save.score.toLocaleString()} · {date.format(game.lastPlayed!)}</p>
            </div>
            <ChevronRight />
          </a>
        })}
      </div> :
        <div className="dash-empty">
          <History/><div><h3>Your play history starts here</h3>
            <p>Play a round to see your results. You can resume paused games from My Library.</p></div>
          <a className="outline" href="/explore">Explore games</a>
        </div>}
    </section>
    {favorites.length > 0 && <section className="dash-section">
      <div className="dash-row"><h2>Favorites</h2><a href={browse('favorites')}>View all <ArrowRight/></a></div>
      <Cards games={favorites.slice(0, 4)} actions={actions} summary/>
    </section>}
    {data.player.creator && <section className="dash-section">
      <div className="dash-row"><h2>My public games</h2><a href="/my-games">Manage games <ArrowRight/></a></div>
      <p>{data.stats.created} {data.stats.created === 1 ? 'project' : 'projects'} · {data.stats.published} public ·
        {' ' + data.stats.plays.toLocaleString()} total {data.stats.plays === 1 ? 'play' : 'plays'} across all games</p>
      {data.showcase.length ? <Cards games={data.showcase} actions={actions} showcase/> :
        <div className="dash-empty"><Globe/><div><h3>No public games yet</h3>
          <p>Publish a game as Public in Studio to show it here. Drafts and unlisted releases stay in My Games.</p></div>
          <a className="outline" href="/studio/new"><Plus/>Open Studio</a></div>}
    </section>}
  </>
}

function MyLibrary({ data, actions }: { data: DashboardData; actions: Actions }) {
  const [view, setView] = useState<View>(() => {
    const initial = new URLSearchParams(location.search).get('view')
    return initial && Object.hasOwn(views, initial) ? initial as View : 'all'
  })
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState('default')
  const needle = query.toLowerCase().trim()
  const games = select(data.library, view).filter(g => (g.title + ' ' + byline(g)).toLowerCase().includes(needle))
  if (order === 'title') games.sort((a,b) => a.title.localeCompare(b.title))
  if (order === 'score') games.sort((a,b) => (b.save?.best ?? 0) - (a.save?.best ?? 0))
  if (order === 'played') games.sort((a,b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0))
  const hints = {
    all: 'Your library is private. Sync a local save from the game to see it here.',
    favorites: 'Tap a filled heart to remove that game from your favorites.',
    paused: 'Choose Continue to pick up from your last cloud save.',
    recent: 'Games you’ve played while signed in.',
    saved: 'Sign in on another device to access these saves and best scores.',
  }
  const empty = {
    all: 'Play a game or tap its heart to add it to your library.',
    favorites: 'Tap the heart on a game to save it here.',
    paused: 'Pause a game while signed in to continue on another device.',
    recent: 'Games you play while signed in appear here.',
    saved: 'Play while signed in to save a run and keep your personal best.',
  }
  return <>
    <div className="dash-filters" role="group" aria-label="Filter games">
      {(Object.keys(views) as View[]).map(key => <button key={key} aria-pressed={view === key}
        onClick={() => { setView(key); history.replaceState(null, '', browse(key)) }}>
        {views[key]}<span aria-hidden="true">{select(data.library,key).length}</span>
      </button>)}
    </div>
    <div className="dash-row dash-tools">
      <label className="dash-search"><Search aria-hidden="true"/><input type="search" aria-label="Search games"
        placeholder="Title or creator" value={query} onChange={e => setQuery(e.target.value)}/></label>
      <label className="dash-sort"><ArrowDownUp aria-hidden="true"/>
        <select aria-label="Sort games" value={order} onChange={e => setOrder(e.target.value)}>
          <option value="default">Default order</option>
          <option value="played">Recently played</option>
          <option value="title">Title A–Z</option>
          <option value="score">Best score</option>
        </select>
      </label>
    </div>
    <div className="dash-row dash-results">
      <span role="status">{games.length} {games.length===1?'game':'games'}</span>
      {games.length > 0 && <p className="dash-private">{view==='all' && <LockKeyhole aria-hidden="true"/>}{hints[view]}</p>}
    </div>
    {games.length ? <Cards games={games} actions={actions}/> :
      <div className="dash-empty">
        <Library/><div><h2>{needle ? 'No matching games' : 'Nothing here yet'}</h2>
          <p>{needle ? 'Try a different title, creator or filter.' : empty[view]}</p></div>
        {needle ? <button className="outline" onClick={() => setQuery('')}>Clear search</button> :
          <a href="/explore" className="outline">Explore games</a>}
      </div>}
  </>
}

export default function Dashboard({ signInError = '' }: { signInError?: string }) {
  const path = location.pathname.replace(/\/$/, '') as keyof typeof pages
  const [data, setData] = useState<DashboardData | null>()
  const [auth, setAuth] = useState<'Log in' | 'Sign up'>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const busy = useRef(false)
  useEffect(() => {
    document.title = tr(pages[path]) + ' • Jotcade'
    if (signInError) history.replaceState(null, '', path)
    let active = true
    async function load() {
      const session = await api<{ player: DashboardData['player'] | null }>('/api/player/session')
      if (!active) return
      if (!session.player) { setData(null); if (!signInError) setAuth('Log in'); return }
      const result = await api<DashboardData>('/api/player/dashboard')
      if (active) setData(result)
    }
    void load().catch(e => { if (active) setError(e.message) })
    return () => { active = false }
  }, [path, signInError])

  async function favorite(game: LibraryGame) {
    if (!data || busy.current) return
    busy.current = true
    setPending(true)
    setError('')
    try {
      await api('/api/player/favorite', { slug: game.slug, favorite: !game.favorite, playerId: data.player.id })
      setData(await api<DashboardData>('/api/player/dashboard'))
    } catch (e) { setError((e as Error).message) }
    finally { busy.current = false; setPending(false) }
  }

  return <div className="page dash">
    <PersonalBar path={path} creator={data?.player.creator} name={data?.profile.displayName} avatar={data?.profile.avatar}/>
    <main className="personal-content">
      <div className="personal-title">
        <div>
          <h1>{pages[path]}</h1>
          {data && <p>{path==='/profile' ? 'Personalize your account and manage how you sign in.' :
            path==='/library' ? 'Resume a game, check your scores or find a favorite.' :
            data.player.creator ? 'Jump back into a game or start a new project in Studio.' :
              'Continue playing and keep track of your scores.'}</p>}
        </div>
        {path==='/library' && data && <a href="/explore" className="outline"><Gamepad2/>Find games</a>}
        {path === '/dashboard' && data && (data.player.creator ?
          <a className="primary" href="/studio/new"><Plus/>Create game</a> :
          <a className="outline" href="/explore"><Gamepad2/>Find games</a>)}
      </div>
      {signInError && <p role="alert" className="dash-error">{signInError}</p>}
      {error && <div role="alert" className="dash-error">{error}<button className="outline" onClick={() => location.reload()}>Reload</button></div>}
      {data === undefined ? (!error && <p role="status">Loading your account…</p>) :
        data === null ? <div className="dash-empty">
          <UserRound/><div><h2>Keep your games together</h2><p>Sign in to access your favorites and cloud saves.</p></div>
          <button className="primary" onClick={() => setAuth('Log in')}>Log in</button>
          <button className="outline" onClick={() => setAuth('Sign up')}><Gamepad2/>Sign up</button>
          {auth && <Account player initial={auth} close={() => setAuth(undefined)} done={() => location.reload()}/>}
        </div> :
        path === '/profile' ? <Profile data={data} update={profile => setData({ ...data, profile })}/> :
        path === '/library' ? <MyLibrary data={data} actions={{ favorite, pending }}/> :
        <Overview data={data} actions={{ favorite, pending }}/>}
    </main>
  </div>
}
