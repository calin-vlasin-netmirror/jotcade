import {locale} from './i18n/language'
import { useRef, useState } from 'react'
import { ArrowUp, ChevronDown, Flag, MessageSquare, Pencil, Star, Trash2 } from 'lucide-react'
import { Account } from './Account'
import { GameIssue } from './GameIssue'
import {Discussion} from './Discussion'
import { Rating } from './Rating'
import { Modal } from './ui'
import { GameArt } from './GameArt'
import type { Game } from './catalog'
import type { ReviewEntry } from './reviewTypes'
import type { useReviews, ReviewDialog } from './useReviews'
import './reviews.css'

type ReviewsState = ReturnType<typeof useReviews>
type Dialog = Exclude<ReviewDialog, { action: 'login' }>

function RateButton({ reviews }: { reviews: ReviewsState }) {
  return <button className="review-rate" onClick={() => reviews.open({ action: 'save', initial: reviews.draft })}>
    <Star aria-hidden="true"/>Rate this game
  </button>
}

export function ReviewShortcut({ reviews, finished }: { reviews: ReviewsState; finished?: boolean }) {
  const { enabled, page, checking } = reviews
  if (!enabled || !page) return null
  if (finished && !page.mine && !page.owner && !page.hidden) {
    if (page.eligibleRelease) return <RateButton reviews={reviews}/>
    if (checking) return <small>Checking your round…</small>
  }
  return <a href="#reviews" className="review-shortcut" title="Read player reviews">
    <Rating summary={page.summary}/><ChevronDown aria-hidden="true"/>
  </a>
}

function StarPicker({ stars, change, disabled }: { stars: number; change: (value: number) => void; disabled: boolean }) {
  const [hover, setHover] = useState(0)
  const shown = hover || stars
  return <fieldset className="review-stars" disabled={disabled}>
    <legend>Star rating</legend>
    <div onPointerLeave={() => setHover(0)} onKeyDown={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map(value => <label key={value} className={shown >= value ? 'filled' : ''}
        onPointerEnter={e => { if (!disabled && e.pointerType === 'mouse') setHover(value) }}>
        <input type="radio" name="stars" aria-label={value + (value === 1 ? ' star' : ' stars')} value={value}
          checked={stars === value} onChange={() => change(value)} required/>
        <Star aria-hidden="true" fill={shown >= value ? 'currentColor' : 'none'}/>
      </label>)}
    </div>
    <p aria-live="polite">{stars ? stars + ' out of 5' : 'Select a rating'}</p>
  </fieldset>
}

function ReviewForm({ game, reviews, dialog }: { game: Game; reviews: ReviewsState; dialog: Dialog }) {
  const { action, entry } = dialog
  const { page, close, signIn, draft } = reviews
  const initial = action === 'save' && dialog.initial || entry
  const [stars, setStars] = useState(initial?.stars ?? 0)
  const [text, setText] = useState(initial?.text ?? '')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const last = useRef<{ requestId:string; body:string } | null>(null)
  const username = useRef(page?.username).current
  const stale = username !== page?.username || (action !== 'report' &&
    (page?.mine?.id !== entry?.id || page?.mine?.revision !== entry?.revision))
  const disabled = stale || (action === 'save' && (page?.hidden || page?.owner || (!entry && !page?.eligibleRelease)))
  const title = action === 'delete' ? 'Delete review?' : action === 'report' ? 'Report review' : entry ? 'Edit review' : 'Rate this game'
  const button = action === 'delete' ? 'Delete review' : action === 'report' ? 'Send report' : !username ? 'Sign in to post' :
    entry ? 'Save changes' : 'Post review'
  return <Modal title={title} close={close} busy={busy}>
    <form className="review-form" onSubmit={async event => {
      event.preventDefault()
      if (busy || disabled) return
      if (!username) {
        if (!signIn({ stars, text })) setError('Your browser can’t keep this draft during sign-in. Copy your review before leaving.')
        return
      }
      const payload = { action, ...(entry && { id: entry.id, revision: entry.revision }),
        ...(action === 'save' && { stars, text }), ...(action === 'report' && { reason }) }
      const body = JSON.stringify(payload)
      if (last.current?.body !== body) last.current = { body, requestId: crypto.randomUUID() }
      setBusy(true)
      setError('')
      try {
        await reviews.submit({ ...payload, requestId: last.current.requestId },
          action === 'delete' ? 'Review deleted.' : action === 'report' ? 'Report sent. Thanks for letting us know.' :
            entry ? 'Review updated.' : 'Review posted.')
      } catch (e) { setError((e as Error).message) }
      finally { setBusy(false) }
    }}>
      {action === 'save' ? <>
        <div className="review-game">
          <div aria-hidden="true"><GameArt game={game}/></div><strong dir="auto">{game.title}</strong>
        </div>
        {entry && draft && <p>
          You already reviewed this game.{' '}
          <button className="review-draft" type="button" disabled={busy || disabled}
            onClick={() => { setText(draft.text); setStars(draft.stars) }}>Use my guest draft</button>
        </p>}
        <StarPicker stars={stars} change={setStars} disabled={busy || !!disabled}/>
        <div className="review-field">
          <label htmlFor="review-text">Review (optional)</label>
          <textarea id="review-text" rows={4} maxLength={500} placeholder="What did you enjoy? What could be better?"
            value={text} onChange={e => setText(e.target.value)} aria-describedby="review-remaining" disabled={busy}/>
          <small id="review-remaining">{500 - text.length} characters left</small>
        </div>
        {username ? <p>Posting publicly as <strong>@{username}</strong></p> :
          <p>Sign in to publish. Your draft stays in this tab.</p>}
      </> : action === 'delete' ? <>
        <p>Your rating and review for <strong dir="auto">{game.title}</strong> will be removed. This can’t be undone.</p>
      </> : <fieldset className="review-reasons" disabled={busy || !!disabled}>
        <legend>Why are you reporting this review?</legend>
        {['Spam', 'Harassment', 'Other'].map(label => <label key={label}>
          <input type="radio" name="reason" required value={label.toLowerCase()}
            checked={reason === label.toLowerCase()} onChange={e => setReason(e.target.value)}/>
          {label}
        </label>)}
      </fieldset>}
      {(error || disabled) && <p role="alert">{error || (stale ? 'The account or review changed. Close this form and check the latest review.' :
        'This review can’t be posted right now.')}</p>}
      <button className={'primary' + (action === 'delete' ? ' review-delete' : '')}
        disabled={busy || disabled || (action === 'save' && !stars) || (action === 'report' && !reason)}>
        {busy ? 'Please wait…' : button}
      </button>
      <button type="button" className="review-cancel" disabled={busy} onClick={close}>Cancel</button>
    </form>
  </Modal>
}

