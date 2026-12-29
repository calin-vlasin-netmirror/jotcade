import {standardFlight, shipPaints, timeLimits, type Flight} from './creative/free/lighthouse'
import type {CreativeProject} from './creative/types'
import {previewKey} from './tryPreviewKey'
import capture from './try-previews/version.json'

// The compact strips below each real Three.js frame store only the pixels
// changed by the ship paint and starting clock. See scripts/try-atlas-local.
const files = import.meta.glob<string>('./try-previews/*.webp',{eager:true,query:'?url',import:'default'})
const paints=Object.keys(shipPaints).filter(p=>p!==standardFlight.paint)
const clocks=timeLimits.filter(t=>t!==standardFlight.duration)
const textures=new Map<Flight['theme'],Promise<HTMLImageElement>>()

function texture(theme:Flight['theme']){
  const old=textures.get(theme)
  if(old)return old
  const path=files['./try-previews/'+theme+'.webp']
  if(!path||capture.previewKey!==previewKey)throw Error('No matching preview')
  const image=new Image()
  image.fetchPriority='high'
  image.src=path
  const request=image.decode().then(()=>{
    if(image.naturalWidth!==960||image.naturalHeight!==620)throw Error('Invalid preview')
    return image
  }).catch(error=>{textures.delete(theme);throw error})
  textures.set(theme,request)
  return request
}

export async function tryPreview(canvas:HTMLCanvasElement, flight:Flight, project:CreativeProject, signal:AbortSignal) {
  delete canvas.dataset.renderer
  try {
    const image=await texture(flight.theme)
    if(signal.aborted)return
    const ctx=canvas.getContext('2d')
    if(!ctx)throw Error('Canvas unavailable')
    ctx.drawImage(image,0,0,960,540,0,0,960,540)
    const paint=paints.indexOf(flight.paint)
    const clock=clocks.indexOf(flight.duration)
    if(paint>=0)ctx.drawImage(image,paint*120,540,120,80,420,355,120,80)
    if(clock>=0)ctx.drawImage(image,640+clock*96,540,96,56,144,18,96,56)
    canvas.dataset.renderer='atlas'
  }catch{
    if(signal.aborted)return
    const [{freeRenderer},{createFree},{usedModels},{loadModels}]=await Promise.all([import('./creative/free/render'),import('./creative/free/game'),
      import('./creative/free/usedModels'),import('./models3d/library')])
    await loadModels(usedModels(project))
    if(signal.aborted)return
    const view=freeRenderer(canvas,'3d',true,undefined,project)
    try{view.draw(createFree(project).frame())}finally{view.dispose()}
  }
}
