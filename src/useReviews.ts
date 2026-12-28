import { useCallback, useEffect, useRef, useState } from 'react'
import { worldGame, type Game } from './catalog'
import type { Checkpoint } from './game/checkpoint'
import { TICK_RATE } from './game/engine'
import { FRAME_RATE } from './game2d/rules'
import { api, hosted, type ReleaseIdentity } from './projects'
import type { ReviewEntry, ReviewPage } from './reviewTypes'

export type ReviewDraft = { stars: number; text: string }
export type ReviewDialog =
  | { action: 'save'; entry?: ReviewEntry; initial?: ReviewDraft }
  | { action: 'delete' | 'report'; entry: ReviewEntry }
  | { action: 'login'; initial?: ReviewDraft }

// Only the guest's explicit hand-off to sign-in persists a draft. The browser
// proof is an HttpOnly cookie and the in-game ticket never goes into storage.
function readDraft(key: string): ReviewDraft | undefined {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (data && Number.isInteger(data.stars) && data.stars >= 1 && data.stars <= 5 &&
      typeof data.text === 'string' && data.text.length <= 500 && data.expires > Date.now()) {
      return { stars: data.stars, text: data.text }
    }
    if (data) sessionStorage.removeItem(key)
  } catch { /* The initial visit requires no storage. */ }
}

function clearDraft(key: string) {
  try { sessionStorage.removeItem(key) } catch { /* Optional storage. */ }
}

export function scrollToReviews() {
  requestAnimationFrame(() => document.getElementById('reviews')?.scrollIntoView({ block: 'start' }))
}

