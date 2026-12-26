import {drawApi,surfaceKinds,type DrawCommand,type SurfaceKind} from './api'

// The draw file is excluded from the replay compatibility key. Helpers often
// combine simulation and art in one file, so never rewrite a helper to recolor it.
// Read only a bounded, inert first-line comment and transform validated pixels'
// source commands. Original draw order, geometry and state remain the same.
export const paletteHeader='// @jotcade-palette-v1 '
export const paletteLimit=96
export type PaletteRow=[key:string,color:string,material?:SurfaceKind|'plain']
export type Palette=Map<string,PaletteRow>
const solid=/^#[a-f0-9]{6}$/i
const colors=new Map(Object.entries(drawApi)
  .filter(([op])=>!['clear','text','worldLabel','surface'].includes(op))
  .map(([op,s])=>[op,s.replace(/[\[\]]/g,'').split(',').indexOf('color')] as const)
  .filter(([,at])=>at>=0))

export function paletteOf(source:string):Palette|undefined{
  if(!source.startsWith(paletteHeader))return
  const end=source.indexOf('\n')
  if(end<0||end>7000)return
  const out:Palette=new Map()
  try{
    const rows:unknown=JSON.parse(source.slice(paletteHeader.length,end))
    if(!Array.isArray(rows)||rows.length>paletteLimit)return
    for(const row of rows){
      if(!Array.isArray(row)||row.length<2||row.length>3)return
      const [key,color,finish]=row
      if(typeof key!=='string'||!/^[a-z]{1,12}:[a-z0-9_-]{0,32}:#[a-f0-9]{6}$/.test(key)||out.has(key)||
        typeof color!=='string'||!solid.test(color))return
      if(key.startsWith('box:')){
        if(finish!=='plain'&&!surfaceKinds.includes(finish))return
        out.set(key,[key,color,finish])
      }else{
        if(row.length!==2)return
        out.set(key,[key,color])
      }
    }
  }catch{return}
  return out
}
export function paintSlot({op,args,material}:DrawCommand){
  const at=colors.get(op)
  if(at===undefined)return
  const color=args[at]
  if(typeof color!=='string'||!solid.test(color))return
  const name=op==='sprite'||op==='model'?String(args[0]):op
  const finish:SurfaceKind|'plain'|undefined=op==='box'?(material??'plain'):undefined
  const key=op+':'+(finish??(name!==op?name:''))+':'+color.toLowerCase()
  return {key,at,name,finish,color:color.toLowerCase()}
}
export function recolor(cmd:DrawCommand,palette:Palette){
  const slot=paintSlot(cmd)
  if(!slot)return
  const row=palette.get(slot.key)
  if(!row)return
  cmd.args[slot.at]=row[1]
  if(cmd.op==='box'){
    if(row[2]==='plain')delete cmd.material
    else cmd.material=row[2]
  }
}
