import {useEffect,useMemo,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {ArrowRight,Box,Boxes,Check,ChevronRight,CircleHelp,EyeOff,Focus,Folder,Gamepad2,Grid3X3,Layers,
  Magnet,Mountain,Move3D,Play,Plus,Redo2,Rotate3D,Scaling,SlidersHorizontal,Sparkles,Square,Undo2,X} from 'lucide-react'
import {generateArtwork,getModel,modelStyles,isModelSlot,type ArtAsset} from '../artwork'
import {api} from '../projects'
import {isModelSpec,modelByteLimit} from '../modelSpec'
import type {Project} from '../projects'
import type {WorldSpec} from '../game2d/rules'
import {checkWorld} from '../game2d/rules'
import {newId,newNode,defaultScene,descendants,kinds,readScene,sceneIssue,size,validStudioScene,writeScene,type SceneNode,type StudioScene} from './scene'
import {SceneMarket} from './SceneMarket'
import BlenderExport from './BlenderExport'
import FieldPanel from './blender/FieldPanel'
import Inspector from './Inspector'
import Viewport,{type Tool} from './Viewport'
import {mapObjects,type MapChange} from '../arena/mapEdit'
import type {ArenaSpec,Terrain} from '../arena/types'
import {applyLayout,mapLayout,placeNear,readMoves} from './battlefield'
import MapInspector,{BattlefieldList,MapIcon,features} from './MapInspector'
import './editor.css'

type Props={game:Project,world:WorldSpec,preview:(next:WorldSpec)=>void,close:()=>void,refresh:()=>void}
type Panel='layers'|'properties'|'view'
type Frame={scene:StudioScene,selected:string,arena?:ArenaSpec,handle?:string}
const tools=[['translate','Move',Move3D],['rotate','Rotate',Rotate3D],['scale','Scale',Scaling]] as const
const title=(s:string)=>s[0].toUpperCase()+s.slice(1)
const groups=[['Shapes','box sphere cylinder group'],['World','terrain road rock tree water tower'],['Actors & effects','hero light fire snow']] as const
function tree(nodes:SceneNode[],parent='',depth=0):{node:SceneNode,depth:number}[]{
  return nodes.filter(n=>n.parent===parent).flatMap(node=>[{node,depth},...tree(nodes,node.id,depth+1)])
}
function start(world:WorldSpec):Frame{
  const scene=readScene(world)??defaultScene()
  return {scene,selected:scene.nodes[0]?.id??'',arena:world.arena,handle:world.arena&&!scene.nodes.length?'':undefined}
}
export default function Editor({game,world,close,preview,refresh}:Props){
  const dialog=useRef<HTMLDialogElement>(null)
  const [initial]=useState(()=>start(world))
  const [frames,setFrames]=useState([initial]),[at,setAt]=useState(0)
  const [selected,select]=useState(initial.selected)
  const [handle,setHandle]=useState(initial.handle)
  const [panel,setPanel]=useState<Panel>('view')
  const [tool,setTool]=useState<Tool>('translate'),[grid,showGrid]=useState(true)
  const [guide,showGuide]=useState(true),[snap,setSnap]=useState(true),[running,run]=useState(false)
  const [focus,center]=useState(0)
  const [menu,setMenu]=useState<'add'|'model'|'close'|'remove'|'help'>()
  const [modelPrompt,setModelPrompt]=useState(''),[style,setStyle]=useState(modelStyles[0])
  const [assets,setAssets]=useState<ArtAsset[]>([])
  const [modelError,setModelError]=useState('')
  useEffect(()=>{
    if(menu!=='model')return
    let active=true
    api<{assets:ArtAsset[]}>('/api/artwork').then(data=>{
      if(active)setAssets(data.assets.filter(a=>isModelSlot(a.slot)))
    }).catch(()=>{if(active)setModelError('The library is currently unavailable.')})
    return ()=>{active=false}
  },[menu])
  const [prompt,setPrompt]=useState(''),[pending,setPending]=useState(false)
  const [issue,setIssue]=useState(''),[msg,setMsg]=useState('')
  const {scene,arena}=frames[at]
  const mapMode=!!arena&&handle!==undefined
  const node=mapMode?undefined:scene.nodes.find(n=>n.id===selected)
  const objects=useMemo(()=>arena?mapObjects(arena):[],[arena])
  const item=objects.find(o=>o.id===handle)
  const mapChanged=!!arena&&!!initial.arena&&JSON.stringify(arena)!==JSON.stringify(initial.arena)
  const sceneChanged=JSON.stringify(scene)!==JSON.stringify(initial.scene)
  const dirty=sceneChanged||mapChanged
  const layout=useMemo(()=>arena?{...world,arena}:world,[world,arena])
  const locked=pending||running
  const [mobile,setMobile]=useState(()=>window.matchMedia('(max-width: 900px)').matches)
  useEffect(()=>{
    const el=dialog.current!,mq=matchMedia('(max-width: 900px)')
    const resize=()=>setMobile(mq.matches)
    mq.addEventListener('change',resize)
    el.showModal()
    return ()=>{el.close();mq.removeEventListener('change',resize)}
  },[])
  function pickMap(id:string){
    if(locked)return
    setHandle(id);setIssue('');setMsg('');showGuide(true);setTool('translate')
  }
  function choose(id:string){
    setHandle(undefined)
    select(id);setIssue('');setMsg('')
    if(tool==='raise'||tool==='lower')setTool('translate')
  }
  function record(frame:Frame){
    const history=frames.slice(0,at+1)
    history[at]={scene,arena,selected,handle}
    const next=history.slice(-35).concat(frame)
    setFrames(next);setAt(next.length-1);select(frame.selected);setHandle(frame.handle);setIssue('');setMsg('')
    if(frame.handle!==undefined){showGuide(true);setTool('translate')}
  }
  function mapChanges(changes:MapChange[]){
    if(!arena)return
    const next=applyLayout(arena,changes)
    record({scene,arena:next.arena,selected,handle:next.focus})
  }
  function moveMap(id:string,x:number,y:number){
    if(locked)return
    try{mapChanges([{op:'move',id,x,y}])}
    catch(e){setIssue((e as Error).message)}
  }
  function addFeature(kind:Terrain['kind']){
    if(locked||!arena)return
    setMenu(undefined)
    try{
      mapChanges([placeNear(arena,kind,item)])
      setPanel('view');center(v=>v+1);setMsg('Drag the new '+kind+' to move it.')
    }catch(e){setIssue((e as Error).message)}
  }
  function apply(value:StudioScene,id=selected){
    const problem=sceneIssue(value)
    if(problem){setIssue(problem);return false}
    if(JSON.stringify(scene)===JSON.stringify(value))return false
    record({scene:value,selected:id,arena})
    return true
  }
  function change(part:Partial<SceneNode>){
    if(!node||locked)return
    apply({...scene,nodes:scene.nodes.map(n=>n===node?{...node,...part}:n)})
  }
  function history(by:number){
    const dest=frames[at+by]
    if(locked||!dest)return
    choose(dest.selected);setHandle(dest.handle);setAt(at+by)
    if(dest.handle!==undefined)showGuide(true)
  }
  function add(kind:SceneNode['kind'],model?:SceneNode['model']){
    const item=newNode(kind,newId(scene.nodes))
    const origin=world.creative?.scenes[0]?.spawn
    const mid=world.scene3d?.maze?world.scene3d.maze.size/2:0
    const others=scene.nodes.filter(n=>n.kind===kind).length
    if(others)item.name+=' '+(others+1)
    item.x=(origin?.x??mid)+(others%5)*(item.w+.5)
    item.z=(origin?.z??mid)+(world.creative?.format==='3d'?-3:0)+Math.floor(others/5)*(item.d+.5)
    if(node?.kind==='group'){item.parent=node.id;item.x=item.z=0}
    if(!item.parent&&!['terrain','water','road','snow','group'].includes(kind)){
      // Place a new asset beside other props, never inside the last selection.
      const existing=scene.nodes.filter(n=>!n.parent&&!n.hidden&&!['terrain','water','road','snow','group'].includes(n.kind))
      if(world.creative?.format==='3d')item.x+=3+item.w/2
      for(let pass=0;pass<=existing.length;pass++){
        const obstacle=existing.find(n=>Math.abs(item.x-n.x)<(item.w+n.w)/2+.15&&Math.abs(item.z-n.z)<(item.d+n.d)/2+.15)
        if(!obstacle)break
        item.x=obstacle.x+(obstacle.w+item.w)/2+.5
      }
    }
    if(kind==='terrain')item.y=-.08
    if(kind==='road')item.y=.025
    if(kind==='light')item.y=3
    if(model)item.model=model
    if(apply({...scene,nodes:[...scene.nodes,item]},item.id)){
      setPanel('view');setTool('translate');center(v=>v+1)
    }
    setMenu(undefined)
  }
  async function makeModel(asset?:ArtAsset){
    if(locked)return
    setPending(true);setModelError('')
    try{
      const created=asset??(await generateArtwork({slot:'modelProp',prompt:modelPrompt.trim(),style})).asset
      if(!asset)setAssets(old=>[created,...old])
      const model=await getModel(created.id)
      if(model.version!==1)throw Error('Use Art Studio for imported or rigged GLB files. Choose a generated model here.')
      add('model',model)
      setModelPrompt('')
    }catch(e){setModelError(e instanceof Error?e.message:'Check your library before retrying.')}
    finally{setPending(false);if(!asset)refresh()}
  }
  function duplicate(){
    if(!node)return
    const children=descendants(scene.nodes,selected),nodes=scene.nodes.slice()
    const copies=new Map<string,string>()
    for(const n of scene.nodes)if(children.has(n.id)){
      const id=newId(nodes)
      copies.set(n.id,id);nodes.push({...n,id})
    }
    for(const n of nodes.slice(scene.nodes.length)){
      n.parent=copies.get(n.parent)??n.parent
      if(n.id===copies.get(selected)){n.name=n.name.slice(0,36)+' copy';n.x+=n.w+.25}
    }
    apply({...scene,nodes},copies.get(selected))
  }
  function requestClose(){
    if(pending)return
    if(menu)setMenu(undefined)
    else if(!pending){if(dirty)setMenu('close');else close()}
  }
  function tryGame(){
    const next=sceneChanged?writeScene(layout,scene):layout
    const check=checkWorld(next)
    if(!check.ok){setIssue(check.reason||'Review your scene.');return}
    preview(next)
  }
  async function ask(){
    if(!prompt.trim()||locked)return
    setPending(true);setIssue('');setMsg('')
    try{
      const response=await fetch('/api/studio/scene',{method:'POST',redirect:'error',signal:AbortSignal.timeout(50000),
        headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
        body:JSON.stringify({projectId:game.id,version:game.version,prompt:prompt.trim(),
          ...(mapMode&&arena?{battlefield:{layout:mapLayout(arena),selected:handle}}:{sceneEdit:{scene,selected}})})})
      const data=await response.json()
      if(response.ok&&mapMode){
        mapChanges(readMoves(data,objects));setMsg('Map updated. Preview the match or undo this edit.')
        setPrompt('');center(v=>v+1);setPanel('view');return
      }
      if(!response.ok||!validStudioScene(data.scene)||typeof data.focus!=='string')
        throw Error(typeof data.error==='string'?data.error:'The proposed scene was invalid. No changes made.')
      if(apply(data.scene,data.focus)){
        setMsg('AI edit ready. Undo to revert or preview it in the game.');setPrompt('');center(v=>v+1);setPanel('view')
      }else setIssue('No changes made. Try a more specific description.')
    }catch(e){setIssue(e instanceof Error?e.message:'Check usage before retrying.')}
    finally{setPending(false);refresh()}
  }
  const field=useRef<HTMLInputElement>(null)
  const tabs=[['view','View',Box],['layers','Layers',Layers],['properties','Inspect',SlidersHorizontal]] as const
  return createPortal(<dialog className="j3-editor" ref={dialog} aria-label="3D Studio"
    onCancel={e=>{e.preventDefault();requestClose()}}
    onKeyDown={e=>{
      if(menu||e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)return
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();history(e.shiftKey?1:-1)}
      if(e.key.toLowerCase()==='f'&&!e.ctrlKey&&!e.metaKey)center(v=>v+1)
    }}>
    <header className="j3-top">
      <Boxes className="j3-logo"/><h2>3D Studio</h2><span className="j3-title">{game.title}</span>
      <div className="j3-history">
        <button aria-label="Undo" disabled={!at||locked} onClick={()=>history(-1)}><Undo2/></button>
        <button aria-label="Redo" disabled={at===frames.length-1||locked} onClick={()=>history(1)}><Redo2/></button>
        <button aria-label="3D guide" onClick={()=>setMenu('help')}><CircleHelp/></button>
      </div>
      <button className="j3-play" disabled={pending} aria-pressed={running} onClick={()=>{run(!running);setPanel('view')}}>
        {running?<Square/>:<Play/>}<span>{running?'Stop':'Simulate'}</span></button>
      <button className="j3-primary" data-testid="studio3d-preview" disabled={pending||!dirty} onClick={tryGame}>
        <Gamepad2/><span>Preview</span><span className="j3-wide">in game</span></button>
      <button aria-label="Close 3D Studio" disabled={pending} onClick={requestClose}><X/></button>
    </header>
    <div className="j3-mobile">{tabs.map(([key,name,Icon])=>
      <button key={key} aria-pressed={panel===key} onClick={()=>setPanel(key)}><Icon/>{name}</button>)}</div>
    <main className="j3-main">
      <aside className="j3-layers" hidden={mobile&&panel!=='layers'}>
        {arena?<div className="j3-mode">
          <button aria-pressed={mapMode} onClick={()=>pickMap('')} disabled={locked}><Gamepad2/>Map</button>
          <button aria-pressed={!mapMode} onClick={()=>choose(selected)} disabled={locked}><Layers/>Objects</button>
        </div>:<div className="j3-heading"><Layers/>Layers<span>{scene.nodes.length} / 64</span></div>}
        <button className="j3-add" data-testid="studio3d-add" disabled={locked} onClick={()=>setMenu('add')}><Plus/>Add object</button>
        {mapMode?<BattlefieldList objects={objects} selected={handle!} disabled={locked}
          select={id=>{pickMap(id);if(mobile)setPanel('properties')}} focus={()=>center(v=>v+1)}/>:<div className="j3-tree">
          <button aria-pressed={!selected} onClick={()=>choose('')}><Folder/>Scene</button>
          {tree(scene.nodes).map(({node:n,depth})=>
            <button key={n.id} disabled={locked} aria-pressed={n.id===selected} style={{paddingLeft:14+depth*12}}
              onClick={()=>{choose(n.id);if(mobile)setPanel('properties')}} onDoubleClick={()=>center(v=>v+1)}>
              {n.hidden?<EyeOff/>:n.kind==='group'?<Folder/>:<Box style={{color:n.color}}/>}<span>{n.name}</span>
            </button>)}
          {!scene.nodes.length&&<p>Place objects over the game layout. Double-click a layer to focus it.</p>}
        </div>}
        <div className="j3-library">
          {!mapMode&&<><small>{(size(scene)/1024).toFixed(1)} / 24 KB</small>
          <SceneMarket disabled={locked} scene={scene} selected={selected} game={game} onChange={(s,id)=>{if(!locked&&apply(s,id??'')){center(v=>v+1);setPanel('view')}}}/></>}
          {mapMode&&arena?<FieldPanel arena={arena} scene={scene} locked={locked} busy={setPending} apply={result=>{
            record({scene:result.scene,arena:result.arena,handle:result.focus,selected:''})
            setPanel('view');setMsg('Blender edits applied. Preview in game to save a version, or Undo to revert.')
          }}/>:<BlenderExport scene={scene} selected={selected}/>}
        </div>
      </aside>
      <section className="j3-stage" hidden={mobile&&panel!=='view'}>
        <div className="j3-board">
          <Viewport world={layout} scene={scene} selected={mapMode?'':selected} running={running} select={choose}
            mapSelection={handle} selectMap={pickMap} moveMap={moveMap}
            commit={change} tool={tool} focus={focus} grid={grid} guide={guide} snap={snap} disabled={pending||!!menu}/>
          {!running&&<div className="j3-toolbar">
            {arena&&mobile&&<button disabled={locked} className="j3-switch" aria-label={mapMode?'Switch to objects':'Switch to map'}
              onClick={()=>mapMode?choose(selected):pickMap('')}>{mapMode?'Objects':'Map'}<ArrowRight/></button>}
            {mapMode?<button disabled={locked} aria-label="Add map feature" onClick={()=>setMenu('add')}><Plus/><span>Add feature</span></button>:tools.map(([key,name,Icon])=><button key={key} aria-label={name} title={name} aria-pressed={tool===key} onClick={()=>setTool(key)}><Icon/><span>{name}</span></button>)}
            <i/>
            <button title="Snap to grid" aria-label="Snap to grid" aria-pressed={snap} onClick={()=>setSnap(!snap)}><Magnet/></button>
            <button title="Show grid" aria-label="Show grid" aria-pressed={grid} onClick={()=>showGrid(!grid)}><Grid3X3/></button>
            <button title="Focus selection (F)" aria-label="Focus selection" onClick={()=>center(v=>v+1)}><Focus/></button>
          </div>}
          <div className="j3-status">
            {!running&&!mapMode&&<button className="j3-new" aria-label="Add object" disabled={locked} onClick={()=>setMenu('add')}><Plus/></button>}
            {mapMode?<button disabled={locked} onClick={()=>{if(mobile)setPanel('properties');else center(v=>v+1)}}><Focus/>{item?.label??'Battlefield'}</button>:
              <button aria-label="Game guide" aria-pressed={guide} onClick={()=>showGuide(!guide)}><Gamepad2/>Game guide</button>}
            {!running&&node?.kind==='terrain'&&(['raise','lower'] as const).map(key=>
              <button key={key} aria-pressed={tool===key} onClick={()=>setTool(key)}><Mountain/>{title(key)}</button>)}
            {running?<span>Simulating scene</span>:<span className="j3-wide">{mapMode?'Drag a marker to move it':'Drag to orbit · Scroll to zoom'}</span>}
          </div>
        </div>
        <form className="j3-prompt" onSubmit={e=>{e.preventDefault();void ask()}}>
          <div><Sparkles/><strong>{mapMode?item?'Edit '+item.label:'Edit battlefield':node?'Edit '+node.name:'Create with AI'}</strong><small>1 AI request</small></div>
          <div><input aria-label="Describe a 3D edit" maxLength={1200} value={prompt} disabled={locked}
            onChange={e=>setPrompt(e.target.value)}
            placeholder={mapMode?item?'Move it 10 units east…':'Move the blue mid tower to X 380, Y 620…':node?'Make it twice as tall and give it a gold finish…':'Add a watchtower and two pine trees…'}/>
            <button className="j3-primary" aria-label="Ask AI" disabled={locked||!prompt.trim()}>{pending?'Editing…':<ArrowRight/>}</button></div>
        </form>
      </section>
      <aside className="j3-inspector" hidden={mobile&&panel!=='properties'}>
        <div className="j3-heading"><SlidersHorizontal/>Inspector<span>{mapMode?'Map':node?title(node.kind):'Scene'}</span></div>
        <fieldset disabled={locked}>
          {mapMode?<MapInspector key={item?item.id+'-'+item.x+'-'+item.y:'map'} item={item} move={moveMap} changed={mapChanged} add={addFeature}
            reset={()=>record({arena:initial.arena,scene,selected,handle:''})} remove={()=>{if(item)try{mapChanges([{op:'remove',id:item.id}])}catch(e){setIssue((e as Error).message)}}}/>:
          <Inspector key={node?.id??''} node={node} scene={scene} change={change} update={part=>apply({...scene,...part})}
            remove={()=>setMenu('remove')} duplicate={duplicate}/>}
        </fieldset>
      </aside>
    </main>
    {(issue||msg)&&<div role={issue?'alert':'status'} className="j3-toast">{issue||msg}<button aria-label="Dismiss" onClick={()=>{setIssue('');setMsg('')}}><X/></button></div>}
    {menu&&<div className="j3-fade" onClick={e=>{if(!pending&&e.target===e.currentTarget)setMenu(undefined)}}>
      <div role="dialog" aria-label="Scene options" className="j3-menu">
        <button disabled={pending} aria-label="Close options" onClick={()=>setMenu(undefined)}><X/></button>
        {menu==='add'?<>
          <h3>Add object</h3>
          {arena&&<section className="j3-features"><h4>Battlefield · affects gameplay</h4><div>
            {features.map(kind=><button key={kind} data-testid={'feature-'+kind} onClick={()=>addFeature(kind)}><MapIcon kind={kind}/>{title(kind)}</button>)}
          </div><h4>Decorative objects</h4></section>}
          {groups.map(([name,list])=><section key={name}><h4>{name}</h4>
            <div>{kinds.filter(k=>list.split(' ').includes(k)).map(k=><button key={k} data-testid={'add-'+k} onClick={()=>add(k)}>
              <Box/>{title(k)}</button>)}</div></section>)}
          <button onClick={()=>{setModelError('');setMenu('model')}}><Sparkles/>Generate or reuse a model</button>
          <button onClick={()=>field.current?.click()}>Load Jotcade model JSON<ChevronRight/></button>
          <input ref={field} hidden type="file" accept=".json" onChange={async e=>{
            const file=e.target.files?.[0]
            if(!file)return
            try{
              if(file.size>modelByteLimit)throw Error()
              const model=JSON.parse(await file.text())
              if(!isModelSpec(model)||model.version!==1)throw Error()
              add('model',model)
            }catch{setMenu(undefined);setIssue('Choose a Jotcade v1 model. Import GLB files in Art Studio.')}
          }}/>
        </>:menu==='model'?<>
          <h3>3D models</h3>
          <div className="j3-model">
            <textarea aria-label="3D model idea" rows={3} maxLength={600} value={modelPrompt} disabled={pending}
              onChange={e=>setModelPrompt(e.target.value)} placeholder="A brass diving bell with three glowing windows…"/>
            <select aria-label="3D model style" value={style} disabled={pending} onChange={e=>setStyle(e.target.value)}>
              {modelStyles.map(s=><option key={s}>{s}</option>)}
            </select>
            <p>Each generated model uses one paid AI request. Reuse a saved model for free.</p>
            <button className="j3-primary" disabled={pending||modelPrompt.trim().length<4}
              onClick={()=>void makeModel()}><Sparkles/>{pending?'Loading model…':'Generate model'}</button>
            {modelError&&<p role="alert">{modelError}</p>}
            {assets.length>0&&<h4>Model library</h4>}
            {assets.map(asset=><button key={asset.id} disabled={pending} onClick={()=>void makeModel(asset)}>
              <Box/>{asset.prompt.slice(0,70)}</button>)}
          </div>
        </>:menu==='help'?<>
          <h3>Working in 3D</h3>
          {arena?<p>Use Map to move towers, cores, lane bends and terrain in a match. Use Objects to add decorative models, lights and effects. Map units increase east and south.</p>:
          <p>The game guide shows the original layout as a reference. Edit the layers you add here. The game’s rules and player controls stay in Studio.</p>}
          <p>Drag to orbit, right-drag to pan and scroll to zoom. On a touch screen, use two fingers to zoom or pan. Select an object and drag an axis to transform it.</p>
          <p>Simulate checks the scene’s motion and physics. Preview in game opens a playable draft. Choose Apply changes in Chat to save a version.</p>
          <button onClick={()=>setMenu(undefined)}><Check/>Got it</button>
        </>:<>
          <h3>{menu==='remove'?'Remove this layer?':'Discard scene changes?'}</h3>
          <p>{menu==='remove'?'Child objects will also be removed. You can undo this.':'Preview in game first if you want to save your changes.'}</p>
          <div><button onClick={()=>setMenu(undefined)}>Cancel</button><button className="j3-primary" onClick={()=>{
            if(menu==='close')close()
            else if(node){
              const remove=descendants(scene.nodes,node.id)
              apply({...scene,nodes:scene.nodes.filter(n=>!remove.has(n.id))},'');setMenu(undefined)
            }
          }}>{menu==='close'?'Discard':'Remove'}</button></div>
        </>}
      </div>
    </div>}
  </dialog>,document.body)
}
