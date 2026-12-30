import {blend} from '../common'
import {flatDecor,hasFront,round,seeded} from '../kit'
import {jumbled} from '../mix'
import {ownMap} from '../place'
import {spot,type Track} from './tracks'
import {flatCamera,type RaceSpec} from './types'

type Thing={k:string;d:number;o:number;x:number;y:number;a:number;on:number;n:number}
/** What lies on the road and stands beside it. The same title always gives the same track. */
export function layout(spec:RaceSpec,track:Track,on=0){
  const own=ownMap(spec,on)
  const random=seeded(spec.title+'things'),{length,width,rows,gap}=track,{pads,blocks,prize,goal,fuel}=spec
  const slots=Math.floor((length-gap*9)/13),free=Array.from({length:slots},(_,k)=>gap*6+k*13),things:Thing[]=[]
  const bend=(d:number)=>[0,1,2].reduce((sum,j)=>sum+Math.abs(rows[(Math.floor(d/gap)+j)%rows.length][3]),0)
  const put=(k:string,d:number,o:number,n=0)=>{const at=spot(track,d,o);things.push({k,d:round(d),o:round(o),x:round(at.x),y:round(at.y),a:round(at.a,3),on:0,n})}
  const take=(straight:boolean)=>{
    if(!free.length)return
    const tries=jumbled(free,random).slice(0,straight?free.length:4)
    const d=straight?tries.sort((a,b)=>bend(a)-bend(b))[Math.floor(random()*Math.min(3,tries.length))]:tries[0]
    free.splice(free.indexOf(d),1)
    return d
  }
  const size={short:.75,medium:1,long:1.35}[spec.track.length],many=(n:number)=>Math.round(n*size)
  const side=(part:number)=>(random()<.5?-1:1)*width*part*(.5+random()*.5)
  for(let n=0;n<many(pads.ramp);n++){const d=take(true);if(d!==undefined)put('ramp',d,side(.2))}
  for(let n=0;n<many(pads.boost*1.4);n++){const d=take(true);if(d!==undefined)put('boost',d,side(.28))}
  if(fuel==='box')for(let n=0;n<many(3);n++){const d=take(false);if(d!==undefined)for(const o of [-.28,0,.28])put('box',d,o*width)}
  if(prize&&goal!=='deliver'){
    const want=goal==='collect'?Math.min(28,Math.max(10,Math.round(spec.count*1.3))):many(12),group=goal==='collect'?2:3
    for(let n=0;n<want;){const d=take(false),o=side(.3);if(d===undefined)break;for(let j=0;j<group&&n<want;j++,n++)put('prize',d+j*4-2,o)}
  }
  const danger=spec.tune.dangers/100*{easy:.7,normal:1,hard:1.3}[spec.level]
  for(let n=0;n<Math.round(many(pads.slick*1.4)*Math.min(1.5,danger));n++){const d=take(false);if(d!==undefined)put('slick',d,side(.28))}
  if(blocks.length)for(let n=0;n<Math.round(many(6)*danger);n++){const d=take(false);if(d===undefined)break;put('block',d,side(.36),n%blocks.length)}
  const clear=(x:number,y:number,room:number)=>rows.every(p=>Math.hypot(p[0]-x,p[1]-y)>width/2+room)
  const decor:{k:string;x:number;y:number;z:number;c:string;r:number}[]=[],flat=flatCamera(spec.camera),signs:number[][]=[]
  const tints=[spec.look.good,spec.look.accent,spec.track.kerb]
  for(let d=0,n=0;d<length&&decor.length<64;d+=8.5)for(const side of [-1,1]){
    n++
    const along=d+random()*7,at=spot(track,along,side*(width/2+4+random()**2*24)),big=random(),turn=random()*6.28,middle=spot(track,along,0),kind=spec.track.decor[n*7%3]
    if(clear(at.x,at.y,3.4))decor.push({k:flat?flatDecor(kind):kind,x:round(at.x,1),y:round(at.y,1),z:flat?Math.round(44+big*34):round(3+big*4.2,1),c:blend(spec.track.pattern,tints[n%3],.35+big*.4),r:round(hasFront(kind)?Math.atan2(at.x-middle.x,at.y-middle.y):turn,1)})
  }
  let last=-99
  if(!flat)for(let k=0;k<rows.length&&signs.length<9;k++){
    const next=[0,1,2,3].reduce((sum,j)=>sum+rows[(k+j)%rows.length][3],0)
    if(Math.abs(next)<.62||k-last<6)continue
    const turn=next>0?1:-1,at=spot(track,(k+3)*gap,-turn*(width/2+2.6))
    if(clear(at.x,at.y,1)){signs.push([round(at.x,1),round(at.y,1),round(rows[k][2],2),turn]);last=k}
  }
  // What a person changed by hand stands in place of what was laid out here.
  return own?{signs,things:own.things.map(([k,d,o,n]):Thing=>{const at=spot(track,+d,+o);return {k:String(k),d:+d,o:+o,x:round(at.x),y:round(at.y),a:round(at.a,3),on:0,n:+n}}),
    decor:own.decor.map(([k,x,y,z,c,r])=>({k:String(k),x:+x,y:+y,z:+z,c:String(c),r:+r}))}:{things,decor,signs}
}
