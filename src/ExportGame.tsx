import {useEffect,useState} from 'react'
import {Download,FileCode2} from 'lucide-react'
import {Modal} from './ui'
import {api,type ManagedProject} from './projects'
import type {Game} from './catalog'
type Props={project:ManagedProject}
type Live=NonNullable<ManagedProject['live']>
// The page of a game never names the private project behind it, so the two are
// compared by address, number and rules.
export const sameRelease=(game:Pick<Game,'slug'|'release'>,live:Pick<Live,'path'|'number'|'compatibility'>)=>
  '/play/'+game.slug===live.path&&game.release?.number===live.number&&game.release.compatibility===live.compatibility
export function ExportGame({project}:Props){
  const live=project.live
  if(!live||live.visibility!=='public'||!/^\/play\/[a-z0-9-]{1,64}$/.test(live.path))return null
  return <ReleaseExport key={live.path+'-'+live.number+'-'+live.compatibility} live={live}/>
}

function ReleaseExport({live}:{live:Live}){
  const [open,show]=useState(false),[error,fail]=useState('')
  const [rights,confirm]=useState(false),[busy,wait]=useState(false)
  const [single,offer]=useState(false)
  const {path,number,compatibility}=live
  useEffect(()=>{
    if(!open)return
    let closed=false
    // Inspect the live release. A draft can have different artwork or a different engine.
    void Promise.all([api<{game:Game}>('/api'+path),import('./pocket/export')]).then(([{game},{eligible}])=>{
      if(!closed&&sameRelease(game,{path,number,compatibility}))offer(eligible(game))
    }).catch(()=>{/* The full ZIP remains available for a fresh attempt. */})
    return ()=>{closed=true}
  },[open,path,number,compatibility])
  async function save(html=false){
    if(!rights||busy||html&&!single)return
    wait(true);fail('')
    try{
      const {game}=await api<{game:Game}>('/api'+live.path)
      if(!sameRelease(game,live))throw Error('The release changed. Reload My Games.')
      const blob=html
        ?new Blob([await (await import('./pocket/export')).standalone(game)],{type:'text/html;charset=utf-8'})
        :new Blob([new Uint8Array(await (await import('./exportBundle')).gameBundle(game))],{type:'application/zip'})
      const href=URL.createObjectURL(blob)
      const a=document.createElement('a')
      a.href=href;a.download=game.slug+'-v'+live.number+(html?'.html':'.zip');a.click()
      setTimeout(()=>URL.revokeObjectURL(href),60000)
    }catch(e){fail((e as Error).message)}finally{wait(false)}
  }
  return <><button className="outline" onClick={()=>show(true)}><Download/>Export game</button>
  {open&&<Modal title="Export game" busy={busy} close={()=>{show(false);confirm(false);offer(false);fail('')}}>
    <strong>Public release {live.number} · Single player</strong>
    <p>Upload the web folder to your own HTTPS domain for a playable HTML5 game with offline installation and device saves. Includes starter projects for desktop, Android and iOS. Native builds need separate tools and signing.</p>
    <p>Exports contain playable source and release artwork. No private drafts, online play, AI chat, payments or cloud sync. Removing a release cannot recall downloaded copies.</p>
    <label className="dc-check"><input type="checkbox" checked={rights} disabled={busy} onChange={e=>confirm(e.target.checked)}/>I have distribution rights for this game and its artwork.</label>
    <button className="primary" disabled={!rights||busy} onClick={()=>save()}>{busy?'Preparing game…':'Download ZIP'}</button>
    {single&&<>
      <strong>Offline copy</strong>
      <p>Open a single file in a desktop browser to play without hosting or an internet connection. No saved progress.</p>
      <button className="outline" disabled={!rights||busy} onClick={()=>save(true)}><FileCode2/>Download HTML</button>
    </>}
    {error&&<p role="alert">{error}</p>}
  </Modal>}</>
}
