import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Blocks, Box, Check, ChevronRight, Coins, Image, Layers, Library, LoaderCircle, Mountain, Paintbrush, Palette,
  Pause, PencilRuler, Play, RotateCcw, ScanFace, Skull, Sparkles, Trees, UserRound, X,
} from 'lucide-react'
import {
  artSlots, artStyles, artUrl, generateArtwork, heroOf, isFigureSlot, isHeroSlot, isModelSlot, isPortraitSlot, modelStyles, portraitSlot, shelf,
  type ArtAsset, type ArtSlot, type Artwork, type ModelSlot,
} from './artwork'
import { ModelPreview, ModelThumbnail, useModelStudio } from './ModelPreview'
import { modelTargets } from './creative/modelTargets'
import {artworkBrief,projectDirection} from './graphicsDirector'
import {ReferencePalette} from './graphics/ReferencePalette'
import {defaultScene,readScene} from './studio3d/scene'
import {getHero,rosterNames} from './arena/catalog'
import {modelLabel} from './models3d/labels'
import type {ArenaSpec} from './arena/types'
import type { Project } from './projects'
import { api } from './projects'
import {SpriteImporter} from './SpriteImporter'
import './art-studio.css'
import type {ModelSpec} from './modelSpec'
import {conceptOnly,copyPack,directedPrompt,isSingleImage,lookBrief,lookExamples,supportedActions,type ArtPack} from './artPack'
import {PromoCard} from './PromoCard'

const slots = {
  background: { name:'Background', icon:Mountain, match:/\b(background|sky|fundal|cer)\w*/, example:'Distant mountain peaks, a giant apricot sun and a valley of mist' },
  hero: { name:'Hero', icon:UserRound, match:/\b(hero|character|player|erou|personaj|jucator)\w*/, example:'A blue fox courier with a golden scarf and a tiny leather satchel' },
  enemy: { name:'Enemy', icon:Skull, match:/\b(enem|monster|inamic|dusman|monstru)\w*/, example:'A floating brass sentry with a single glowing red eye' },
  pickup: { name:'Pickup', icon:Coins, match:/\b(pickup|coin|gem|moned|cristal)\w*/, example:'A gold coin with a raised four-point star and a shiny rim' },
  platform: { name:'Platform', icon:Layers, match:/\bplatform\w*/, example:'A floating slab of dark stone with a bright mossy edge' },
  decoration: { name:'Decoration', icon:Trees, match:/\b(decor|tree|copac|vegetat)\w*/, example:'A small cluster of violet mushrooms and glowing grass' },
  texture: { name:'Texture', icon:Blocks, match:/\b(textur|wall|surface|peret|perete|zid)\w*/, example:'Seamless industrial steel panels with weathered edges and small rivets' },
  portrait: { name:'Hero portrait', icon:ScanFace, match:/\b(portrait|portret|headshot|selection|selecti|poze|chip|fata)\w*/, example:'A weathered frontier ranger with a silver star, a wide-brimmed hat and calm grey eyes' },
  modelHero: { name:'Hero 3D', icon:UserRound, match:/\b(hero|character|player|erou|personaj|jucator)\w*/, example:'A small astronaut with a round teal visor, orange boots and a jetpack' },
  modelEnemy: { name:'Enemy 3D', icon:Skull, match:/\b(enem|monster|guard|sentry|inamic|dusman|monstru|paznic|gardian)\w*/, example:'A brass beetle guard with glowing red eyes, steel claws and two horns' },
  // Made and chosen in windows of their own. Art Studio only lists the change.
  figure: { name:'3D model', icon:Box, match:/$^/, example:'' },
  splash: { name:'Hero painting', icon:ScanFace, match:/$^/, example:'' },
  skills: { name:'Ability icons', icon:Sparkles, match:/$^/, example:'' },
  modelProp: { name:'Object 3D', icon:Box, match:/\b(object|props?\b|pickup|coin|orb|gem|crate|key|obiect|moned|cristal|cutie|lada|chei|cartel)\w*/, example:'A floating amber crystal with two small gold rings and a navy base' },
}

