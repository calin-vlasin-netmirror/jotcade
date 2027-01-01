import type { GameConfig } from './catalog'
import {modelTargets} from './creative/modelTargets'
import {assetKind} from './creative/free/api'
import {isModelSpec,importByteLimit,type ModelSpec} from './modelSpec'
import {isRecipe,type Recipe} from './figures/recipe'

export type ImageSlot = 'background'|'hero'|'enemy'|'pickup'|'platform'|'decoration'|'texture'|HeroShelf
export type ModelSlot = 'modelHero'|'modelEnemy'|'modelProp'
/** Pictures of one hero of a lane battle: the face, the wide painting and a row of four ability icons. */
export const heroShelves=['portrait','splash','skills'] as const
export type HeroShelf=typeof heroShelves[number]
// Named after the hero it shows.
export type HeroSlot = `${HeroShelf}-${string}`
export type PortraitSlot = `portrait-${string}`
// One made to order model for each kind of figure that a 3D game draws.
export type FigureSlot = `figure-${string}`
export type ArtSlot = ImageSlot|ModelSlot|HeroSlot|FigureSlot
/** Where the library keeps an asset. A figure fits any figure slot and any model slot. */
export type Shelf = ImageSlot|ModelSlot|'figure'
export const heroSlot=(shelf:HeroShelf,hero:string):HeroSlot=>`${shelf}-${hero}`
export const isHeroSlot=(slot:string):slot is HeroSlot=>/^(?:portrait|splash|skills)-[a-z][a-zA-Z0-9_-]{0,23}$/.test(slot)
export const heroOf=(slot:HeroSlot)=>slot.slice(slot.indexOf('-')+1)
export const portraitSlot=(hero:string):PortraitSlot=>`portrait-${hero}`
export const isPortraitSlot=(slot:string):slot is PortraitSlot=>isHeroSlot(slot)&&slot.startsWith('portrait-')
export const figureSlot=(kind:string):FigureSlot=>`figure-${kind}`
export const isFigureSlot=(slot:string):slot is FigureSlot=>/^figure-[a-z][a-zA-Z0-9]{0,31}$/.test(slot)
/** The library keeps the same kind of picture of all heroes on one shelf, so any of them fits any hero. */
export const shelf=(slot:ArtSlot):Shelf=>isHeroSlot(slot)?slot.slice(0,slot.indexOf('-')) as HeroShelf:isFigureSlot(slot)?'figure':slot as ImageSlot|ModelSlot
/** Width and height of a new picture on each shelf. The order and the library both go by this. */
export const pictureSize=(shelf:string):[number,number]=>shelf==='background'?[1536,1024]:shelf==='splash'?[2048,1152]:shelf==='skills'?[1520,512]:[1024,1024]
/** The face that is cut out of a wide painting. */
export const faceSize:[number,number]=[384,384]
export const isModelSlot=(slot:string):slot is ModelSlot=>slot==='modelHero'||slot==='modelEnemy'||slot==='modelProp'
/** Stored as JSON, not as a picture. Takes the slot of a game and the shelf of an asset. */
export const isGeometry=(slot:string)=>isModelSlot(slot)||slot==='figure'||isFigureSlot(slot)
export const modelStyles=['Low poly','Voxel','Toy figurine','Fantasy','Sci-fi','Steampunk','Neon arcade','Cel shading']
export type Artwork = Partial<Record<ArtSlot,string>>
export type ArtRequest = {slot:Shelf; prompt:string; style:string}
export type ArtAsset = ArtRequest & {id:string; created:number}
export const artStyles = ['Storybook','Pixel art','Painted fantasy','Cel shading','Low poly','Neon arcade','Watercolor','Realistic materials']
export const artUrl = (id:string) => import.meta.env?.MODE==='portable'?'./artwork/'+encodeURIComponent(id)+'.'+(id.startsWith('model-')?'json':'png'):'/api/artwork/' + encodeURIComponent(id)

