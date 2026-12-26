import { platformName } from './deploymentTarget'
import {useEffect, useState} from 'react'
import {QRCodeSVG} from 'qrcode.react'
import {LockKeyhole, ShieldCheck} from 'lucide-react'
import {Account} from './Account'
import {Brand} from './ui'
import {Admin} from './Admin'
import type {AdminData} from './admin-types'
import {api} from './projects'
import './admin-access.css'

type Access = {username:string|null; step:'login'|'activate'|'verify'|'denied'|'ready'}
const session = () => api<Access>('/api/admin/session')
export default function AdminAccess(){
  const [access,setAccess]=useState<Access>()
  const [data,setData]=useState<AdminData>()
  const [setup,setSetup]=useState('')
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const [signIn,setSignIn]=useState<'Log in'|'Sign up'>()
  async function refresh(){
    const status=await session()
    setAccess(status)
    if(status.step==='ready')setData(await api<AdminData>('/api/admin'))
    else setData(undefined)
  }
  const fail=(e:Error)=>setNotice(e.message)
  useEffect(()=>{ void refresh().catch(fail) },[])
  async function lock(){
    setData(undefined)
    setBusy(true)
    setSetup('')
    try {
      await api('/api/admin/lock',{})
      await refresh()
    } catch {
      setNotice('Lock could not be confirmed. Close this browser and sign out when connected.')
    } finally{ setBusy(false) }
  }
  useEffect(()=>{
    if(!data)return
    let live=true
    const check=async()=>{
      try{
        const next=await session()
        if(live && next.step!=='ready'){setData(undefined);setAccess(next)}
      }catch{if(live){setData(undefined);setNotice('Unable to verify the session. Reload to continue.')}}
    }
    const timer=setInterval(check,30000)
    window.addEventListener('focus',check)
    return ()=>{live=false;clearInterval(timer);window.removeEventListener('focus',check)}
  },[data])
  if(data)return <Admin initial={data} lock={()=>void lock()}/>
  const activate=access?.step==='activate' && !setup
  const uri='otpauth://totp/Jotcade%20'+platformName+':'+encodeURIComponent(access?.username??'')+
    '?secret='+setup+'&issuer=Jotcade%20'+platformName+'&algorithm=SHA1&digits=6&period=30'
  return <div className="page admin-access">
    <header className="top"><Brand/><strong>{platformName}</strong></header>
    <main>
      <div className="access-icon"><ShieldCheck/></div><p>Super Admin</p>
      {!access && !notice && <p role="status">Checking access…</p>}
      {access?.step==='login' && <>
        <h1>Sign in to continue</h1>
        <p>Use your own Jotcade account. The owner invitation and an authenticator are required for first-time setup.</p>
        <button className="primary" onClick={()=>setSignIn('Log in')}>Log in</button>
        <button className="outline" onClick={()=>setSignIn('Sign up')}>Sign up</button>
        {signIn && <Account initial={signIn} close={()=>setSignIn(undefined)} done={()=>{setSignIn(undefined);setNotice('');void refresh().catch(fail)}}/>}
      </>}
      {access?.step==='denied' && <>
        <h1>Owner access required</h1><p>This account cannot open Super Admin.</p>
        <a className="outline" href="/">Return to Jotcade</a>
      </>}
      {(access?.step==='activate'||access?.step==='verify') && <form key={setup?'setup':'verify'} onSubmit={async event=>{
        event.preventDefault()
        if(busy)return
        setNotice('')
        const form=new FormData(event.currentTarget)
        const password=form.get('password')
        setBusy(true)
        try{
          if(activate){
            const result=await api<{secret:string}>('/api/admin/activate',{password,code:String(form.get('code')).trim()})
            setSetup(result.secret)
          }else{
            await api('/api/admin/verify',{password,token:form.get('token')})
            setSetup('')
            await refresh()
          }
        }catch(e){fail(e as Error)}finally{setBusy(false)}
      }}>
        <h1>{activate?'Activate owner access':setup?'Connect an authenticator':'Verify your identity'}</h1>
        <p>{activate?'Confirm the account that will manage users, games and OpenAI usage.':'You are signed in as'} <b>@{access.username}</b></p>
        {activate && <label>Activation code<input aria-label="Activation code" name="code" autoComplete="off" required type="password" maxLength={64}/></label>}
        {!setup && <>
          <input type="hidden" name="username" autoComplete="username" value={access.username??''}/>
          <label>Password<input aria-label="Password" name="password" type="password" autoComplete="current-password" required maxLength={128}/></label>
        </>}
        {setup && <>
          <p>Scan this QR code in your authenticator app or enter the setup key. Keep it private. Finish within 10 minutes.</p>
          <div className="owner-qr"><QRCodeSVG value={uri} size={172} level="M"/></div>
          <label>Setup key<input aria-label="Setup key" value={setup} readOnly onFocus={e=>e.target.select()}/></label>
        </>}
        {!activate && <label>Authenticator code<input name="token" aria-label="Authenticator code" type="text"
          inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" placeholder="6 digits" maxLength={6} required/></label>}
        <button className="primary" disabled={busy}><LockKeyhole/>{busy?'Verifying…':activate?'Set up authenticator':'Verify code'}</button>
        <small>Admin access locks after 15 minutes. Keep your authenticator backup safe.</small>
      </form>}
      {notice && <p role="alert">{notice}</p>}
      {busy && access?.step==='ready' && <p role="status">Locking…</p>}
      {notice && <button className="outline" onClick={()=>location.reload()}>Reload</button>}
    </main>
  </div>
}
