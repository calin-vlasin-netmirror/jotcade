import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Gamepad2, KeyRound, Mail, MailCheck } from 'lucide-react'
import { Modal } from './ui'
import { api } from './projects'
import { EmailField, PasswordField, UsernameField } from './AuthFields'
import {templateRoute} from './artKits'
import {remixLink} from './remixLink'
import {creatorRoute} from './creatorRoute'
import './hosted-auth.css'

type Options = { email: boolean; google: boolean; invite?: boolean }
type Mode = 'login' | 'signup' | 'email' | 'forgot'

export function Account({ initial, close, done, player = false }: {
  initial: 'Sign up' | 'Log in'; close: () => void; done: (username: string) => void; player?: boolean
}) {
  const [mode, setMode] = useState<Mode>(initial === 'Sign up' ? 'signup' : 'login')
  const [options, setOptions] = useState<Options | null>()
  const [attempt, retry] = useState(0)
  const pending = options === undefined
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [invite, setInvite] = useState('')
  const byInvite = !player && !!options?.invite
  const signup = mode === 'signup'
  const forgot = mode === 'forgot'
  const byEmail = forgot || mode === 'email'
  const title = sent ? 'Check your email' : forgot ? 'Reset your password' : mode === 'email' ?
    'Sign up with email' : signup ? 'Create your account' : 'Welcome back'
  const action = forgot ? (sent ? 'Send another reset link' : 'Send reset link') :
    byEmail ? (sent ? 'Resend verification email' : 'Send verification email') :
      signup ? 'Create account' : 'Log in'
  const fullPath=location.pathname+location.search
  const path = !player&&(templateRoute(fullPath)||remixLink(fullPath)||creatorRoute(fullPath))?fullPath:location.pathname.startsWith('/play/u/') ? '/dashboard' : location.pathname
  const google = (player ? '/api/auth/google' : '/api/creator/google') + '?return=' + encodeURIComponent(path)

  useEffect(() => {
    let live = true
    api<Options>('/api/auth/options').then(value => {
      if (live) setOptions(value)
    }).catch(() => { if (live) setOptions(null) })
    return () => { live = false }
  }, [attempt])

  function change(next: Mode) {
    if (next === 'forgot' && name.includes('@')) setEmail(name)
    if (next === 'signup' && name.includes('@')) setName('')
    setMode(next)
    setSent(false)
    setError('')
  }

  return <Modal title={title} close={close} busy={busy}>
    <form key={mode} className="account-form auth-form" onSubmit={async event => {
      event.preventDefault()
      if (busy) return
      const values = new FormData(event.currentTarget)
      setBusy(true)
      setError('')
      try {
        if (byEmail) {
          await api(forgot ? '/api/auth/forgot' : '/api/auth/signup', { email: email.trim() })
          setSent(true)
        } else {
          const path = (player ? '/api/player/' : '/api/') + mode
          const result = await api<{ username: string }>(path, {
            username: String(values.get('username')).trim(), password: values.get('password'),
            ...(byInvite && invite.trim() ? { invite: invite.trim() } : {}),
          })
          done(result.username)
        }
      } catch (e) {
        setError((e as Error).message)
      } finally { setBusy(false) }
    }}>
      {byEmail ? sent ? <>
        <div className="auth-feedback" role="status">
          <MailCheck aria-hidden="true" />
          <div>
            <strong>{email.trim()}</strong>
            <p>{forgot ? 'If this address belongs to a verified account, open the link in your inbox to reset your password.' :
              'If this address is available, open the link in your inbox to choose a username and password.'}</p>
          </div>
        </div>
        <small>Can’t find it? Check your spam folder or request another link.</small>
        <button type="button" className="auth-link" disabled={busy} onClick={() => setSent(false)}>
          Use a different email
        </button>
      </> : <>
        <p>{forgot ? 'Enter your verified email and we’ll send you a link to choose a new password.' :
          'We’ll email you a link to verify your address. Then you can choose your username and password.'}</p>
        <EmailField value={email} change={setEmail} />
      </> : <>
        <p className="auth-intro">{player ?
          (signup ? 'Save your progress across devices and keep your favorite games in one place.' : 'Use your Jotcade account to sync your progress and review games.') :
          signup ? 'Save private drafts in Studio and share a playable link when you’re ready.' : 'Open Studio to pick up your projects where you left off.'}</p>
        {byInvite && <div className="auth-field"><label>Invitation code{!signup && <span> only the first time you create</span>}
          <input name="invite" value={invite} onChange={e => setInvite(e.target.value)} maxLength={40} required={signup}
            autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABCD-EFGH-JKLM"/></label></div>}
        <div className="auth-alternatives">
          {pending ? <div className="auth-option-loading" role="status">Loading sign-in options…</div> :
            options === null ? <div className="auth-option-error">
              <small role="status">Other sign-in options could not be loaded.</small>
              <button type="button" className="auth-link" disabled={busy} onClick={event => {
                event.currentTarget.form?.querySelector<HTMLInputElement>('input[name="username"]')?.focus()
                setOptions(undefined)
                retry(n => n + 1)
              }}>Try again</button>
            </div> :
            options.google ? <a className="outline auth-google" href={busy ? undefined : google} aria-disabled={busy}
            onClick={() => { if (byInvite && invite.trim())
              document.cookie = '__Host-jotcade-invite=' + encodeURIComponent(invite.trim().slice(0, 40)) + '; Secure; Path=/; SameSite=Lax; Max-Age=600' }}>
            Continue with Google <ArrowUpRight aria-hidden="true" />
          </a> : <div className="auth-local-mark" aria-hidden="true"><KeyRound/></div>}
          {signup && (pending ? <div className="auth-option-loading" aria-hidden="true"/> :
            options?.email ? <button type="button" className="outline" disabled={busy}
              onClick={() => change('email')}><Mail aria-hidden="true"/>Sign up with email</button> :
              <small className="auth-local-warning">Email recovery is unavailable. Save your password somewhere safe.</small>)}
          <span>{pending || options?.google || signup && options?.email ? 'or use ' : 'Use '}
            {signup ? 'a username' : 'your password'}</span>
        </div>
        <UsernameField login={!signup} value={name} change={setName} />
        <PasswordField create={signup} />
        {!signup && (options?.email ? <button type="button" className="auth-link auth-forgot"
          disabled={busy} onClick={() => change('forgot')}>Forgot password?</button> :
          <small className="auth-forgot auth-recovery-note">{!pending && 'Email recovery is unavailable.'}</small>)}
      </>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="primary" disabled={busy} aria-busy={busy}>
        {byEmail ? <Mail /> : signup ? <Gamepad2 /> : <KeyRound />}
        {busy ? 'Please wait…' : action}
      </button>
      {byEmail ? <button type="button" disabled={busy} className="auth-link"
        onClick={() => change(forgot ? 'login' : 'signup')}><ArrowLeft />{forgot ? 'Back to log in' : 'Back to sign up'}</button> :
        <>
          <button type="button" className="auth-link auth-switch" disabled={busy} onClick={() => change(signup ? 'login' : 'signup')}>
            {signup ? <>Already registered? <strong>Log in</strong></> : <>Need an account? <strong>Sign up</strong></>}
          </button>
        </>}
    </form>
  </Modal>
}
