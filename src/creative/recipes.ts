import type { CreativeProject } from './types'

export type ModelPart={
  kind:'box'|'ball'|'cone'|'cylinder'
  x:number;y:number;z:number;width:number;height:number;depth:number
  color:number|'tint';glow:boolean
}

export const modelGuide=[
  'Design an original 3D prop when the creator asks for a distinctive model, and for at least one signature object on new projects. Keep unrelated models on edits.',
  'Custom models live in scripts, preferably a dedicated "art" file. Write one line per part: // @model ENTITY SHAPE x0 y0 z0 x1 y1 z1 PAINT [glow]',
  'Repeat the same ENTITY id for each part. The parts replace its built-in mesh. SHAPE is box, ball, cylinder or cone. PAINT is #RRGGBB or tint for the current scripted entity color. Append glow to illuminate accents.',
  'Coordinates are integer lower and upper corners in a local cube 0 to 16, min strictly below max on each axis. Y points up, +Z is the front. Coordinates scale to entity dimensions. Use 4-10 parts with an intentional silhouette and contrasting detail, max 24 per object, 16 colors, 320 parts per game.',
  'Example parts for a switch named panel:\n// @model panel box 1 0 2 15 14 13 #233448\n// @model panel box 3 8 13 13 12 15 tint glow\n// @model panel cylinder 5 14 5 11 16 11 #B7CEDD',
].join(' ')

// This pass reads only data directives. It never invokes the VM or Three.js.
// Unit bounds and fixed tessellation cap all models combined at 46,080
// vertices (320 parts x 48 triangles x 3 vertices) before material caching.
export function modelRecipes(project:CreativeProject) {
  const ids=new Set(project.scenes.flatMap(scene=>scene.entities.map(e=>e.id)))
  const library=new Map<string,ModelPart[]>()
  let count=0
  for(const script of project.scripts)for(const [i,raw] of script.source.split('\n').entries()){
    const line=raw.trim()
    if(!/^\/\/\s*@model\b/.test(line))continue
    const error=(reason:string)=>new Error(script.id+'.jot line '+(i+1)+': '+reason)
    const [id,kind,x0,y0,z0,x1,y1,z1,paint,glow,extra]=line.replace(/^\/\/\s*@model\b/,'').trim().split(/\s+/)
    if(!ids.has(id))throw error('Unknown model entity '+id)
    if(kind!=='box'&&kind!=='ball'&&kind!=='cone'&&kind!=='cylinder')
      throw error('Use a box, ball, cone or cylinder')
    const bounds=[x0,y0,z0,x1,y1,z1]
    if(!bounds.every(v=>/^(?:[0-9]|1[0-6])$/.test(v)))throw error('Model bounds must be integers from 0 to 16')
    const [left,base,back,right,top,front]=bounds.map(Number)
    if(left>=right||base>=top||back>=front)throw error('Use lower xyz followed by greater upper xyz')
    if((paint!=='tint'&&!/^#[0-9a-fA-F]{6}$/.test(paint))||(glow!==undefined&&glow!=='glow')||extra!==undefined)
      throw error('Use tint or #RRGGBB followed by optional glow')
    const parts=library.get(id)??[]
    if(parts.length>=24||++count>320)throw error('Limit models to 24 parts each and 320 per project')
    parts.push({
      kind,x:(left+right-16)/32,y:(base+top)/32,z:(back+front-16)/32,
      width:(right-left)/16,height:(top-base)/16,depth:(front-back)/16,
      color:paint==='tint'?'tint':Number.parseInt(paint.slice(1),16),glow:glow==='glow',
    })
    if(new Set(parts.map(p=>p.color)).size>16)throw error('Use at most 16 colors per model')
    library.set(id,parts)
  }
  return library
}
