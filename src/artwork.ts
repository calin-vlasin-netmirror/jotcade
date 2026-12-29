import type { GameConfig } from './catalog'
import {modelTargets} from './creative/modelTargets'
import {isModelSpec,importByteLimit,type ModelSpec} from './modelSpec'

export type ImageSlot = 'background'|'hero'|'enemy'|'pickup'|'platform'|'decoration'|'texture'|'portrait'
export type ModelSlot = 'modelHero'|'modelEnemy'|'modelProp'
// One picture for each hero of a lane battle, named after the hero it shows.
export type PortraitSlot = `portrait-${string}`
export type ArtSlot = ImageSlot|ModelSlot|PortraitSlot
export const portraitSlot=(hero:string):PortraitSlot=>`portrait-${hero}`
export const isPortraitSlot=(slot:string):slot is PortraitSlot=>/^portrait-[a-z][a-zA-Z0-9_-]{0,23}$/.test(slot)
/** The library keeps all hero pictures on one shelf, so any of them fits any hero. */
export const shelf=(slot:ArtSlot):ImageSlot|ModelSlot=>isPortraitSlot(slot)?'portrait':slot as ImageSlot|ModelSlot
export const isModelSlot=(slot:string):slot is ModelSlot=>slot==='modelHero'||slot==='modelEnemy'||slot==='modelProp'
export const modelStyles=['Low poly','Voxel','Toy figurine','Fantasy','Sci-fi','Steampunk','Neon arcade','Cel shading']
export type Artwork = Partial<Record<ArtSlot,string>>
export type ArtRequest = {slot:ImageSlot|ModelSlot; prompt:string; style:string}
export type ArtAsset = ArtRequest & {id:string; created:number}
export const artStyles = ['Storybook','Pixel art','Painted fantasy','Cel shading','Low poly','Neon arcade','Watercolor','Realistic materials']
export const artUrl = (id:string) => import.meta.env?.MODE==='portable'?'./artwork/'+encodeURIComponent(id)+'.'+(id.startsWith('model-')?'json':'png'):'/api/artwork/' + encodeURIComponent(id)

export async function getModel(id:string):Promise<ModelSpec> {
  const res=await fetch(artUrl(id),{cache:'no-store',signal:AbortSignal.timeout(12000)})
  if (!res.ok || res.headers.get('content-type')?.split(';')[0]!=='application/json' ||
    Number(res.headers.get('content-length'))>importByteLimit) throw new Error('This model is unavailable.')
  const text=await res.text()
  if (text.length<=importByteLimit) {
    const model:unknown=JSON.parse(text)
    if (isModelSpec(model)) return model
  }
  throw new Error('This model could not be displayed.')
}

// Arena assignments name a roster entry. Once that entry is removed, do
// not carry its private model into an unrelated revision or public release.
export function retainedArtwork(config:GameConfig,previous:Artwork):Artwork {
  const arena='kind' in config&&config.kind==='world'?config.arena:undefined
  return Object.fromEntries(artSlots(config).flatMap(slot=>
    previous[slot]&&(!arena||isPortraitSlot(slot)||isModelSlot(slot)&&arena.modelSlots?.[slot])?[[slot,previous[slot]]]:[]))
}
export function artSlots(config:GameConfig):ArtSlot[] {
  if (!('kind' in config) || config.kind !== 'world') return ['background','hero','pickup','platform','decoration']
  if (config.arena) return ['modelHero','modelEnemy','modelProp',...config.arena.heroes.map(portraitSlot)]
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
