import { useEffect, useState } from 'react'
import { artUrl,getFigure,getShape,isFigureSlot,isModelSlot,isPortraitSlot,type Artwork,type ArtSlot,type ImageSlot,type ModelSlot } from './artwork'
import type {ModelSpec} from './modelSpec'
import type {ModelData} from './models3d/format'
import type {Recipe} from './figures/recipe'

export type LoadedArtwork = Partial<Record<ImageSlot, HTMLImageElement> & Record<ModelSlot,ModelSpec>>&{
  /** Models made to order, by the kind of figure that they stand for. */
  figures?:ReadonlyMap<string,ModelData>
  /** How the models in the three model slots were built, when they were made to order. */
  recipes?:Partial<Record<ModelSlot,Recipe>>}
const empty:LoadedArtwork = Object.freeze({})
// Share an in-flight load between a cover and the player for the same revision.
// Private artwork is never cached globally by ID or mixed into game rules.
const loading = new WeakMap<Artwork, Promise<LoadedArtwork>>()

function loadImage(id:string):Promise<HTMLImageElement|undefined>{
  return new Promise(resolve=>{
    const image=new Image()
    const done=(ok:boolean)=>{
      clearTimeout(timer)
      image.onload=image.onerror=null
      if(!ok)image.removeAttribute('src')
      resolve(ok?image:undefined)
    }
    const timer=setTimeout(()=>done(false),8000)
    image.onload=()=>done(image.naturalWidth>0 && image.naturalHeight>0)
    image.onerror=()=>done(false)
    try{image.src=artUrl(id)}catch{done(false)}
  })
}

export function loadArtwork(artwork?:Artwork):Promise<LoadedArtwork>{
  if(!artwork || !Object.keys(artwork).length)return Promise.resolve(empty)
  const current=loading.get(artwork)
  if(current)return current
  const result:LoadedArtwork={},figures=new Map<string,ModelData>()
  const task=Promise.all((Object.keys(artwork) as ArtSlot[]).map(async slot=>{
    const id=artwork[slot]
    // Hero pictures load where they are shown.
    if(!id||isPortraitSlot(slot))return
    if (isFigureSlot(slot)) {
      try {
        const [recipe,{recipeModel}]=await Promise.all([getFigure(id),import('./figures/model')])
        figures.set(slot.slice('figure-'.length),recipeModel(recipe))
      } catch { /* The figure of the game stays. */ }
      return
    }
    if (isModelSlot(slot)) {
      try {
        const {model,recipe}=await getShape(id)
        if(model)result[slot]=model
        if(recipe)result.recipes={...result.recipes,[slot]:recipe}
      } catch { /* Fall back to built-in geometry. */ }
      return
    }
    const image=await loadImage(id)
    if(image)result[slot]=image
  })).then(()=>figures.size?{...result,figures}:result).finally(()=>loading.delete(artwork))
  loading.set(artwork,task)
  return task
}

// undefined means pending. Missing individual files fall back to built-in art.
export function useArtwork(artwork?:Artwork):LoadedArtwork|undefined{
  const [state,setState]=useState<{source:Artwork;images:LoadedArtwork}>()
  useEffect(()=>{
    if(!artwork || !Object.keys(artwork).length)return
    let cancelled=false
    void loadArtwork(artwork).then(images=>{
      if(!cancelled)setState({source:artwork,images})
    })
    return ()=>{cancelled=true}
  },[artwork])
  if(!artwork || !Object.keys(artwork).length)return empty
  return state?.source===artwork ? state.images : undefined
}
