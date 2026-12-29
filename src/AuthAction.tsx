import {tr} from './i18n/translate'
import { useLayoutEffect, useRef, useState } from 'react'
import { CheckCircle2, KeyRound, MailCheck, MailWarning } from 'lucide-react'
import { Brand } from './ui'
import { api } from './projects'
import { PasswordField, UsernameField } from './AuthFields'

type Kind = 'signup' | 'verify' | 'reset'
const titles = {
  checking: 'Checking your link…', invalid: 'This link is unavailable', verified: 'Email verified',
  signup: 'Finish signing up', verify: 'Verify your email', reset: 'Reset your password',
}

export default function AuthAction() {
  const reset = location.pathname.replace(/\/+$/, '') === '/reset-password'
  const token = useRef(location.hash.slice(1))
  const [view, setView] = useState<Kind | 'checking' | 'invalid' | 'verified'>('checking')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useLayoutEffect(() => {
    // Keep the one-time credential out of browser history and all subsequent URLs.
    history.replaceState(null, '', location.pathname)
    document.title = tr(reset ? 'Reset password' : 'Verify email') + ' • Jotcade'
    if (!token.current) {
      setView('invalid')
      return
    }
    let live = true
    api<{ kind: Kind }>('/api/auth/inspect', { token: token.current }).then(({ kind }) => {
      if (!live) return
      const matches = reset ? kind === 'reset' : kind === 'signup' || kind === 'verify'
      setView(matches ? kind : 'invalid')
    }).catch(e => {
      if (live) { setError((e as Error).message); setView('invalid') }
    })
    return () => { live = false }
  }, [reset])

  const Icon = view === 'verified' ? CheckCircle2 : view === 'invalid' ? MailWarning : reset ? KeyRound : MailCheck
  return <div className="page auth-page">
    <header className="top"><Brand href="/explore" /></header>
    <main>
      <div className="auth-mark" data-view={view}><Icon aria-hidden="true" /></div>
      <h1 aria-live="polite">{titles[view]}</h1>
      {view === 'invalid' ? <>
        <p>{reset ? 'Choose “Forgot password?” when you log in to request a fresh link.' :
          'Request another link from your profile, or choose “Sign up with email” if you’re creating an account.'}</p>
        {error && <p role="alert">{error}</p>}
        <a className="primary" href="/dashboard">Back to Jotcade</a>
      </> : view === 'verified' ? <>
        <p>You can now use this email to log in or reset your password.</p>
        <a className="primary" href="/dashboard">Continue to Jotcade</a>
      </> : view !== 'checking' && <>
        <p>{view === 'signup' ? 'Choose a public username and a password to complete your Jotcade account.' :
          view === 'reset' ? 'Choose a new password, then log in again on your devices.' :
          'Confirm that you asked to add this email to your Jotcade account. If you didn’t, close this tab.'}</p>
        <form className="account-form auth-form" onSubmit={async event => {
          event.preventDefault()
          if (busy) return
          const fields = new FormData(event.currentTarget)
          const password = fields.get('password')
          if (view === 'reset' && password !== fields.get('confirm')) {
            setError('The passwords do not match. Enter both again.')
            return
          }
          setBusy(true)
          setError('')
          try {
            const credential = { token: token.current }
            if (view === 'reset') await api('/api/auth/reset', { ...credential, password })
            else if (view === 'signup') {
              await api('/api/auth/verify', { ...credential, username: fields.get('username'), password })
            } else await api('/api/auth/verify', credential)
            token.current = ''
            if (view === 'verify') setView('verified')
            else location.replace('/dashboard')
          } catch (e) {
            setError((e as Error).message)
            setBusy(false)
          }
        }}>
          {view === 'signup' && <UsernameField />}
          {view !== 'verify' && <PasswordField create label={view === 'signup' ? 'Password' : 'New password'} />}
          {view === 'reset' && <PasswordField confirm label="Confirm password" />}
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="primary" disabled={busy} aria-busy={busy}>
            {busy ? 'Please wait…' : view === 'signup' ? 'Create account' :
              view === 'reset' ? 'Reset password' : 'Verify email'}
          </button>
        </form>
      </>}
    </main>
  </div>
}