const poses = ['Idle','Run','Jump','Attack']
const tips: Partial<Record<ArtSlot,string>> = {
  hero:'Four poses per image. Your game uses the poses it supports.',
  enemy:'Changes regular enemies. Bosses keep their own artwork.',
  pickup:'Remove the image to restore the original collectibles.',
  decoration:'Decorations have no effect on movement or collisions.',
  texture:'Describe a seamless material that repeats across surfaces.',
  portrait:'Shown when players choose a hero, on the score table and next to the health bar. The 3D hero stays the same. Remove the picture to use the portrait drawn from the 3D costume.',
}
// Mirror the renderer's sky precedence without loading Three.js in the editor.
// A hidden image can still be useful in a collection or after a scene edit.
function visibilityNote(slot:ArtSlot,config:Project['config']){
  if((slot!=='background'&&slot!=='texture')||!('kind' in config)||config.kind!=='world')return
  const sky=slot==='background'&&readScene(config)?.sky
  const original=defaultScene().sky
  const world=config.atmosphere||config.creative?.format==='3d'&&config.creative.environments?.length
  const partial=config.scene3d&&config.stages?.some(stage=>stage.environment)?'stages':
    !config.creative?.format&&config.creative?.environments?.length?'maps':undefined
  if(sky&&sky.toLowerCase()!==original){
    const instruction='In 3D Studio → World lighting, set Sky to '+original+', then preview and apply.'
    return 'The custom sky hides this background. '+instruction+
      (world?' Also choose Environment → Reset to default.':
       partial?' On '+partial+' with custom environments, also choose Environment → Reset to default.':'')
  }
  if(world)return 'The custom environment hides this '+slot+'. Choose Environment → Reset to default to show it.'
  if(partial)return 'Custom environments hide this '+slot+' on the affected '+partial+'. Choose Environment → Reset to default for those '+partial+' to show it.'
}
function artworkTip(slot:ArtSlot,config:Project['config']) {
  if (!isModelSlot(slot) || !('kind' in config) || config.kind!=='world') return tips[shelf(slot) as ArtSlot]
  if(config.arena)return slot==='modelProp'?'Use a self-contained character file or a generated figurine for this slot.':'This hero will use the custom model in 3D battles. Stats, attacks and collisions stay the same. Remove it to restore the original outfit and visible upgrades.'
  if (config.creative) {
    const target=modelTargets(config.creative)[slot]
    if (target) return 'Replaces every '+(target==='npc'?'NPC':target)+' model. Game rules and collisions stay the same.'
  }
  if (slot==='modelHero') return 'Replaces the player in third-person view. Switch views with C or the camera button.'
  if (slot==='modelEnemy') return config.scene3d?.maze ? 'Replaces all maze guards.' : 'Replaces enemies and bosses across all stages.'
  return config.scene3d?.maze ? 'Replaces the keycards you collect to unlock doors.' : 'Replaces collectible coins across all stages.'
}
const price = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:6})
type Form = { prompt:string; style:string }
type Props = {
  game:Project
  prompt:string
  onClose:()=>void
  onPreview:(artwork:Artwork,assignments?:ArenaSpec['modelSlots'])=>void
  /** Opens the window that makes 3D models from words or a drawing. */
  onFigures?:()=>void
  /** Opens the window that paints all heroes of a lane battle in one style. */
  onPaint?:()=>void
}

/** `names`: what the game calls a figure that borrows a name of the library, and what it calls each hero. */
export function artChanges(before:Artwork={},after:Artwork={},names:Record<string,string>={}) {
  const own=[...new Set([...Object.keys(before),...Object.keys(after)])] as ArtSlot[]
  const changed=[...Object.keys(slots) as ArtSlot[],...own.filter(slot=>isHeroSlot(slot)||isFigureSlot(slot))].filter(slot=>before[slot]!==after[slot])
  const row=(slot:ArtSlot,label:string)=>({label,from:before[slot]?'Custom':'Default',
    to:after[slot] ? (before[slot]?(isModelSlot(slot)||isFigureSlot(slot)?'New model':'New artwork'):'Custom') : 'Default'})
  // The face, the painting and the icons of one hero are one line.
  const heroes=new Map(changed.flatMap(slot=>isHeroSlot(slot)?[[heroOf(slot),slot] as const]:[]))
  return [...changed.filter(slot=>!isHeroSlot(slot)).map(slot=>
      row(slot,slots[shelf(slot)].name+(isFigureSlot(slot)?' · '+(names[slot]??modelLabel(slot.slice(7))):isModelSlot(slot)?' model':' art'))),
    ...[...heroes].map(([hero,slot])=>row(slot,'Hero pictures · '+(names[hero]??hero)))]
}

