import {useEffect,useMemo,useRef,useState} from 'react'
import {ArrowRight,Box,Check,ImagePlus,LoaderCircle,PencilLine,RotateCcw,Sparkles,Trash2} from 'lucide-react'
import {generateFigure,getFigure,listArtwork,takesFigures,type ArtAsset,type Artwork,type FigureTier} from '../artwork'
import type {ArenaSpec} from '../arena/types'
import type {GameConfig} from '../catalog'
import {coins as amount,figureCeiling,heldNote} from '../coins'
import {changeModels,modelSwaps} from '../creative/free/castModels'
import {ModelPicture} from '../creative/free/ModelPicker'
import type {CreativeProject} from '../creative/types'
import type {ModelData} from '../models3d/format'
import {Modal} from '../ui'
import {readDrawing} from './drawing'
import {recipeModel} from './model'
import type {Recipe} from './recipe'
import {figureStage,type FigureStage} from './stage'
import {castOf,giveModel,hasRoom,modelOf,slotOf,targetsOf,withCast} from './targets'
import './figure-studio.css'

const ideas=['A round robot with one wheel and a smiling screen','A purple dragon with tiny wings and a striped belly','A pirate cat with an eye patch and a short sword','A red fire truck with a ladder']
const moves:[string,string][]=[['idle','Standing'],['walk','Walking'],['run','Running'],['jump','Jumping'],['attack','Attacking'],['cast','Casting'],['cheer','Cheering'],['hit','Getting hit'],['die','Falling']]
const said=(reason:unknown)=>reason instanceof Error&&reason.name==='Error'?reason.message:'No answer came. Look in My models before you try again.'

/** A model that turns with the mouse or a finger and shows its moves. */
function Turntable({stage,data,name}:{stage:FigureStage;data:ModelData;name:string}){
  const canvas=useRef<HTMLCanvasElement>(null),view=useRef({yaw:.55,pitch:.24,held:false,x:0,y:0})
  const [clip,play]=useState('idle')
  const shown=moves.filter(([id])=>data.clips.has(id))
  useEffect(()=>{
    const still=matchMedia('(prefers-reduced-motion: reduce)').matches,began=performance.now()
    let frame=0,last=0
    const draw=(now:number)=>{
      frame=requestAnimationFrame(draw)
      const seen=view.current,seconds=(now-began)/1000,move=data.clips.get(clip)
      if(now-last<15)return
      if(!still&&!seen.held)seen.yaw+=Math.min(.05,(now-last)/1000)*.45
      last=now
      // A single move is shown again after a short rest.
      const time=still?0:move&&!move.loop?seconds%(move.seconds+.7):seconds
      if(canvas.current)stage.draw(canvas.current,data,{yaw:seen.yaw,pitch:seen.pitch,clip,seconds:time})
    }
    frame=requestAnimationFrame(draw)
    return ()=>cancelAnimationFrame(frame)
  },[stage,data,clip])
  const turn=(x:number,y=0)=>{const v=view.current;v.yaw+=x;v.pitch=Math.max(-.2,Math.min(1.2,v.pitch+y))}
  return <div className="figure-view">
    <canvas ref={canvas} width={720} height={600} role="img" aria-label={name} tabIndex={0}
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);Object.assign(view.current,{held:true,x:e.clientX,y:e.clientY})}}
      onPointerMove={e=>{const v=view.current;if(!v.held)return;turn((e.clientX-v.x)*-.01,(e.clientY-v.y)*.006);v.x=e.clientX;v.y=e.clientY}}
      onPointerUp={()=>{view.current.held=false}} onPointerCancel={()=>{view.current.held=false}}
      onKeyDown={e=>{const step={ArrowLeft:-.2,ArrowRight:.2}[e.key];if(step){e.preventDefault();turn(step)}}}/>
    {shown.length>1&&<div className="figure-moves" role="group" aria-label="Moves">
      {shown.map(([id,label])=><button type="button" key={id} aria-pressed={id===clip} onClick={()=>play(id)}>{label}</button>)}
    </div>}
  </div>
}
function Small({id,stage,find}:{id:string;stage:FigureStage;find:(id:string)=>Promise<Recipe>}){
  const canvas=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    let active=true
    const watch=new IntersectionObserver(([seen])=>{
      if(!seen.isIntersecting)return
      watch.disconnect()
      void find(id).then(recipe=>{if(active&&canvas.current)stage.draw(canvas.current,recipeModel(recipe),{yaw:.55,pitch:.24})}).catch(()=>{/* The name is still there. */})
    })
    if(canvas.current)watch.observe(canvas.current)
    return ()=>{active=false;watch.disconnect()}
  },[id,stage,find])
  return <canvas ref={canvas} width={144} height={132} aria-hidden="true"/>
}

