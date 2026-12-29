import type {DrawCommand} from './free/api'
import {libraryActor} from '../models3d/names'

// A few deliberately conservative hints, never a publication or gameplay gate.
// Rendering can adapt margins and custom models can use different proportions.
export function framingNotes(commands:DrawCommand[]){
  const notes=new Set<string>()
  const lines:{x:number;y:number;size:number;w:number}[]=[]
  const floors:{x:number;z:number;y:number;w:number;d:number}[]=[]
  const actors:{x:number;z:number;y:number;h:number}[]=[]
  for(const {op,args:a} of commands){
    if(op==='text'&&String(a[0]).trim()){
      const size=Math.abs(Number(a[3])),w=String(a[0]).length*size*.49
      const x=Number(a[1])+(a[5]==='left'?w/2:a[5]==='right'?-w/2:0),y=Number(a[2])
      if(y<0||y>540||x+w/2<0||x-w/2>960)continue
      if(w>948||x-w/2< -20||x+w/2>980)
        notes.add('Shorten long labels or move them away from the screen edge.')
      if(size<15&&String(a[0]).length>=7)
        notes.add('Check small text on a phone. Try 22–28 px for instructions.')
      if(lines.some(t=>Math.abs(t.y-y)<Math.min(t.size,size)*.65&&Math.abs(t.x-x)<(w+t.w)*.44))
        notes.add('Check for overlapping labels. Give each instruction its own row.')
      if(lines.length<32)lines.push({x,y,size,w})
    }
    if(op==='box'&&floors.length<48&&!a.slice(7).some(Number)){
      const [x,y,z,w,h,d]=a.map(Number)
      if(h>0&&w>=4*h&&d>=4*h)floors.push({x,z,y:y+h/2,w,d})
    }
    if(op==='model'&&actors.length<24&&(['car','robot','hero','enemy'].includes(String(a[0]))||libraryActor(String(a[0])))){
      const [,x,y,z,size]=a.map(Number)
      actors.push({x,y,z,h:size*(a[0]==='car'?.195:libraryActor(String(a[0]))?.5:.48)})
    }
  }
  if(actors.some(p=>p.h>0&&floors.some(f=>Math.abs(f.x-p.x)<f.w/2&&Math.abs(f.z-p.z)<f.d/2&&
    f.y>=p.y-p.h*.2&&f.y<p.y+p.h*.85)))
    notes.add('Check the character or vehicle height. A model may be sunk into the floor.')
  if(commands.length>=540)notes.add('The scene is close to 600 draw calls. Reduce repeated details before adding effects.')
  return [...notes]
}
