import { History, RefreshCw, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { hosted, platformName } from './deploymentTarget'
import { getReleases, type Release } from './releases'

const environment = hosted ? platformName : import.meta.env.DEV ? 'Local' : 'Production'
const builtAt = import.meta.env.JOTCADE_BUILT_AT

function timestamp(release: Release) {
  return new Date(release.date).toISOString().slice(0, 19).replace('T', ' ')
}

export function AppVersion() {
  const button = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const notes = useRef<HTMLElement>(null)
  const lastRequest = useRef(0)
  const loading = useRef(false)
  const [releases, setReleases] = useState<Release[]>()
  const [unavailable, setUnavailable] = useState(false)
  const latest = releases?.[0]
  const siteBuild = releases?.find(release => release.target === 'site')?.buildTime
  const needsRefresh = siteBuild && siteBuild > builtAt
  const installed = needsRefresh
    ? releases?.find(r => r.target === 'site' && r.buildTime === builtAt)
    : latest

  const refresh = useCallback(async (force = false) => {
    if (loading.current || (!force && Date.now() - lastRequest.current < 60_000)) return
    loading.current = true
    lastRequest.current = Date.now()
    try {
      const history = await getReleases()
      if (history.length) setReleases(history)
      setUnavailable(!history.length)
    } catch {
      setUnavailable(true)
    } finally {
      loading.current = false
    }
  }, [])

  useEffect(() => {
    void refresh()
    const onFocus = () => { void refresh() }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refresh])

  useEffect(()=>{
    const badge=button.current!
    let frame=0
    const measure=()=>{
      frame=0
      if(badge.matches(':focus-visible')&&badge.dataset.dock!=='clear')return
      if(window.innerWidth>1040||!badge.offsetWidth||badge.matches(':focus-visible')){
        badge.style.removeProperty('--release-lift')
        delete badge.dataset.dock
        return
      }
      const box=badge.getBoundingClientRect()
      // Measure from the natural bottom edge even if the previous frame was
      // raised. On a two-action card both bottom corners can be occupied.
      const prior=parseFloat(badge.style.getPropertyValue('--release-lift'))||0
      const bottom=box.bottom+prior
      function reserved(x:number,lift:number){
        const y=bottom-lift-box.height/2
        for(const dx of [6,box.width/2,box.width-6]){
          for(const el of document.elementsFromPoint(x+dx,y)){
            const control=el.closest('button,a[href],select,input,textarea,summary,[role="button"],canvas')
            if(!control||badge.contains(control))continue
            const rect=control.getBoundingClientRect()
            // A stretched link's ::after covers its card, well beyond the
            // visible button. Only reserve the actual control under this point.
            if(x+dx<rect.left||x+dx>rect.right||y<rect.top||y>rect.bottom)continue
            if(rect.height<94||rect.width<140||control.matches('canvas'))return Math.ceil(bottom-rect.top+5)
          }
        }
        return 0
      }
      const gap=badge.dataset.dock==='left'?box.left:window.innerWidth-box.right
      const right=window.innerWidth-gap-box.width
      let lift=0,side='clear'
      for(let i=0;i<3;i++){
        const a=reserved(right,lift)
        if(!a){side='right';break}
        const b=reserved(gap,lift)
        if(!b){side='left';break}
        // Limit motion on scroll. Keep canvas and virtual controls clear.
        const next=Math.min(a,b)
        if(next<=lift||next>Math.min(100,window.innerHeight*.18))break
        lift=next
      }
      if(side==='clear')lift=0
      if(prior!==lift)badge.style.setProperty('--release-lift',lift+'px')
      if(side!==badge.dataset.dock)badge.dataset.dock=side
    }
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(measure)}
    const observe=new ResizeObserver(schedule)
    observe.observe(document.body)
    observe.observe(badge)
    window.addEventListener('scroll',schedule,{passive:true})
    window.addEventListener('resize',schedule)
    badge.addEventListener('blur',schedule)
    return ()=>{
      observe.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll',schedule)
      window.removeEventListener('resize',schedule)
      badge.removeEventListener('blur',schedule)
    }
  },[])

  return <>
    <button type="button" className="app-version" data-testid="app-version" data-version={installed?.version} ref={button}
      aria-haspopup="dialog" title={needsRefresh ? 'A new site build is available. View release history' : 'View release history'}
      onClick={() => {
        dialog.current?.showModal()
        notes.current?.scrollTo(0, 0)
        void refresh(true)
      }}>
      <b>{environment}</b> {installed ? 'v'+installed.version : unavailable || needsRefresh ? 'Version' : 'Loading…'}{' '}
      <span>{installed ? timestamp(installed) : builtAt} UTC</span>
      {needsRefresh ? <RefreshCw aria-label="New build available" /> : <History aria-hidden="true" />}
    </button>
    <dialog ref={dialog} className="release-history" data-testid="release-history" aria-labelledby="release-title"
      onClose={() => button.current?.focus({ preventScroll: true })}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
      <header>
        <History aria-hidden="true" />
        <div>
          <p>Jotcade · {environment}</p>
          <h2 id="release-title">Release history</h2>
        </div>
        <button type="button" className="icon" aria-label="Close" onClick={() => dialog.current?.close()}>
          <X aria-hidden="true" />
        </button>
      </header>
      <section ref={notes} className="app-release-notes" aria-label="Release notes" tabIndex={0}>
        {needsRefresh && <p role="status">A newer site build is available. Save your work, then refresh this tab to use it.</p>}
        {unavailable ? <p role="status">{latest
          ? 'Unable to check for updates. Showing the last available releases.'
          : 'Release notes are unavailable. Reopen this window to try again.'}</p>
          : !latest && <p role="status">Loading release notes…</p>}
        {releases?.map((release, index) =>
          <article key={release.version} data-testid="release" data-version={release.version}>
            <h3>v{release.version} {index === 0 && <span>Latest</span>}</h3>
            <p>{release.target === 'ai' ? 'AI' : 'Site'} · <time dateTime={release.date}>{timestamp(release)} UTC</time></p>
            <ul>{release.changes.map(change => <li key={change}>{change}</li>)}</ul>
          </article>
        )}
      </section>
      <footer>Site build in this tab <span>{builtAt} UTC</span></footer>
    </dialog>
  </>
}
