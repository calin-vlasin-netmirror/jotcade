import type {FreeFrame} from '../src/creative/free/api'
import {libraryActor} from '../src/models3d/names'

// Check actual frame commands from the forward-input run. A chase shot can
// scroll the landscape past a stationary vehicle or move both through it.
export function chaseAudit(intent:string){
  const text=intent.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  if(!/\b(?:chase (?:cam|camera)|follow (?:cam|camera)|camera (?:that )?(?:follows?|behind|tracking|urmareste|din spate|care urmareste)|third.person (?:camera|view))\b/.test(text)
    ||/\b(?:fixed camera|static camera|camera fixa|no chase|nu urmari|camera nu)\b/.test(text))return
  const clear=/\b(?:fara obstacole|no obstacles|clear (?:center|path)|unobstructed)\b/.test(text)
  const issues=new Set<string>()
  let previous:{x:number;y:number;z:number;cx:number;cy:number;cz:number;kind:string}|undefined
  let cover='',samples=0
  function inspect({commands,tick,status}:FreeFrame){
    if(status!=='running'||tick<15)return
    const view=commands.findLast(c=>c.op==='camera')?.args
    if(!view)return
    const [cx,cy,cz]=view.map(Number)
    const actors=commands.filter(c=>c.op==='model'&&(['ship','car','hero','robot'].includes(String(c.args[0]))||libraryActor(String(c.args[0]))))
    if(actors.length!==1)return
    const [kind,px,py,pz]=actors[0].args
    const x=Number(px),y=Number(py),z=Number(pz)
    if(!previous||previous.kind!==kind)previous={x,y,z,cx,cy,cz,kind:String(kind)}
    if(Math.hypot(x-previous.x,y-previous.y,z-previous.z)>4&&Math.hypot(cx-previous.cx,cy-previous.cy,cz-previous.cz)<0.05)
      issues.add('The vehicle moves but the chase camera stays fixed. Update the camera position and target from the vehicle position in draw every frame.')
    let overlay=''
    for(const {op,args} of commands){
      if(op==='circle'&&Number(args[2])>=80&&Math.hypot(Number(args[0])-480,Number(args[1])-270)<Number(args[2])-35)
        overlay=args.join(',')
      if(op==='rect'&&Number(args[0])<=400&&Number(args[1])<=210&&Number(args[0])+Number(args[2])>=560&&Number(args[1])+Number(args[3])>=330)
        overlay=args.join(',')
      if(clear&&op==='box'&&!args.slice(7).some(Number)){
        const [bx,by,bz,w,h,d]=args.map(Number)
        if(w>=5&&h>=2&&d<2&&Math.abs(x-bx)<w/2&&by-h/2<y&&by+h/2>y+1&&
          (z-bz)*(previous.z-bz)<0&&Math.abs(previous.x-bx)<w/2)
          issues.add('A tall wall intersects the clear route. Move full-width backdrops beyond the finish. Leave the playable corridor open.')
      }
    }
    samples=overlay&&cover===overlay?samples+1:overlay?1:0
    cover=overlay
    if(samples>=3&&tick>=90)issues.add('An opaque HUD shape persists over the center during play. Remove it, put feedback near the edge and decay flash timers in update.')
  }
  return {inspect,issues}
}
