import {useState} from 'react'
import {worldGame} from '../catalog'
import {api,type Project} from '../projects'
import type {SceneMarketProps} from './SceneMarket'
import {readScene} from './scene'
import {canPaint,insertPack,licensed,packFromScene,type StudioPack,type StudioProduct} from './marketPacks'

export function releaseScene(game?:Project){
  return game&&game.live?.version===game.version&&worldGame(game.config)?readScene(game.config):undefined
}

export function listingSource(game:Project,kind:StudioProduct,sourceId:string){
  const scene=releaseScene(game)
  if(!scene)return
  const pack=packFromScene(scene,kind,sourceId)
  return pack&&!pack.scene.nodes.some(licensed)?pack:undefined
}

export function PickPublishedItem({game,kind,sourceId,select}:{
  game:Project;kind:StudioProduct;sourceId:string;select:(id:string)=>void
}){
  const scene=releaseScene(game)
  if(!scene?.nodes.length)return <p>Save a 3D scene, then publish the latest version before listing this item.</p>
  const pack=listingSource(game,kind,sourceId)
  return <>
    {kind!=='scene'&&<label>{kind==='prefab'?'Object and children':'Surface of'}
      <select value={sourceId} onChange={e=>select(e.target.value)}>
        <option value="">Select an object</option>
        {scene.nodes.map(n=><option key={n.id} value={n.id} disabled={licensed(n)||kind==='material'&&!canPaint(n)}>
          {n.name} · {n.id}{licensed(n)?' · licensed':''}
        </option>)}
      </select>
    </label>}
    {pack?<p className="lab-preview"><span style={{backgroundColor:pack.scene.nodes[0].color}}/>
      {kind==='material'?pack.scene.nodes[0].texture+' · '+pack.scene.nodes[0].color:
        pack.scene.nodes.length+' objects · '+pack.scene.nodes.slice(0,4).map(n=>n.name).join(', ')}
    </p>:<p>Choose your own content. Purchased items and empty groups cannot be resold.</p>}
    <p>One listing per product type and published version. Publish a new version to change its contents.</p>
  </>
}

export function InsertItem({editor,id,kind,busy,run,close}:{
  editor:Omit<SceneMarketProps,'game'>;id:string;kind:StudioProduct;busy:boolean
  run:(task:()=>Promise<void>)=>Promise<void>;close:()=>void
}){
  const [replace,confirm]=useState(false)
  const target=editor.scene.nodes.find(n=>n.id===editor.selected)
  if(kind==='material'&&(!target||!canPaint(target)))return <p>Select an object in 3D Studio to apply this material.</p>
  const add=()=>run(async()=>{
    const pack=await api<StudioPack>('/api/games/exchange',{action:'studioPack',id})
    if(pack.kind!==kind)throw Error('The pack changed. Reopen the store.')
    const next=insertPack(editor.scene,editor.selected??'',pack,replace)
    editor.onChange(next.scene,next.focus)
    close()
  })
  return <div>
    {kind==='scene'&&<label className="lab-confirm"><input type="checkbox" checked={replace} disabled={busy}
      onChange={e=>confirm(e.target.checked)}/>Replace my objects and lighting with this scene</label>}
    <button type="button" className="primary" disabled={busy} onClick={add}>
      {kind==='material'?'Apply to '+target?.name:kind==='prefab'?'Add object':replace?'Replace scene':'Add scene objects'}
    </button>
  </div>
}
