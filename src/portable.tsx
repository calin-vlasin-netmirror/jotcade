import {createRoot} from 'react-dom/client'
import '@fontsource-variable/outfit'
import '@fontsource-variable/dm-sans'
import './style.css'
import {Player} from './Player'
import type {Game} from './catalog'
import {installController} from './playController'

const root=createRoot(document.getElementById('root')!)
async function start(){
  const response=await fetch('./game.json')
  if(!response.ok)throw Error()
  const game:Game=await response.json()
  document.title=game.title
  installController()
  root.render(<Player game={game} onExit={()=>location.reload()}/>)
  if('serviceWorker' in navigator&&['https:','http:'].includes(location.protocol))
    void navigator.serviceWorker.register('./offline.js').catch(()=>{})
  const detail={title:game.title,release:game.release?.number}
  document.dispatchEvent(new CustomEvent('jotcade:ready',{detail}))
}
void start().catch(()=>root.render(<p>Game files unavailable. Serve the full web folder over HTTPS or localhost.</p>))
