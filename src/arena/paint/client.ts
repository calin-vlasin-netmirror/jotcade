import {artUrl,faceSize,listArtwork,pictureSize} from '../../artwork'
import {api,type Project} from '../../projects'
import type {CastCard,CastOrder,Face,FaceCut,HeroAsset,PaintOrder} from './orders'
import {webpOf} from './webp'

export class PaintError extends Error{
  constructor(message:string,readonly status:number){super(message)}
}
export type Paid={costMicros?:number;coins?:number}
type Order=PaintOrder|CastOrder|FaceCut
export type Answer<T extends Order>=T extends CastOrder?Paid&{cast:CastCard[]}:Paid&{asset:HeroAsset}
/** One order. It is never sent twice, because a painting that arrives is paid for. Status 0: nobody heard the answer. */
export async function order<T extends Order>(body:T,id:string=crypto.randomUUID()):Promise<Answer<T>>{
  const lost=()=>new PaintError('The connection was lost. Try again.',0)
  let response:Response
  try{
    response=await fetch('/api/artwork',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':id},
      body:JSON.stringify(body),signal:AbortSignal.timeout(175_000)})
  }catch{throw lost()}
  const data=await response.json().catch(()=>null) as (Answer<T>&{error?:string})|null
  if(!response.ok)throw new PaintError(data?.error||'Painting is not available at the moment.',response.status)
  if(!data)throw lost()
  return data
}
export type Outcome=Paid&{state:'open'|'done'|'failed'|'unknown';asset?:HeroAsset;cast?:CastCard[]}
/** What became of an order whose answer got lost. */
export async function outcome(id:string):Promise<Outcome>{
  const response=await fetch('/api/art-orders/'+id,{cache:'no-store',signal:AbortSignal.timeout(15_000)})
  if(response.status===404)return {state:'unknown'}
  if(!response.ok)throw new PaintError((await response.json().catch(()=>null))?.error||'The connection was lost. Try again.',response.status)
  return response.json()
}

/** The number of the version that is saved at the moment. The same game can be open in another tab or on another computer. */
export const versionOf=async(game:string)=>(await api<{game:Project}>('/api/games/'+game)).game.version

/** Does the work, and lets the other tabs of this game know. `alone`: none of them is painting. */
export async function hold(game:string,work:(alone:boolean)=>Promise<void>){
  let begun=false
  const go=(alone:boolean)=>{begun=true;return work(alone)}
  try{await navigator.locks.request('jotcade-paint-'+game,{ifAvailable:true},lock=>go(!!lock))}
  catch(reason){
    // This browser cannot tell.
    if(begun)throw reason
    await go(true)
  }
}

/** The square around a head, in pixels of the painting: a bit of hair above, the shoulders below. */
export function faceSquare([x,y,height]:Face,[width,tall]=pictureSize('splash')){
  const side=Math.round(Math.min(tall,Math.max(tall*.3,height/100*tall*1.55)))
  const within=(middle:number,most:number)=>Math.round(Math.max(0,Math.min(most-side,middle)))
  return {side,left:within(x/100*width-side/2,width),top:within(y/100*tall-side*.46,tall)}
}
/** Cuts the face out for the tiles and keeps it next to the painting. Free. */
export async function keepFace(from:string,face:Face):Promise<HeroAsset>{
  const image=new Image()
  image.src=artUrl(from)
  await image.decode()
  const canvas=document.createElement('canvas'),{side,left,top}=faceSquare(face,[image.naturalWidth,image.naturalHeight])
  ;[canvas.width,canvas.height]=faceSize
  const ctx=canvas.getContext('2d')!
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(image,left,top,side,side,0,0,canvas.width,canvas.height)
  let data=canvas.toDataURL('image/webp',.88)
  if(!data.startsWith('data:image/webp;base64,')){
    const file=webpOf(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height)
    let text=''
    for(let i=0;i<file.length;i+=8192)text+=String.fromCharCode(...file.subarray(i,i+8192))
    data=','+btoa(text)
  }
  return (await order({slot:'portrait',from,face,image:data.slice(data.indexOf(',')+1)})).asset
}
/** Everything that was made for the heroes of one game, the newest first. A copy of a game also uses what was made for the first one. */
export const paintingsOf=async(game:string,used:string[])=>(await listArtwork() as HeroAsset[]).filter(asset=>asset.hero&&(asset.game===game||used.includes(asset.id)))
