import {useState} from 'react'
import {ExternalLink,HeartHandshake} from 'lucide-react'
import {supportURL,type SupportPage} from './supportPage'
import {api} from './projects'
import type {Game} from './catalog'
import './support.css'

export function SupportLink({game}:{game:Game}){
  const href=supportURL(game.support)
  if(game.preview||!game.creator||!href)return null
  return <a className="tip-link" href={href} target="_blank" rel="noreferrer noopener nofollow">
    <HeartHandshake/>Support @{game.creator} on {game.support?.provider==='ko-fi'?'Ko-fi':'Buy Me a Coffee'}<ExternalLink/>
  </a>
}

export function SupportSettings(){
  const [provider,pick]=useState<SupportPage['provider']>('ko-fi')
  const [handle,edit]=useState('')
  const [ready,setReady]=useState(false)
  const [busy,setBusy]=useState(false)
  const [current,update]=useState<SupportPage|null>(null)
  const [notice,setNotice]=useState('')
  const url=supportURL({provider,handle})
  async function request(body?:object){
    setBusy(true)
    setNotice('')
    try{
      const {support}=await api<{support:SupportPage|null}>('/api/games/support',body)
      update(support);edit(support?.handle??'');pick(support?.provider??'ko-fi');setReady(true)
      if(body)setNotice(support?'Support link saved.':'Support link removed.')
    }catch(e){setNotice((e as Error).message)}
    finally{setBusy(false)}
  }
  return <details className="creator-tips" onToggle={e=>{if(e.currentTarget.open&&!busy&&!ready)void request()}}>
    <summary><HeartHandshake/>Creator support</summary>
    <p>Add a tip link to all your public and unlisted games. Players can support you on an external service. Jotcade does not handle these payments.</p>
    <form onSubmit={e=>{e.preventDefault();if(ready&&!busy&&url)void request({provider,handle})}}>
      <label>Tip service<select disabled={busy||!ready} value={provider} onChange={e=>pick(e.target.value as SupportPage['provider'])}>
        <option value="ko-fi">Ko-fi</option><option value="buymeacoffee">Buy Me a Coffee</option></select></label>
      <label>Your creator handle<input value={handle} placeholder="yourname" maxLength={40} disabled={busy||!ready}
        onChange={e=>edit(e.target.value.trim())}/></label>
      <button className="primary" disabled={busy||!ready||!url}>Save support link</button>
      {current&&<button type="button" className="outline" disabled={busy} onClick={()=>void request({remove:true})}>Remove link</button>}
    </form>
    {url?<a href={url} target="_blank" rel="noopener noreferrer">{url} <ExternalLink/></a>:handle&&<p>Use 2–40 letters, digits, dashes or underscores. Enter a handle only.</p>}
    {notice&&<p role="status">{notice}</p>}
  </details>
}
