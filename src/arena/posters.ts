import type {Artwork} from '../artwork'
import {loadArtwork} from '../loadArtwork'
import type {PosterJob,Shot} from './frostveil/poster'
import type {PosterReply,PosterRequest} from './frostveil/poster.worker'
import type {ArenaSpec} from './types'

// Raise this after a visible change to the terrain, the heroes or the picture.
const version=2
const shelf='jotcade-arena-posters',kept=40
export type {Shot}

/** Only what a picture shows. Changing a price or a damage value keeps the picture. */
export function posterKey(spec:ArenaSpec,shot:Shot,artwork?:Artwork){
  const {theme,art,lanes,teamSize,roads,removed,terrain,mapEdits,visualEdits,sculpt,meshEdits,studio,modelSlots,timeOfDay,rules}=spec
  const heroes=shot==='world'?[]:spec.heroes.map(id=>{
    const h=spec.customHeroes?.find(h=>h.id===id)
    return h?[id,h.name,h.role,h.color,h.appearance,h.design]:id
  })
  const models=shot==='world'?[]:(['modelHero','modelEnemy','modelProp'] as const).map(slot=>modelSlots?.[slot]&&artwork?.[slot])
  return JSON.stringify([version,shot,theme,art,lanes,teamSize,roads,removed,terrain,mapEdits,visualEdits,sculpt,meshEdits,studio,modelSlots,
    timeOfDay,rules?.towersPerLane,heroes,models])
}

type Waiting={request:PosterRequest;done:(picture?:Blob)=>void}
const waiting:Waiting[]=[]
let worker:Worker|undefined,broken=false,last=0,idle:ReturnType<typeof setTimeout>|undefined
function stop(){
  worker?.terminate()
  worker=undefined
}
// A browser without a drawing worker, or a page without its file, keeps the plain drawing.
function fail(){
  broken=true
  stop()
  for(const {done} of waiting.splice(0))done()
}
function next(){
  clearTimeout(idle)
  if(!waiting.length){idle=setTimeout(stop,20000);return}
  try{
    if(!worker){
      worker=new Worker(new URL('./frostveil/poster.worker.ts',import.meta.url),{type:'module'})
      worker.onerror=fail
      worker.onmessage=({data}:MessageEvent<PosterReply>)=>{
        if(waiting[0]?.request.id!==data.id)return
        waiting.shift()!.done(data.picture)
        next()
      }
    }
    worker.postMessage(waiting[0].request)
  }catch{fail()}
}
function draw(job:PosterJob){
  if(broken||typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined')return Promise.resolve(undefined)
  return new Promise<Blob|undefined>(done=>{
    waiting.push({request:{id:++last,job},done})
    if(waiting.length===1)next()
  })
}

async function address(key:string){
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key)))
  return '/arena-poster/'+Array.from(bytes.slice(0,16),b=>b.toString(16).padStart(2,'0')).join('')
}
// Finished pictures stay in this browser, so a game is drawn once and not on every visit.
async function stored(key:string,make:()=>Promise<Blob|undefined>){
  let store:Cache|undefined,at=''
  try{
    at=await address(key)
    store=await caches.open(shelf)
    const hit=await store.match(at)
    if(hit)return await hit.blob()
  }catch{/* No storage here. Draw it for this visit. */}
  const picture=await make()
  if(picture&&store)try{
    await store.put(at,new Response(picture,{headers:{'content-type':picture.type}}))
    const keys=await store.keys()
    for(const old of keys.slice(0,Math.max(0,keys.length-kept)))await store.delete(old)
  }catch{/* Full or private storage. */}
  return picture
}

async function job(spec:ArenaSpec,shot:Shot,artwork?:Artwork):Promise<PosterJob>{
  const coarse=matchMedia('(pointer:coarse)').matches
  const {modelHero,modelEnemy,modelProp,recipes}=spec.modelSlots?await loadArtwork(artwork):{}
  return {spec,shot,width:coarse?960:1280,height:coarse?540:720,level:coarse?'Medium':'High',models:{modelHero,modelEnemy,modelProp,recipes}}
}
const shown=new Map<string,Promise<string|undefined>>()
/** The address of the picture, or nothing when this device cannot draw it. */
export function poster(spec:ArenaSpec,shot:Shot,artwork?:Artwork){
  const key=posterKey(spec,shot,artwork)
  let found=shown.get(key)
  if(!found){
    found=stored(key,async()=>draw(await job(spec,shot,artwork))).then(picture=>picture&&URL.createObjectURL(picture))
      .catch(()=>undefined)
    shown.set(key,found)
  }
  return found
}
/** A large one to keep, with the name of the game on the cover. */
export async function savePoster(spec:ArenaSpec,shot:Shot,title:string,artwork?:Artwork){
  return draw({...await job(spec,shot,artwork),width:1920,height:1080,level:'High',title:shot==='heroes'?title:undefined})
}
