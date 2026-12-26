import { useId, useState } from 'react'
import { Check, Eye, EyeOff } from 'lucide-react'
import './auth.css'

export function UsernameField({ login = false, value, change }: {
  login?: boolean; value?: string; change?: (value: string) => void
}) {
  const hint = useId()
  return <div className="auth-field">
    <label>Username{login && <span> or verified email</span>}
      <input name="username" aria-label="Username" aria-describedby={login ? undefined : hint} autoFocus
        autoCapitalize="none" spellCheck={false} autoComplete="username" required minLength={3}
        placeholder={login ? 'Username or email' : 'e.g. pixel_runner'} autoCorrect="off"
        maxLength={login ? 254 : 24} pattern={login ? undefined : '[a-zA-Z0-9_]{3,24}'}
        value={value} onChange={e => change?.(e.target.value)} />
    </label>
    {!login && <small id={hint}>Public name · 3–24 letters, numbers or underscores.</small>}
  </div>
}

export function EmailField({ value, change }: { value: string; change: (value: string) => void }) {
  return <label>Email
    <input name="email" type="email" required autoComplete="email" autoCapitalize="none" spellCheck={false}
      placeholder="you@example.com" maxLength={254} value={value} onChange={e => change(e.target.value)} />
  </label>
}

export function PasswordField({ label = 'Password', create = false, confirm = false }: {
  label?: string; create?: boolean; confirm?: boolean
}) {
  const [shown, setShown] = useState(false)
  const [length, setLength] = useState(0)
  const id = useId()
  return <div className="auth-field">
    <label htmlFor={id}>{label}</label>
    <div className="auth-password">
      <input id={id} name={confirm ? 'confirm' : 'password'} type={shown ? 'text' : 'password'}
        aria-describedby={create ? id + '-hint' : undefined} autoCapitalize="none" spellCheck={false}
        placeholder={confirm ? 'Repeat your password' : create ? 'At least 15 characters' : 'Enter your password'}
        onInput={create ? e => setLength(e.currentTarget.value.length) : undefined}
        autoComplete={create || confirm ? 'new-password' : 'current-password'}
        minLength={15} maxLength={128} required />
      <button type="button" className="icon" aria-pressed={shown} aria-label={(shown ? 'Hide ' : 'Show ') + label.toLowerCase()}
        onClick={() => setShown(!shown)}>{shown ? <EyeOff /> : <Eye />}</button>
    </div>
    {create && <small className="password-progress" data-valid={length >= 15} id={id + '-hint'} aria-live="polite">
      {length >= 15 ? <><Check aria-hidden="true"/>Minimum length reached</> :
        length ? <>{15 - length} more {length === 14 ? 'character' : 'characters'} to reach 15</> :
          'Use at least 15 characters. A long passphrase works well.'}
    </small>}
  </div>
}