type Look={artwork?:Artwork;arena?:ArenaSpec}
/** The pictures and models that changed. A lane battle has three places for own 3D models. They mean nothing to
 * a creator, so a model is told by the hero that fights in it. */
export function lookChanges(before:Look,after:Look,names:Record<string,string>={}) {
  const heroes={...rosterNames(before.arena),...rosterNames(after.arena)}
  const model=({artwork,arena}:Look,id:string)=>Object.entries(arena?.modelSlots??{}).flatMap(([slot,hero])=>hero===id?artwork?.[slot as ModelSlot]??[]:[])[0]
  const others=({artwork={},arena}:Look):Artwork=>Object.fromEntries(Object.entries(artwork).filter(([slot])=>!arena?.modelSlots?.[slot as ModelSlot]))
  return [
    ...Object.keys(heroes).flatMap(id=>{
      const from=model(before,id),to=model(after,id)
      return from===to?[]:[{label:slots.figure.name+' · '+heroes[id],from:from?'Custom':'Default',to:!to?'Default':from?'New model':'Custom'}]
    }),
    ...artChanges(others(before),others(after),{...names,...heroes}),
  ]
}

function Swatch({id,slot}:{id:string;slot:ArtSlot}) {
  const [pose,setPose]=useState(0)
  const [playing,setPlaying]=useState(false)
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    if (!playing) return
    const timer=setInterval(()=>setPose(value=>(value+1)%poses.length),480)
    return ()=>clearInterval(timer)
  },[playing])
  const hero=slot==='hero'
  if (failed) return <p role="alert">Couldn’t load this image. Reopen Art Studio to try again.</p>
  return <>
    <div className="art-swatch" data-slot={slot}>
      <div>
        <img data-testid="art-preview" data-pose={hero?pose:0} alt={hero ? 'Hero · '+poses[pose] : slots[shelf(slot)].name}
          src={artUrl(id)} onError={()=>{setPlaying(false);setFailed(true)}}
          style={hero ? {transform:'translate('+(pose%2*-50)+'%,'+Math.floor(pose/2)*-50+'%)'}:undefined}/>
      </div>
    </div>
    {hero && <div className="art-poses" role="group" aria-label="Hero poses">
      <button aria-label={playing?'Pause poses':'Play poses'} onClick={()=>setPlaying(!playing)}>
        {playing?<Pause/>:<Play/>}
      </button>
      {poses.map((name,i)=><button key={name} aria-pressed={pose===i}
        onClick={()=>{setPlaying(false);setPose(i)}}>{name}</button>)}
    </div>}
  </>
}