function ReviewRow({ entry, reviews }: { entry: ReviewEntry; reviews: ReviewsState }) {
  const { page, open } = reviews
  const mine = page?.mine?.id === entry.id
  const hidden = mine && page?.hidden
  const date = new Date(entry.updated)
  return <article className="review-row">
    <div className={'review-avatar tone-' + (entry.author.charCodeAt(0) % 4)} aria-hidden="true">
      {entry.author.charAt(0).toUpperCase()}
    </div>
    <div>
      <div className="review-author"><strong>@{entry.author}</strong>{mine && <span>You</span>}</div>
      <div className="review-meta">
        <strong><Star aria-hidden="true" fill="currentColor"/>{entry.stars}/5</strong>
        <time dateTime={date.toISOString()}>{date.toLocaleDateString(locale, { month:'short', day:'numeric', year:'numeric' })}</time>
        <span>Release {entry.release}</span>
      </div>
      {hidden ? <p className="review-muted">Hidden by moderation. Only you and moderators can see this rating.</p> :
        entry.text && <p className="review-copy" dir="auto">{entry.text}</p>}
      <div className="review-controls">
        {mine ? <>
          {!hidden && <button onClick={() => open({ action:'save', entry })}><Pencil aria-hidden="true"/>Edit</button>}
          <button onClick={() => open({ action:'delete', entry })}><Trash2 aria-hidden="true"/>Delete</button>
        </> : entry.reported ? <span><Flag aria-hidden="true"/>Reported</span> :
          <button onClick={() => page?.username ? open({ action:'report', entry }) : reviews.signIn()}>
            <Flag aria-hidden="true"/>Report
          </button>}
      </div>
    </div>
  </article>
}

export function Reviews({ game, reviews, finished = false }: { game: Game; reviews: ReviewsState; finished?: boolean }) {
  const { error, dialog, page, notice } = reviews
  const [limit, setLimit] = useState(5)
  const summary = page?.summary
  const others = page?.reviews.filter(review => review.id !== page.mine?.id) ?? []
  return <section id="reviews" className="reviews" aria-labelledby="reviews-title">
    <div className="review-header">
      <h2 id="reviews-title"><MessageSquare aria-hidden="true"/>Player reviews</h2>
      {summary && summary.average !== null && <div className="review-average">
        <strong>{summary.average.toFixed(1)} <Star aria-hidden="true" fill="currentColor"/></strong>
        <span>{summary.count.toLocaleString()} {summary.count === 1 ? 'rating' : 'ratings'}</span>
      </div>}
    </div>
    {error && <p className="review-error" role="alert">{error} <button onClick={() => void reviews.refresh()}>Retry</button></p>}
    {notice && <p role="status" className="review-alert">{notice}</p>}
    {page ? <>
      {page.owner ? <p className="review-muted">You can read player feedback here. Only players can rate your game.</p> :
        !page.mine && !page.hidden && (page.eligibleRelease ? !finished && <RateButton reviews={reviews}/> :
          <p className="review-muted">Finish a round to rate this game.</p>)}
      {page.mine && <ReviewRow entry={page.mine} reviews={reviews}/>}
      {others.slice(0, limit).map(entry => <ReviewRow key={entry.id} entry={entry} reviews={reviews}/>)}
      {others.length > limit && <button className="outline" onClick={() => setLimit(limit + 5)}>Show more reviews</button>}
      {!page.mine && !others.length && <p className="review-empty">
        {summary?.count || page.owner ? 'No written reviews yet.' : 'Be the first to share what you think.'}
      </p>}
    </> : !error && <p role="status">Loading reviews…</p>}
    {page&&<Discussion game={game} page={page} signIn={()=>reviews.signIn()}/>}
    <div className="review-footer">
      <button className="outline" onClick={() => window.scrollTo(0,0)}><ArrowUp aria-hidden="true"/>Back to game</button>
      <GameIssue slug={game.slug} release={game.release?.number}/>
    </div>
    {dialog && (dialog.action === 'login' ? <Account player initial="Log in" close={reviews.close} done={() => location.reload()}/> :
      <ReviewForm game={game} reviews={reviews} dialog={dialog}/>)}
  </section>
}