type Result = { eligibleRelease: number | null; guest: boolean }
export function useReviews(game: Game, release?: ReleaseIdentity) {
  const endpoint = hosted && !game.preview && release && !game.slug.startsWith('u/') ? '/api/reviews/' + game.slug : ''
  const gameId = release?.gameId
  const rate = worldGame(game.config) ? FRAME_RATE : TICK_RATE
  const key = 'jotcade.review.' + gameId
  const [page, setPage] = useState<ReviewPage>()
  const [dialog, setDialog] = useState<ReviewDialog>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [checking, setChecking] = useState(false)
  const [draft, setDraft] = useState<ReviewDraft>()
  const pending = useRef(0)
  const restored = useRef(false)
  const sending = useRef(false)
  const signingIn = useRef(false)
  const canRate = useRef(true)
  const [hint,showHint]=useState(false)
  const [measure,consent]=useState(()=>{
    try{return !!game.creator&&!!localStorage.getItem('jotcade.sample.'+gameId)}catch{return false}
  })
  const visitor=useRef('')
  const optIn=(enabled:boolean)=>{
    try{
      const k='jotcade.sample.'+gameId
      if(enabled)localStorage.setItem(k,JSON.stringify({token:crypto.randomUUID(),until:Date.now()+30*86400000}))
      else localStorage.removeItem(k)
      consent(enabled)
    }catch{consent(false)}
  }
  useEffect(()=>{
    visitor.current=''
    if(!measure)return
    try{
      const item=JSON.parse(localStorage.getItem('jotcade.sample.'+gameId)??'null')
      if(item?.until>Date.now())visitor.current=item.token
      else optIn(false)
    }catch{consent(false)}
  },[gameId,measure])
  const activeTicket=useRef('')
  useEffect(()=>{if(hint){const timer=setTimeout(()=>showHint(false),5000);return ()=>clearTimeout(timer)}},[hint])

  const refresh = useCallback(async () => {
    if (!endpoint || sending.current) return
    const id = ++pending.current
    try {
      let next = await api<ReviewPage>(endpoint)
      if (id !== pending.current) return
      // Email verification can finish in a second tab. Re-open this game with
      // the new player and progress, just as after a password or Google login.
      if (signingIn.current && next.username) {
        location.reload()
        return
      }
      if (next.username && next.guest && !next.owner && !next.hidden) {
        try {
          await api(endpoint + '/claim', { gameId })
        } catch {
          if (id !== pending.current) return
          setNotice('Could not verify your guest run. Finish another round to rate this game.')
        }
        next = await api<ReviewPage>(endpoint)
      }
      if (id !== pending.current) return
      if (next.gameId !== gameId) throw Object.assign(new Error('This game has changed. Reload to continue.'), {status:404})
      canRate.current = !next.owner && !next.hidden
      setPage(next)
      setError('')
      if (!restored.current) {
        restored.current = true
        const saved = readDraft(key)
        if (saved && !next.owner && !next.hidden) {
          setDraft(saved)
          if (next.username) {
            clearDraft(key)
            if (next.mine) {
              setDialog({ action: 'save', entry: next.mine })
            } else if (next.eligibleRelease) {
              setDialog({ action: 'save', initial: saved })
            } else {
              setNotice('Your draft is here. Finish another round to post it.')
              scrollToReviews()
            }
          }
        } else if (saved) clearDraft(key)
      }
    } catch (e) {
      if (id !== pending.current) return
      if ((e as {status?:number}).status === 404) {
        setPage(undefined)
        setDialog(undefined)
      }
      setError((e as Error).message)
    }
  }, [endpoint, gameId, key])

  useEffect(() => {
    if (!endpoint) return
    const visible = () => { if (!document.hidden) void refresh() }
    void refresh().then(() => { if (location.hash === '#reviews') scrollToReviews() })
    document.addEventListener('visibilitychange', visible)
    return () => {
      pending.current++
      document.removeEventListener('visibilitychange', visible)
    }
  }, [endpoint, refresh])

  // Start asynchronously when the scene is actually ready. Neither slow
  // requests nor a rejected proof delay play, replay, or saving a checkpoint.
  const beginReview = useCallback((round: string) => {
    if (!endpoint || !release || !canRate.current || (navigator.webdriver && location.hostname !== '127.0.0.1')) return
    setNotice('')
    const identity = { round, gameId: release.gameId, release: release.number }
    activeTicket.current=round
    showHint(false)
    const search=new URLSearchParams(location.search)
    const ref=search.get('via')??''
    const channel=search.has('beat')?'challenge':['discord','tiktok','youtube','newsletter','community'].includes(ref)?ref:'direct'
    let received = 0
    const start = api<{ticket:string;hint?:boolean}>(endpoint + '/start', {...identity,visitor:visitor.current,channel,
      device:matchMedia('(pointer:coarse)').matches?'touch':'desktop'}).then(r=>{
      received = performance.now()
      if(r.hint&&activeTicket.current===round)showHint(true)
      return r
    }).catch(() => null)
    return async (checkpoint: Checkpoint) => {
      if(activeTicket.current===round){activeTicket.current='';showHint(false)}
      setChecking(true)
      try {
        const proof = await start
        if (!proof) throw new Error()
        // The server times the round from when /start reached it and allows one
        // second of jitter. After a slow start, wait until the round is old enough.
        const wait = checkpoint.tick * 1000 / rate - 950 - (performance.now() - received)
        if (wait > 0) await new Promise(done => setTimeout(done, Math.ceil(wait)))
        await api<Result>(endpoint + '/finish', { ...identity, ticket: proof.ticket, checkpoint })
      } catch {
        if (canRate.current) setNotice('Could not verify that round for ratings. Try again after your next run.')
      }
      await refresh()
      setChecking(false)
    }
  }, [endpoint, rate, refresh, release])

  function signIn(initial?: ReviewDraft) {
    if (initial) {
      try {
        sessionStorage.setItem(key, JSON.stringify({ ...initial, expires: Date.now() + 3600000 }))
        if (!readDraft(key)) return false
      } catch { return false }
      setDraft(initial)
    }
    signingIn.current = true
    setDialog({ action: 'login', initial })
    return true
  }

  function close() {
    signingIn.current = false
    if (dialog?.action === 'login' && dialog.initial) {
      setDialog({ action: 'save', initial: dialog.initial })
      return
    }
    setDialog(undefined)
  }

  async function submit(payload: object, message: string) {
    if (sending.current) return
    sending.current = true
    pending.current++
    try {
      const updated = await api<ReviewPage>(endpoint, { ...payload, gameId, username:page?.username })
      canRate.current = !updated.owner && !updated.hidden
      setPage(updated)
      setNotice(message)
      setError('')
      setDialog(undefined)
      if (dialog?.action === 'save' || dialog?.action === 'delete') {
        clearDraft(key)
        setDraft(undefined)
      }
      scrollToReviews()
    } catch (e) {
      const status = (e as {status?:number}).status
      if (status === 404) {
        setPage(undefined)
        setDialog(undefined)
        setError((e as Error).message)
      } else if (status === 409 || status === 403 || status === 401) {
        sending.current = false
        await refresh()
      }
      throw e
    } finally { sending.current = false }
  }

  return { enabled: !!endpoint, page, checking, dialog, error, notice, draft, beginReview, refresh, submit, hint, measure, optIn,
    open: setDialog, close, signIn }
}
