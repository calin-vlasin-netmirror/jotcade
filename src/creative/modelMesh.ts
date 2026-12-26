import { Sculpt } from '../game3d/sculpt'
import type { ModelPart } from './recipes'

// The renderer supplies the entity dimensions, orientation and live tint.
// Merge the pieces into one faceted mesh so details add no draw calls.
export function modelMesh(parts:ModelPart[],tint:number){
  const model=new Sculpt()
  for(const {kind,x,y,z,width:w,height:h,depth:d,color,glow} of parts){
    const paint=color==='tint'?tint:color
    const light=glow?1:0
    if(kind==='box')model.box(x,y,z,w,h,d,paint,light)
    else if(kind==='ball')model.ball(x,y,z,w/2,h/2,d/2,paint,8,light)
    else{
      const cone=kind==='cone'
      model.rings(x,y-h/2,z,8,[
        [0,0,0,paint],[0,w/2,d/2,paint,light],[h,cone?0:w/2,cone?0:d/2,paint,light],[h,0,0,paint,light],
      ])
    }
  }
  return model
}