type Props={
  config:GameConfig;artwork?:Artwork;prompt?:string;focus?:string
  /** Undefined for accounts that create without coins. */
  wallet?:number;held?:number;unavailable?:string;getCoins:()=>void;spent:()=>void
  close:()=>void
  preview:(next:{artwork:Artwork;/** What the game calls the figures that changed. */names:Record<string,string>;creative?:CreativeProject;slots?:ArenaSpec['modelSlots']})=>void
}
/** Makes 3D models from words or a drawing and puts them in the game. */
export default function FigureStudio({config,artwork={},prompt='',focus,wallet,held,unavailable,getCoins,spent,close,preview}:Props){
  const world='kind' in config&&config.kind==='world'?config:undefined,arena=world?.arena
  const first=useMemo(()=>castOf(config,artwork),[artwork,config])
  const targets=useMemo(()=>{
    const all=targetsOf(config),wanted=({kind,figure}:typeof all[number])=>Number(!!focus&&(kind??first.models[figure??''])===focus)
    return all.sort((a,b)=>wanted(b)-wanted(a))
  },[config,focus,first])
  const [cast,setCast]=useState(first),[words,write]=useState(prompt.length<=800?prompt:''),[drawing,setDrawing]=useState(''),[tier,setTier]=useState<FigureTier>('medium')
  const [assets,setAssets]=useState<ArtAsset[]>([]),[loading,setLoading]=useState(true),[open,setOpen]=useState<{id:string;recipe:Recipe}>()
  const [change,setChange]=useState(''),[busy,setBusy]=useState<''|'make'|'change'>(''),[error,setError]=useState(''),[note,setNote]=useState(''),[instead,setInstead]=useState('')
  const [stage,setStage]=useState<FigureStage>(),alive=useRef(true),result=useRef<HTMLElement>(null)
  const recipes=useRef(new Map<string,Promise<Recipe>>())
  const [find]=useState(()=>(id:string)=>{
    let recipe=recipes.current.get(id)
    if(!recipe){recipe=getFigure(id);recipes.current.set(id,recipe);recipe.catch(()=>recipes.current.delete(id))}
    return recipe
  })
  useEffect(()=>{
    alive.current=true
    let made:FigureStage|undefined
    try{made=figureStage();setStage(made)}catch{setError('This browser cannot show 3D models. You can still make them.')}
    return ()=>{alive.current=false;made?.dispose()}
  },[])
  useEffect(()=>{
    void listArtwork().then(all=>{
      if(!alive.current)return
      const mine=all.filter(asset=>asset.slot==='figure')
      setAssets(old=>[...old,...mine.filter(asset=>!old.some(one=>one.id===asset.id))])
      const now=targetsOf(config).map(target=>modelOf(target,first)).find(id=>mine.some(asset=>asset.id===id))
      if(now)void show(now)
    }).catch(reason=>{if(alive.current)setError(said(reason))}).finally(()=>{if(alive.current)setLoading(false)})
  // The library is read once for each opening.
  },[])
  async function show(id:string){
    try{const recipe=await find(id);if(alive.current){setOpen({id,recipe});setChange('');setError('');setNote('');setInstead('')}}
    catch{if(alive.current)setError('This model could not be opened.')}
  }
  async function add(file?:File){
    if(!file)return
    setError('')
    try{const picture=await readDrawing(file);if(alive.current)setDrawing(picture)}catch(reason){setError(said(reason))}
  }
  const price=figureCeiling(tier),poor=wallet!==undefined&&wallet<price
  async function make(kind:'make'|'change'){
    if(busy||poor||unavailable)return
    setBusy(kind);setError('');setNote('');setInstead('')
    try{
      const made=await generateFigure(kind==='change'?{prompt:change.trim(),tier,base:open!.recipe}:{prompt:words.trim(),tier,...(drawing?{picture:drawing}:{})})
      recipes.current.set(made.asset.id,Promise.resolve(made.recipe))
      if(!alive.current)return
      setAssets(all=>[made.asset,...all])
      // A changed model takes the place of the one it came from.
      if(kind==='change')setCast(now=>targets.reduce((next,target)=>modelOf(target,next)===open!.id?giveModel(target,next,made.asset.id,config):next,now))
      setOpen({id:made.asset.id,recipe:made.recipe});setChange('')
      setInstead(made.note??'');setNote('Saved in My models.'+(made.coins?' It used '+amount(made.coins)+'.':''))
      requestAnimationFrame(()=>result.current?.scrollIntoView({block:'nearest',behavior:'smooth'}))
    }catch(reason){if(alive.current)setError(said(reason))}
    finally{spent();if(alive.current)setBusy('')}
  }
  const changed=targets.filter(target=>modelOf(target,cast)!==modelOf(target,first)),own=targets.filter(target=>modelOf(target,cast))
  function use(){
    let creative:CreativeProject|undefined
    if(world?.creative?.format==='3d'){
      // The own model comes before a library model that was chosen by hand.
      const swaps=new Map(modelSwaps(world.creative))
      for(const {kind,figure} of changed)swaps.delete(kind??cast.models[figure??'']??'')
      const next=withCast(changeModels(world.creative,swaps),cast)
      if(next!==world.creative)creative=next
    }
    const names=Object.fromEntries(changed.flatMap(target=>{const slot=slotOf(target,cast)??slotOf(target,first);return slot&&target.figure?[[slot,target.label]]:[]}))
    preview({artwork:cast.artwork,names,...(creative?{creative}:{}),...(arena?{slots:cast.slots}:{})})
  }
  const data=useMemo(()=>open&&recipeModel(open.recipe),[open]),ready=words.trim().length>0||!!drawing
  const cost=wallet===undefined?'One AI request.':'Up to '+amount(price)+'. You pay only for what it uses.'
  return <Modal title="3D models" close={close}>
    <div className="figure-studio">
      <div className="figure-columns">
        <section aria-label="New model">
          <label htmlFor="figure-words">What should it be?</label>
          <textarea id="figure-words" value={words} maxLength={800} rows={3} dir="auto" disabled={!!busy}
            placeholder={drawing?'Optional: say what the drawing shows':'A pirate cat with an eye patch and a short sword'} onChange={e=>write(e.target.value)}/>
          {!drawing&&<div className="figure-ideas" role="group" aria-label="Ideas">{ideas.map(idea=><button type="button" key={idea} onClick={()=>write(idea)}>{idea}</button>)}</div>}
          {drawing?<div className="figure-drawing"><img src={drawing} alt="Your drawing"/><button type="button" disabled={!!busy} onClick={()=>setDrawing('')}><Trash2 aria-hidden="true"/>Remove</button></div>:
            <label className="figure-upload"><ImagePlus aria-hidden="true"/><span>Add a drawing or a photo</span>
              <input type="file" accept="image/*" disabled={!!busy} onChange={e=>{void add(e.target.files?.[0]);e.target.value=''}}/></label>}
          <small>The picture is used once to make the model and is not kept. Photos of people do not work.</small>
          <div className="figure-tiers" role="group" aria-label="Quality">
            {([['medium','Standard','Quick'],['complex','Detailed','More parts, takes longer']] as const).map(([id,label,hint])=>
              <button type="button" key={id} aria-pressed={id===tier} disabled={!!busy} onClick={()=>setTier(id)}><b>{label}</b><small>{hint}</small></button>)}
          </div>
          <button type="button" className="primary" disabled={!ready||!!busy||poor||!!unavailable} onClick={()=>void make('make')}>
            {busy==='make'?<LoaderCircle className="figure-wait" aria-hidden="true"/>:<Sparkles aria-hidden="true"/>}{busy==='make'?'Making the model…':'Make the model'}</button>
          <small>{busy?'This takes up to a minute. If you close this window, the model still goes to My models.':cost}</small>
          {poor&&<p className="figure-poor">You have {amount(wallet)}. {heldNote(price,wallet,held)??<button type="button" onClick={getCoins}>Get coins</button>}</p>}
          {unavailable&&<p role="status">{unavailable}</p>}
          {error&&<p role="alert">{error}</p>}
        </section>
        <section ref={result} aria-label="Model">
          {open&&data?<>
            <h3><bdi>{open.recipe.name}</bdi></h3>
            {stage&&<Turntable key={open.id} stage={stage} data={data} name={open.recipe.name}/>}
            {instead&&<p role="status"><bdi dir="auto" translate="no">{instead}</bdi></p>}
            {note&&<p role="status">{note}</p>}
            <form className="figure-change" onSubmit={e=>{e.preventDefault();if(change.trim())void make('change')}}>
              <label htmlFor="figure-change">Change this model</label>
              <div><input id="figure-change" value={change} maxLength={400} dir="auto" disabled={!!busy} placeholder="Longer ears and a green scarf" onChange={e=>setChange(e.target.value)}/>
                <button type="submit" disabled={!change.trim()||!!busy||poor||!!unavailable}>{busy==='change'?<LoaderCircle className="figure-wait" aria-hidden="true"/>:<PencilLine aria-hidden="true"/>}Make the change</button></div>
            </form>
            {!!targets.length&&<fieldset><legend>Use it in the game for</legend>
              <div className="figure-targets">{targets.map(target=>{
                const now=modelOf(target,cast),on=now===open.id
                return <button type="button" key={target.id} aria-pressed={on} disabled={!on&&!hasRoom(target,cast)} onClick={()=>setCast(giveModel(target,cast,on?undefined:open.id,config))}>
                  {target.kind&&<ModelPicture kind={target.kind}/>}<span>{target.named?<bdi translate="no">{target.label}</bdi>:target.label}{now&&!on?<small>Own model</small>:target.role&&<small>{target.role==='player'?'Player':'Opponent'}</small>}</span>{on&&<Check aria-hidden="true"/>}</button>
              })}</div>
              {arena?<small>Up to three heroes can have their own model.</small>:!targets[0].named&&takesFigures(config)&&<small>Is somebody missing? Ask in Chat to draw them with a 3D model. Then they appear here.</small>}
            </fieldset>}
          </>:<div className="figure-empty"><Box aria-hidden="true"/><p>Your model appears here. It can walk, run and jump right away.</p></div>}
        </section>
      </div>
      {(loading||!!assets.length)&&<section aria-label="My models">
        <h3>My models</h3>
        {loading&&!assets.length&&<p role="status">Loading…</p>}
        <div className="figure-shelf">{assets.map(asset=><button type="button" key={asset.id} aria-pressed={asset.id===open?.id} onClick={()=>void show(asset.id)}>
          {stage&&<Small id={asset.id} stage={stage} find={find}/>}<bdi>{asset.prompt}</bdi></button>)}</div>
      </section>}
      <footer>
        <small>{own.length?own.length+(own.length===1?' figure has its own model.':' figures have their own model.'):'The game keeps its models until you choose one.'}</small>
        {!!own.length&&<button type="button" className="outline" disabled={!!busy} onClick={()=>setCast(now=>own.reduce((next,target)=>giveModel(target,next,undefined,config),now))}><RotateCcw aria-hidden="true"/>Use the original models</button>}
        <button type="button" className="primary" disabled={!changed.length||!!busy} onClick={use}>Preview changes<ArrowRight aria-hidden="true"/></button>
      </footer>
    </div>
  </Modal>
}
