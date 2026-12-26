import {useEffect,useState} from 'react'
import {ArrowRight,Cloud,LayoutDashboard,Library,LogOut,Trash2,UserRound} from 'lucide-react'
import {Account} from './Account'
import {Modal} from './ui'
import {Avatar} from './Avatar'
import {api} from './projects'
import type {PlayerIdentity} from './progress'
import './player-account.css'

export function ExploreAccount(){
  const [player,setPlayer]=useState<PlayerIdentity|null>(null)
  useEffect(()=>{
    api<{player:PlayerIdentity|null}>('/api/player/session').then(result=>setPlayer(result.player)).catch(()=>{})
  },[])
  return player?<a className="account-badge" href="/dashboard"><Avatar avatar={player.avatar??0} size={30}/>Dashboard</a>:
    <PlayerAccount player={null}/>
}
export function PlayerAccount({player,disabled=false,inline=false}:{
  player:PlayerIdentity|null;disabled?:boolean;inline?:boolean
}){
  const [show,setShow]=useState(false)
  const [remove,setRemove]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const close=()=>{setShow(false);setRemove(false);setError('')}
  async function signOut(password?:FormDataEntryValue|null){
    if(busy)return
    setBusy(true)
    try{
      await api('/api/player/'+(password!==undefined?'account/delete':'logout'),password!==undefined?{password}:{})
      location.reload()
    }catch(e){setBusy(false);setError((e as Error).message)}
  }
  return <>
    <button type="button" disabled={disabled} className={inline?'sync-invite':'account-badge'}
      aria-haspopup="dialog" aria-label={player?'Player account':inline?'Sign up to sync':'Log in'} onClick={()=>setShow(true)}>
      {inline?<><Cloud/>Sign up to sync</>:player?<>{player.avatar!==undefined?<Avatar avatar={player.avatar} size={30}/>:<UserRound/>}<span>@{player.username}</span></>:'Log in'}
    </button>
    {show && (!player ? <Account player initial={inline?'Sign up':'Log in'} close={close} done={()=>location.reload()}/> :
      <Modal title={remove?'Delete player account?':'Player account'} close={close} busy={busy}>
        {remove?<form className="account-form auth-form player-delete" onSubmit={e=>{
          e.preventDefault()
          void signOut(new FormData(e.currentTarget).get('password'))
        }}>
          <p>Deleting <strong>@{player.username}</strong> permanently removes your account and all cloud saves. This cannot be undone.</p>
          <label>Password<input name="password" autoComplete="current-password" type="password" required maxLength={128}/></label>
          <button className="outline" disabled={busy}><Trash2 aria-hidden="true"/>Delete account</button>
          <button type="button" disabled={busy} onClick={close}>Cancel</button>
        </form>:<>
          <div className="player-profile">
            <Avatar avatar={player.avatar??0} size={44}/>
            <div><strong>@{player.username}</strong>
            <p>Open this game on any device to continue your saved run.</p></div>
          </div>
          <nav className="player-account-links" aria-label="Account navigation">
            <a href="/dashboard"><LayoutDashboard aria-hidden="true"/>Dashboard<ArrowRight aria-hidden="true"/></a>
            <a href="/library"><Library aria-hidden="true"/>My Library<ArrowRight aria-hidden="true"/></a>
            <a href="/profile"><UserRound aria-hidden="true"/>My profile<ArrowRight aria-hidden="true"/></a>
          </nav>
          <button className="outline" disabled={busy} onClick={()=>void signOut()}><LogOut/>Log out</button>
          {!player.creator && <button className="player-remove" disabled={busy} onClick={()=>setRemove(true)}>Delete player account</button>}
        </>}
        {error && <p role="alert">{error}</p>}
      </Modal>)}
  </>
}