export function ArtStudio({game,prompt,onClose,onPreview,onFigures,onPaint}:Props) {
  const dialog=useRef<HTMLDialogElement>(null)
  const preview=useRef<HTMLDivElement>(null)
  const capture=useRef<(()=>HTMLCanvasElement)|null>(null)
  const pending=useRef(false)
  const studio=useModelStudio()
  // Paintings and icons of heroes have a window of their own.
  const options=useMemo(()=>artSlots(game.config).filter(key=>!isHeroSlot(key)||isPortraitSlot(key)),[game.config])
  const arena='kind' in game.config&&game.config.kind==='world'?game.config.arena:undefined
  // Start from the hero's own look, so a set of portraits matches the 3D characters.
  function portraitBrief(key:ArtSlot){
    const hero=arena&&isPortraitSlot(key)?getHero(arena,key.slice(9)):undefined
    if(!hero)return ''
    const look=hero.design?hero.design.armor+' armor, '+hero.design.weapon+', accents in '+hero.design.accent:hero.appearance??''
    return hero.name+', '+hero.role+(look?'. '+look:'')+'. Main color '+hero.color+'. Matches the '+(arena!.art?.style??arena!.theme)+' world of '+game.title.slice(0,60)+'.'
  }
  const heroName=(key:ArtSlot)=>arena&&isPortraitSlot(key)&&getHero(arena,key.slice(9))?.name||''
  const [initial]=useState(()=>{
    const text=prompt.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
    // A hero named in the message is the one whose portrait opens.
    const wanted=options.find(key=>slots[shelf(key)].match.test(text)) ?? options[0]
    return isPortraitSlot(wanted)&&options.find(key=>isPortraitSlot(key)&&text.includes(heroName(key).toLowerCase()))||wanted
  })
  const [slot,setSlot]=useState<ArtSlot>(initial)
  const [forms,setForms]=useState<Partial<Record<ArtSlot,Form>>>({})
  const [chosen,setChosen]=useState<Artwork>(game.artwork ?? {})
  const [assign,setAssign]=useState<NonNullable<ArenaSpec['modelSlots']>>(arena?.modelSlots??{})
  const [assets,setAssets]=useState<ArtAsset[]>([])
  const [packs,setPacks]=useState<ArtPack[]>([])
  const projectLook=projectDirection('kind' in game.config&&game.config.kind==='world'?game.config.creative:undefined)
  const [direction,setDirection]=useState(()=>projectLook?artworkBrief(projectLook):'')
  const [collectionName,setCollectionName]=useState(game.title.slice(0,60))
  const [mirror,setMirror]=useState(true)
  const [packMessage,setPackMessage]=useState('')
  const [packError,setPackError]=useState('')
  const saved=packs.find(p=>p.project===game.id)
  const [loading,setLoading]=useState(true)
  const [libraryError,setLibraryError]=useState('')
  const [working,setWorking]=useState(false)
  const [error,setError]=useState('')
  const [result,setResult]=useState('')
  useEffect(()=>{
    if (result) preview.current?.scrollIntoView({block:'nearest'})
  },[result])
  useEffect(()=>{
    const panel=dialog.current!
    panel.showModal()
    let active=true
    api<{assets:ArtAsset[];packs?:ArtPack[]}>('/api/artwork').then(({assets:items,packs=[]})=>{
      if(!active)return
      setAssets(current=>[...current,...items.filter(item=>!current.some(a=>a.id===item.id))])
      setPacks(packs)
      const pack=packs.find(p=>p.project===game.id)
      if(pack){
        setDirection(pack.direction)
        setCollectionName(pack.name)
      }
    }).catch(reason=>{
      if(active) setLibraryError(reason instanceof Error?reason.message:'Couldn’t load your library.')
    }).finally(()=>{if(active) setLoading(false)})
    return ()=>{active=false;panel.close()}
  },[game.id])

  const id=chosen[slot]
  const model=isModelSlot(slot)
  const styles=model?modelStyles:artStyles
  const kind=model?'3D model':'image'
  const group=shelf(slot),kindOf=slots[group]
  const name=kindOf.name.replace(' 3D','').toLowerCase()
  const tip=useMemo(()=>artworkTip(slot,game.config),[game.config,slot])
  const visibility=visibilityNote(slot,game.config)
  const tipInEditor=model || slot==='texture' || slot==='background' || group==='portrait'
  // Every hero has a portrait, but one tile is enough to reach them.
  const tiles=options.filter((key,i)=>!isPortraitSlot(key)||options.findIndex(isPortraitSlot)===i)
  const library=assets.filter(item=>item.slot===group||model&&item.slot==='figure')
  const selected=library.find(asset=>asset.id===id)
  // A face from a wide painting brings notes and a look that only the painter of the heroes knows.
  const noted=(key:ArtSlot,asset?:ArtAsset&{parent?:string})=>!asset?.parent&&conceptOnly(asset?.prompt??'')||portraitBrief(key)
  const usual=slot==='texture' ? 'Realistic materials' : group==='portrait' ? 'Painted fantasy' : styles[0]
  const {prompt:idea,style=usual}=forms[slot] ?? {prompt:(slot===initial && prompt) || noted(slot,selected),style:selected?.style}
  const form={prompt:idea,style:styles.includes(style)?style:usual}
  const generation=directedPrompt(form.prompt,direction)
  const valid=form.prompt.trim().length>0 && generation.length<=800
  const active:NonNullable<ArenaSpec['modelSlots']>={}
  if(arena)for(const key of options){
    if(chosen[key]&&isModelSlot(key)&&assign[key])active[key]=assign[key]
  }
  const changes=artChanges(game.artwork,chosen).length
  const count=changes||Number(!!arena&&options.some(key=>isModelSlot(key)&&active[key]!==arena.modelSlots?.[key]))
  const needsHero=arena&&options.some(key=>isModelSlot(key)&&chosen[key]&&!active[key])
  function update(change:Partial<Form>) {
    setForms({...forms,[slot]:{...form,...change}})
    setError('')
  }
  function choose(asset?:ArtAsset) {
    const next={...chosen}
    if (asset) {
      next[slot]=asset.id
      if(asset.slot==='figure')setError('')
      else update({prompt:noted(slot,asset),style:asset.style})
    } else {
      delete next[slot]
      update(form)
    }
    setChosen(next)
    setPackMessage('')
    setResult('')
  }
  async function savePack(){
    if(pending.current||loading||!collectionName.trim())return
    pending.current=true;setWorking(true);setPackError('');setPackMessage('')
    try{
      const {pack}=await api<{pack:ArtPack}>('/api/artwork',{savePack:{
        project:game.id,revision:saved?.revision??0,name:collectionName.trim(),direction:direction.trim(),artwork:chosen,
      }})
      setPacks([pack,...packs.filter(p=>p.project!==game.id)])
      setPackMessage('Collection saved privately. The visual brief will load next time.')
    }catch(error){setPackError((error as Error).message)}
    finally{pending.current=false;setWorking(false)}
  }
  function applyPack(pack:ArtPack){
    const next=copyPack(chosen,pack.artwork,options)
    const copied=options.filter(key=>pack.artwork[key])
    setDirection(pack.direction);setChosen(next)
    setPackMessage('Loaded the brief and '+copied.length+' compatible assets. Preview and apply to update the game.')
    setPackError('');setError('');setResult('')
    const nextForms={...forms}
    for(const key of copied){
      const asset=assets.find(a=>a.id===next[key])
      if(asset)nextForms[key]={prompt:noted(key,asset),style:asset.style}
    }
    setForms(nextForms)
  }
  async function importImage(file:File){
    if(pending.current||!isSingleImage(group))return
    pending.current=true;setWorking(true);setError('');setResult('')
    try{
      const importImage=await (await import('./importImage')).importStill(group,file,mirror)
      const {asset}=await api<{asset:ArtAsset}>('/api/artwork',{slot:group,importImage})
      setAssets(current=>[asset,...current]);choose(asset)
      setResult('Image saved to your library. No AI used.')
    }catch(error){setError(error instanceof Error&&error.name==='Error'?error.message:'Choose a valid still image.')}
    finally{pending.current=false;setWorking(false)}
  }
  async function importMesh(file:File|ModelSpec){
    if(pending.current||!isModelSlot(slot))return
    pending.current=true;setWorking(true);setError('');setResult('')
    try{
      if('size'in file&&file.size>4194304)throw Error('The file must be 4 MB or smaller.')
      const mesh='parts'in file?file:['image/png','image/jpeg','image/webp'].includes(file.type)
        ? await (await import('./imageModel')).spriteRelief(file)
        : await (await import('./importMesh')).readTexturedMesh(new Uint8Array(await file.arrayBuffer()))
      const {asset}=await api<{asset:ArtAsset}>('/api/artwork',{slot,importMesh:mesh})
      setAssets(a=>[asset,...a.filter(x=>x.id!==asset.id)])
      choose(asset);setResult('Imported into your library. No AI used.')
    }catch(e){setError(e instanceof Error&&e.name==='Error'?e.message:'Open a self-contained glTF 2.0 model.')}
    finally{pending.current=false;setWorking(false)}
  }
  async function importHero(importSheet:string){
    if(slot!=='hero'||pending.current)return
    pending.current=true;setWorking(true);setError('');setResult('')
    try{
      const {asset}=await api<{asset:ArtAsset}>('/api/artwork',{slot,importSheet})
      setAssets(items=>[asset,...items.filter(item=>item.id!==asset.id)])
      choose(asset)
      setResult('Four poses saved. Preview in your game to check the animation. No AI used.')
    }catch(e){setError(e instanceof Error?e.message:'Could not save the sprite sheet.')}
    finally{pending.current=false;setWorking(false)}
  }
  async function generate() {
    if (!valid || pending.current) return
    pending.current=true
    setWorking(true)
    setError('')
    setResult('')
    try {
      const {asset,costMicros}=await generateArtwork({slot:group,prompt:generation,style:form.style})
      setAssets(items=>[asset,...items.filter(item=>item.id!==asset.id)])
      choose(asset)
      setResult('Saved to your library.'+(costMicros!=null?' Estimated cost '+price.format(costMicros/1e6)+'.':''))
    } catch (reason) {
      setError(reason instanceof Error && reason.name==='Error' ? reason.message :
        'No '+kind+' response received. Check your library before retrying.')
    } finally {
      pending.current=false
      setWorking(false)
    }
  }

  return <dialog ref={dialog} data-testid="art-studio" className="art-studio" aria-labelledby="art-title" onCancel={onClose}>
    <header className="art-header">
      <Palette aria-hidden="true"/>
      <div><h2 id="art-title">AI Art Studio</h2><p dir="auto">{game.title}</p></div>
      <button className="icon" aria-label="Close Art Studio" onClick={onClose}><X/></button>
    </header>
    <div className="art-body">
      <details className="art-collection">
        <summary>Visual brief &amp; collections <small>{direction.trim()?'Brief active':packs.length+' saved'}</small></summary>
        <p>Save one private look per game. The brief guides new images and models. Loading a collection only replaces compatible slots in this preview.</p>
        <div className="art-recipe">
          <label>Collection name<input value={collectionName} maxLength={60} disabled={working||loading}
            onChange={e=>{setCollectionName(e.target.value);setPackMessage('')}}/></label>
          <label>Visual brief<input value={direction} maxLength={240} disabled={working||loading}
            placeholder="Copper armor, teal fabric, warm rim light"
            onChange={e=>{setDirection(e.target.value);setPackMessage('')}}/></label>
          <button className="outline" disabled={working||loading||!!libraryError||!collectionName.trim()}
            onClick={()=>void savePack()}>{saved?'Update collection':'Save collection'}</button>
        </div>
        <ReferencePalette disabled={working||loading} label="Use in visual brief" apply={look=>{
          setDirection(artworkBrief(look))
          setPackMessage('Reference colors loaded. Save this brief with the collection to reuse it.')
        }}/>
        <div className="art-presets art-looks" role="group" aria-label="Visual brief examples">
          <small>Try a palette</small>
          {projectLook&&<button type="button" className="outline" disabled={working||loading}
            aria-pressed={direction===artworkBrief(projectLook)}
            onClick={()=>{setDirection(artworkBrief(projectLook));setPackMessage('Project lighting loaded. You can edit the brief before generating.')}}>
            <span aria-hidden>{[projectLook.shadow,projectLook.light,projectLook.goal].map((color,i)=><i key={i} style={{background:color}}/>)}</span>
            Match project
          </button>}
          {lookExamples.map(look=><button key={look.name} className="outline" disabled={working||loading}
            title={lookBrief(look)} aria-pressed={direction===lookBrief(look)}
            onClick={()=>{setDirection(lookBrief(look));setPackMessage('Example loaded. Edit the brief above or save the collection.')}}>
            <span aria-hidden="true">{look.colors.map(color=><i key={color} style={{background:color}}/>)}</span>{look.name}
          </button>)}
        </div>
        {!!packs.length&&<div className="art-presets">{packs.map(pack=>
          <button key={pack.project} disabled={working} onClick={()=>applyPack(pack)} className="outline">
            {pack.name} · {options.filter(key=>pack.artwork[key]).length} compatible
          </button>)}</div>}
        {packMessage&&<p role="status">{packMessage}</p>}
        {packError&&<p role="alert">{packError}</p>}
      </details>
      <div className="art-slots" role="group" aria-label="Artwork type">
        {tiles.map(key=>{
          const type=shelf(key),Icon=slots[type].icon
          return <button key={type} data-art-slot={type} disabled={working} aria-pressed={group===type}
            onClick={()=>{if(group!==type)setSlot(key);setResult('');setError('')}}>
            <Icon aria-hidden="true"/>{slots[type].name}
            {options.some(k=>shelf(k)===type&&chosen[k]) && <Check aria-label="Custom artwork"/>}
          </button>
        })}
      </div>
      <div className="art-editor">
        <div className="art-controls">
          {arena&&isModelSlot(slot)&&<label>Use this model for
            <select data-testid="arena-model-target" value={assign[slot]??''} disabled={working}
              onChange={e=>setAssign({...assign,[slot]:e.target.value})}>
              <option value="">Choose a hero</option>
              {arena.heroes.map(id=><option key={id} value={id}
                disabled={Object.entries(active).some(([key,value])=>key!==slot&&value===id)}>
                {getHero(arena,id)!.name}
              </option>)}
            </select>
          </label>}
          {isPortraitSlot(slot)&&<label>Portrait of
            <select data-testid="portrait-hero" value={slot} disabled={working}
              onChange={e=>{setSlot(e.target.value as ArtSlot);setResult('');setError('')}}>
              {options.filter(isPortraitSlot).map(key=><option key={key} value={key}>{heroName(key)+(chosen[key]?' ✓':'')}</option>)}
            </select>
          </label>}
          {isPortraitSlot(slot)&&onPaint&&<button type="button" className="outline art-figures" disabled={working} onClick={onPaint}><Paintbrush aria-hidden="true"/>Paint all heroes in one style</button>}
          {model&&onFigures&&<button type="button" className="outline art-figures" disabled={working} onClick={onFigures}><PencilRuler aria-hidden="true"/>Make from words or a drawing</button>}
          <label>{model?'Model style':'Art style'}
            <select data-testid="art-style" value={form.style} disabled={working} onChange={e=>update({style:e.target.value})}>
              {styles.map(style=><option key={style}>{style}</option>)}
            </select>
          </label>
          {tipInEditor && tip && !visibility && <p>{tip}</p>}
          {slot==='hero'&&<SpriteImporter busy={working} save={sheet=>void importHero(sheet)}/>}
          {isSingleImage(group)&&<details className="mesh-control" key={slot}>
            <summary>Import your own {name}</summary>
            <p>Use a PNG or JPEG you can publish, up to 8 MB and 4096 × 4096. {slot==='texture'||slot==='background'||group==='portrait'?'Use an opaque image. Edges are cropped to fit.':'Use a transparent PNG for cutouts.'}</p>
            {slot==='texture'&&<label className="art-mirror"><input type="checkbox" checked={mirror} disabled={working}
              onChange={e=>setMirror(e.target.checked)}/>Mirror edges for seamless tiling</label>}
            <input type="file" aria-label={'Import '+name} accept="image/png,image/jpeg" disabled={working}
              onChange={e=>{const file=e.target.files?.[0];if(file)void importImage(file);e.target.value=''}}/>
          </details>}
          {model&&<details className="mesh-control">
            <summary>Import GLB / glTF or a sprite</summary>
            <p>Choose your own self-contained file up to 4 MB. Import a skinned character with up to six clips and eight facial morphs. Embedded base color, metal/roughness and normal maps share a 128 px atlas. Use up to four textured materials.</p>
            <p>PNG, WebP or JPEG creates a 3D pixel relief. A square sprite with transparent edges works best.</p>
            <input type="file" aria-label="Import GLB or glTF" accept=".glb,.gltf,.png,.webp,.jpg,.jpeg" disabled={working}
              onChange={e=>{const file=e.target.files?.[0];if(file)void importMesh(file);e.target.value=''}}/>
          </details>}
          <label>
            <span>Describe your {model?'3D ':''}{name} <small>{generation.length}/800</small></span>
            <textarea data-testid="art-prompt" value={form.prompt} maxLength={800} disabled={working} dir="auto"
              rows={4} placeholder={kindOf.example} onChange={e=>update({prompt:e.target.value})}/>
          </label>
          {!!direction.trim()&&<p>Includes your visual brief · {direction}</p>}
          {generation.length>800 && <p role="alert">Shorten your description and visual brief to 800 characters combined.</p>}
          {prompt && prompt!==form.prompt &&
            <button className="art-copy" disabled={working} onClick={()=>update({prompt})}>Use message from chat</button>}
          {visibility&&<p id="art-visibility" role="note" aria-live="polite">{visibility}</p>}
          <button className="outline art-generate" data-testid="art-generate" disabled={working||loading||!valid}
            aria-describedby={visibility?'art-visibility art-charge':'art-charge'} onClick={()=>void generate()}>
            {working?<><LoaderCircle aria-hidden="true"/>Working…</>:<><Sparkles aria-hidden="true"/>{id?'Regenerate':'Generate'} {kind}</>}
          </button>
          <p id="art-charge">{model ? 'Each model uses one paid AI request. Reusing models is free.' :
            'Each generation uses one paid OpenAI image request. Reusing artwork is free.'}</p>
          {error && <p role="alert">{error}</p>}
          <p role="status">{working?'You can close this window. Finished '+kind+'s stay in your library.':result}</p>
        </div>
        <div className="art-display" ref={preview}>
          <div className="art-display-title">
            <b>{kindOf.name} preview</b>
            {id && <button data-testid="art-remove" disabled={working} onClick={()=>choose()}>
              <RotateCcw aria-hidden="true"/>Remove
            </button>}
          </div>
          {id ? model ?
            <ModelPreview key={id} id={id} studio={studio} capture={capture} name={kindOf.name} character={!!arena||slot!=='modelProp'}
              actions={supportedActions(game.config,slot)} save={working?undefined:mesh=>void importMesh(mesh)}/> :
            <Swatch key={id} id={id} slot={slot}/> :
            <div className="art-empty">
              {model?<Box aria-hidden="true"/>:<Image aria-hidden="true"/>}<b>Game default</b>
              <p>Generate {model?'a 3D model':'an image'} or choose one from your library.</p>
            </div>}
          {!tipInEditor && tip && <p>{tip}</p>}
          {id&&<PromoCard key={id+'-'+chosen.background} title={game.title} slot={slot} preview={preview} capture={capture} background={chosen.background}/>}
        </div>
      </div>
      <section className="art-library">
        <h3><Library aria-hidden="true"/>My library <small>All games · {kindOf.name}</small></h3>
        {libraryError && <p role="alert">{libraryError}</p>}
        {loading && <p>Loading artwork…</p>}
        {!loading && !libraryError && !library.length && <p>Your first {model?'3D ':''}{name} {model?'model':'image'} will appear here.</p>}
        <div className="art-gallery" data-testid="art-library">
          {library.map(asset=><button key={asset.id} disabled={working} data-art-id={asset.id}
            title={asset.prompt} aria-label={'Use '+asset.style+' · '+asset.prompt} aria-pressed={id===asset.id}
            onClick={()=>choose(asset)}>
            {model ? <ModelThumbnail id={asset.id} studio={studio}/> :
              <img alt="" src={artUrl(asset.id)} loading="lazy"/>}
            <span>{asset.slot==='figure'?<bdi>{asset.prompt}</bdi>:asset.style}</span>
            {id===asset.id && <Check aria-hidden="true"/>}
          </button>)}
        </div>
      </section>
    </div>
    <footer className="art-footer">
      <p>{count>0 && <b>{count} {count===1?'change':'changes'} · </b>}Your game stays unchanged until you apply the preview.</p>
      {needsHero&&<p role="status">Choose a different hero for each model before previewing.</p>}
      <button className="primary" data-testid="art-try" disabled={!count || working || needsHero || new Set(Object.values(active)).size!==Object.keys(active).length} onClick={()=>onPreview(chosen,arena?active:undefined)}>
        Preview changes<ChevronRight aria-hidden="true"/>
      </button>
    </footer>
  </dialog>
}