async function readGeometry(id:string):Promise<unknown> {
  const res=await fetch(artUrl(id),{cache:'no-store',signal:AbortSignal.timeout(12000)})
  if (!res.ok || res.headers.get('content-type')?.split(';')[0]!=='application/json' ||
    Number(res.headers.get('content-length'))>importByteLimit) throw new Error('This model is unavailable.')
  const text=await res.text()
  return text.length<=importByteLimit?JSON.parse(text):undefined
}
const broken=()=>new Error('This model could not be displayed.')
/** `recipe`: how a model made to order was built. A very detailed one has no plain `model`. */
export async function getShape(id:string):Promise<{model?:ModelSpec;recipe?:Recipe}> {
  const model=await readGeometry(id)
  if (isModelSpec(model)) return {model}
  if (isRecipe(model)) return {recipe:model,model:(await import('./figures/model')).recipeSpec(model)}
  throw broken()
}
export async function getModel(id:string):Promise<ModelSpec> {
  const {model}=await getShape(id)
  if (model) return model
  throw broken()
}
export async function getFigure(id:string):Promise<Recipe> {
  const model=await readGeometry(id)
  if (isRecipe(model)) return model
  throw broken()
}
/** Games that draw figures by their kind can show an own model for each of them. */
export const takesFigures=(config:GameConfig)=>'kind' in config&&config.kind==='world'&&!config.arena&&config.creative?.format==='3d'
/** A game keeps an own model while its scripts still name the figure. */
export function figureFits(slot:string,config:GameConfig){
  if(!isFigureSlot(slot)||!takesFigures(config)||!('kind' in config)||config.kind!=='world')return false
  const kind=slot.slice('figure-'.length)
  return config.creative!.scripts.some(({source})=>{
    for(const [,name] of source.matchAll(/['"]([a-zA-Z]+)['"]/g))if(assetKind(name)===kind)return true
    return false
  })
}

// Arena assignments name a roster entry. Once that entry is removed, do
// not carry its private model into an unrelated revision or public release.
export function retainedArtwork(config:GameConfig,previous:Artwork):Artwork {
  const arena='kind' in config&&config.kind==='world'?config.arena:undefined
  return Object.fromEntries([...artSlots(config),...Object.keys(previous).filter(slot=>figureFits(slot,config)) as ArtSlot[]].flatMap(slot=>
    previous[slot]&&(!arena||isHeroSlot(slot)||isModelSlot(slot)&&arena.modelSlots?.[slot])?[[slot,previous[slot]]]:[]))
}
export function artSlots(config:GameConfig):ArtSlot[] {
  if (!('kind' in config) || config.kind !== 'world') return ['background','hero','pickup','platform','decoration']
  if (config.arena) return ['modelHero','modelEnemy','modelProp',...config.arena.heroes.flatMap(hero=>heroShelves.map(kind=>heroSlot(kind,hero)))]
  if (config.creative && config.creative.format!=='2d') {
    const models:ArtSlot[]=Object.keys(modelTargets(config.creative)) as ModelSlot[]
    if (!config.creative.format || config.creative.scripts.some(s=>/\bbox\s*\(/.test(s.source))) models.push('texture')
    if (config.creative.format==='3d') models.push('background')
    return models
  }
  if (config.scene3d?.maze) return config.scene3d.maze.enemies?['modelEnemy','modelProp','texture']:['modelProp','texture']
  if (config.scene3d) {
    const slots:ArtSlot[]=['modelHero']
    if(config.stages?.some(s=>s.enemies || s.boss)) slots.push('modelEnemy')
    return [...slots,'modelProp','texture','background']
  }
  const slots:ArtSlot[]=['background']
  if (config.creative) {
    const code=config.creative.scripts.map(s=>s.source).join('\n')
    if (/\bsprite\s*\(\s*['"]hero['"]/.test(code)) slots.push('hero')
    if (/\bsprite\s*\(\s*['"]enemy['"]/.test(code)) slots.push('enemy')
    if (/\bsprite\s*\(\s*['"](coin|gem|star)['"]/.test(code)) slots.push('pickup')
  } else {
    const has=(...shapes:string[])=>config.objects.some(o=>shapes.includes(o.shape))
    if (config.stages || has('hero','ship') || config.objects.some(o=>['hero','player'].includes(o.id))) slots.push('hero')
    if (config.stages?.some(s=>s.enemies) || config.objects.some(o=>o.shape==='drone' && o.id!=='boss')) slots.push('enemy')
    if (config.stages || config.objects.some(o=>['coin','star','diamond'].includes(o.shape) && !['ward','magnet'].includes(o.id))) slots.push('pickup')
    if (config.stages || has('bar')) slots.push('platform')
  }
  slots.push('decoration')
  return slots
}

async function artRequest(options:RequestInit) {
  const res=await fetch('/api/artwork',{...options,cache:'no-store'})
  const data=await res.json().catch(()=>null)
  if (!res.ok || !data) throw new Error(data?.error || 'Art Studio is unavailable. Check your library before trying again.')
  return data
}

export async function listArtwork():Promise<ArtAsset[]> {
  return (await artRequest({})).assets
}
export async function generateArtwork(request:ArtRequest):Promise<{asset:ArtAsset;costMicros?:number}> {
  return artRequest({method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
    body:JSON.stringify(request),signal:AbortSignal.timeout(155000)})
}

export type FigureTier='medium'|'complex'
/** `picture`: a data address with a drawing or a photo. `base`: the model to change. */
export type FigureRequest={prompt:string;tier:FigureTier;picture?:string;base?:Recipe}
export async function generateFigure(request:FigureRequest):Promise<{asset:ArtAsset;recipe:Recipe;costMicros?:number;coins?:number;/** What the AI made instead. */note?:string}> {
  return artRequest({method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
    body:JSON.stringify({slot:'figure',...request}),signal:AbortSignal.timeout(175000)})
}
