import { useEffect, useState } from 'react'
import { CheckCircle2, KeyRound, Mail, RefreshCw } from 'lucide-react'
import { api } from './projects'
import { EmailField, PasswordField } from './AuthFields'

type Identity = {
  email: string | null
  verified: boolean
  google: boolean
  password: boolean
  emailEnabled: boolean
  googleEnabled: boolean
}

export function IdentitySettings() {
  const [identity, setIdentity] = useState<Identity>()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let live = true
    setError('')
    setNotice('')
    setBusy(true)
    api<Identity>('/api/auth/identity').then(result => {
      if (!live) return
      setIdentity(result)
      setEmail(result.email ?? '')
    }).catch(e => {
      if (live) setError((e as Error).message)
    }).finally(() => { if (live) setBusy(false) })
    return () => { live = false }
  }, [refresh])

  return <section className="auth-settings" aria-labelledby="identity-heading">
    <h2 id="identity-heading">Sign-in & recovery</h2>
    {identity ? <>
      <div className="auth-address">
        <Mail aria-hidden="true" />
        <div><strong>{identity.email ?? 'No email added'}</strong>
          {identity.verified ? <span className="auth-verified"><CheckCircle2 />Verified</span> :
            identity.email ? <span>Waiting for verification</span> : <span>Add an email to recover your password.</span>}
        </div>
      </div>
      {!identity.emailEnabled ? <p>Email verification and password recovery are unavailable on this pilot.</p> :
        identity.verified && identity.email ? <>
          <p>{identity.password ? 'We can send a password reset link to your verified email.' :
            'Set a password by email to sign in without Google.'}</p>
          <button type="button" className="outline" disabled={busy} onClick={async () => {
            setBusy(true)
            setError('')
            setNotice('')
            try {
              await api('/api/auth/forgot', { email: identity.email })
              setNotice('Check your email for a link to set your password.')
            } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
          }}><KeyRound />{busy ? 'Please wait…' : identity.password ? 'Send reset link' : 'Set a password'}</button>
        </> : identity.password && <form className="account-form auth-form" onSubmit={async event => {
          event.preventDefault()
          if (busy) return
          const form = event.currentTarget
          const password = new FormData(form).get('password')
          const address = email.trim()
          setBusy(true)
          setError('')
          setNotice('')
          try {
            await api('/api/auth/attach', { email: address, password })
            form.reset()
            setEmail(address)
            setIdentity({ ...identity, email: address })
            setNotice('Check your inbox and open the verification link. Then check your status here.')
          } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
        }}>
          <EmailField value={email} change={setEmail} />
          <PasswordField label="Current password" />
          <button className="primary" disabled={busy}><Mail />
            {busy ? 'Please wait…' : identity.email && email.trim() === identity.email ?
              'Resend verification email' : 'Send verification email'}
          </button>
        </form>}
      {identity.google && <p>{identity.googleEnabled ? 'Google is connected to this account.' :
        'Google is connected, but Google sign-in is currently unavailable.'}</p>}
      {identity.verified && identity.password && identity.googleEnabled && !identity.google && <>
        <p>To sign in with Google, connect the Google account matching your verified email.</p>
        <a className="outline" href="/api/auth/google?link=1">Connect Google</a>
      </>}
    </> : busy && <p role="status">Loading sign-in settings…</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {(error || identity?.email && !identity.verified) && <button type="button"
      className="auth-link" disabled={busy} onClick={() => setRefresh(refresh + 1)}>
      <RefreshCw />{identity ? 'Check status' : 'Try again'}
    </button>}
  </section>
}
