import type {DrawCommand} from '../../src/creative/free/api'
import {createFree} from '../../src/creative/free/game'
import {inputs} from '../../src/creative/interactions'
import type {PlaytestReport} from '../../src/creative/playtest'
import type {CreativeProject} from '../../src/creative/types'
import {PreviewError} from '../openai'

type Shape={kind:string;pose:number[]}
type Bounds={left:number;top:number;right:number;bottom:number}
type Sim=ReturnType<typeof createFree>

// Compare shapes in the play area of the 960 x 540 viewport. Exclude the
// usual HUD strips, screens of solid colour and the engine's meter fills.
function flat(commands:DrawCommand[]){
  const scene:Shape[]=[],covers:Bounds[]=[]
  for(let i=commands.length-1;i>=0;i--){
    const {op,args}=commands[i]
    const [a,b,c,d,,angle=0]=args as number[]
    let x=a,y=b,w=c,h=d,ink=args[4],kind=op,pose:number[]
    if(op==='rect'){
      if(w<0){x+=w;w=-w}
      if(h<0){y+=h;h=-h}
      pose=[x,y,w,h]
    }else if(op==='circle'||op==='sprite'){
      const radius=op==='circle'?Math.abs(c):Math.abs(d)/2
      if(op==='circle')ink=args[3]
      else {x=b;y=c;kind+=':'+args[0]}
      pose=[x,y,radius]
      if(op==='sprite')pose.push(radius*Math.sin(angle),radius*Math.cos(angle))
      x-=radius;y-=radius;w=h=2*radius
    }else if(op==='line'||op==='triangle'){
      const triangle=op==='triangle'
      const e=triangle?Number(args[4]):a,f=triangle?angle:b
      if(triangle)ink=args[6]
      const r=triangle?0:Number(args[5]??2)/2
      x=Math.min(a,c,e)-r;y=Math.min(b,d,f)-r
      w=Math.max(a,c,e)+r-x;h=Math.max(b,d,f)+r-y
      pose=[a,b,c,d,e,f]
    }else continue
    if(/^transparent$|^#(?:[\da-f]{3}0|[\da-f]{6}00)$|^(?:rgb|hsl)a\(.*[,/]\s*0(?:\.0+)?%?\s*\)$/i.test(String(ink)))continue
    const left=Math.max(0,x),right=Math.min(960,x+w),top=Math.max(48,y),bottom=Math.min(492,y+h)
    if((right-left)<1||(bottom-top)<1||(right-left)*(bottom-top)<16)continue
    if(covers.some(r=>r.left<=left&&r.top<=top&&r.right>=right&&r.bottom>=bottom))continue
    if(op==='rect'){
      // A full-screen flash must not be credited for temporarily hiding
      // every shape underneath it. Opaque backdrops still occlude objects.
      if(!angle&&/^(?:#[\da-f]{3}|#[\da-f]{6}|[a-z]+)$/i.test(String(ink))){
        if(left===0&&right===960&&top===48&&bottom===492){
          if(scene.length)return scene
          if(commands.slice(0,i).some(c=>['circle','sprite','line','triangle','rect'].includes(c.op)))return
          break
        }
        if(covers.length<12)covers.push({left,top,right,bottom})
      }
      if(w>=860&&h>=400||h===10&&angle===5)continue
    }
    scene.push({kind,pose})
  }
  return scene
}

// Use the renderer's camera defaults and Y-up basis. Comparing projected
// positions catches first-person movement, without counting changes to a
// camera aimed at a blank scene or movement entirely behind the player.
function space(commands:DrawCommand[]){
  const scene:Shape[]=[]
  const [cx,cy,cz,tx,ty,tz,fov=55]=(commands.findLast(c=>c.op==='camera')?.args??[0,9,13,0,0,0]) as number[]
  const dx=tx-cx,dy=ty-cy,dz=tz-cz,span=Math.hypot(dx,dz),len=Math.hypot(span,dy)||1
  const rx=span?-dz/span:1,rz=span?dx/span:0
  const focal=270/Math.tan(Math.min(135,Math.max(10,fov))*Math.PI/360)
  for(const {op,args} of commands){
    if(op==='streamWorld'){
      scene.push({kind:op,pose:[cx*30,cy*30,cz*30,rx*focal,rz*focal,dy/len*focal,focal]})
      continue
    }
    if(!['model','box','sphere','cone','cylinder'].includes(op))continue
    const model=op==='model',box=op==='box',sphere=op==='sphere'
    const [x,y,z,size,tall,deep]=args.slice(model?1:0) as number[]
    const w=box||model?size:2*size,h=model||sphere?w:tall,d=box?deep:w
    if(Math.min(w,h,d)<=0)continue
    const u=x-cx,v=y-cy,s=z-cz,depth=(u*dx+v*dy+s*dz)/len
    if(depth<.035||depth>2000)continue
    const scale=focal/depth
    const px=(u*rx+s*rz)*scale,py=(v*span-(u*rz-s*rx)*dy)*scale/len
    const radius=Math.hypot(w,h,d)*scale/2
    if(radius<2||Math.abs(px)>480+radius||Math.abs(py)>270+radius)continue
    const pose=[px,py,w*scale,h*scale,d*scale]
    if(!sphere){
      const [yaw=0,pitch=0,roll=0]=args.slice(box?7:6) as number[]
      for(const angle of [yaw+Math.atan2(rz,rx),pitch+Math.atan2(dy,span),roll])
        pose.push(radius*Math.cos(angle),radius*Math.sin(angle))
    }
    scene.push({kind:model?'model:'+args[0]:op,pose})
  }
  return scene
}

// Drawing the same objects in another order is not motion. Ignore subpixel
// noise, palette, text, labels, backdrop, score, clock, audio and raw input.
function changed(active:Shape[]|undefined,idle:Shape[]|undefined){
  if(!active||!idle)return false
  if(active.length!==idle.length)return true
  const order=(a:Shape,b:Shape)=>{
    if(a.kind!==b.kind)return a.kind<b.kind?-1:1
    for(let i=0;i<a.pose.length;i++)if(a.pose[i]!==b.pose[i])return a.pose[i]-b.pose[i]
    return 0
  }
  active.sort(order)
  idle.sort(order)
  return active.some(({kind,pose},i)=>kind!==idle[i].kind||pose.some((v,k)=>Math.abs(v-idle[i].pose[k])>=1))
}

function state(sim:Sim){
  const {rows,ecs,level}=sim.snapshot()
  return JSON.stringify([sim.state.score,level,rows,ecs])
}

const probes=['right 15;up 15;left 15;down 15','a;wait 12;b;wait 12;c;wait 12',
  'tap 480 270;wait 6;tap 240 270;wait 6;tap 720 270','up+a 18','right+b 18']
const maxWork=3_000_000,maxPairs=16

/** Reproduce a visible response on a fresh pair of simulations. Require a
 * difference at two separated live samples, never a one-frame flash or an
 * ending. Return the actual replay for independent browser verification. */
export function verifyVisualProof(game:CreativeProject,report:PlaytestReport,witnessRoutes:string[]=[],reviewRoutes:string[]=[]){
  const tested=report.combination?.tests.filter(t=>t.passed).map(t=>t.actions)??[]
  const supplied=new Set([...witnessRoutes,...tested,...reviewRoutes])
  const routes=[...supplied].slice(0,maxPairs-probes.length).concat(probes)
  const project=game.format==='3d'?space:flat
  let work=0
  try{
    for(const route of routes){
      if(route.length>200)continue
      const moves=inputs(route)
      if(!moves?.some(m=>m.bits&255))continue
      // A discrete input can launch a projectile or place a permanent tile.
      // Continue briefly after release, within the normal input tape limits.
      const extended=route+';wait 15'
      const tail=extended.length<=200?inputs(extended):undefined
      const active=createFree(game),idle=createFree(game)
      report.runs+=2
      let first=0,used=false
      for(const {bits,duration} of tail??moves){
        for(let n=0;n<duration;n++){
          if(active.state.status!=='running'||idle.state.status!=='running')break
          used ||= !!(bits&255)
          work+=active.step(bits)+idle.step()
          report.ticks+=2
          if(work>=maxWork)throw Error()
          if(!used||active.state.status!=='running'||idle.state.status!=='running')continue
          if(n!==0&&n!==3&&n!==8&&n!==duration-1&&n%15)continue
          const live=active.frame(),still=idle.frame()
          work+=active.drawCost()+idle.drawCost()+(live.commands.length+still.commands.length)*12
          if(work>=maxWork)throw Error()
          if(!changed(project(live.commands),project(still.commands))||state(active)===state(idle)){
            first=0
            continue
          }
          const tick=live.tick
          if(!first)first=tick
          if(tick-first<3)continue
          const evidence='Player input changed the drawn playfield compared with idle at ticks '+first+' and '+tick+'.'
          report.checks.push({origin:'proof',requirement:'Visual response',status:'matched',evidence})
          const actions=tail&&tick>moves.reduce((total,move)=>total+move.duration,0)?extended:route
          return {evidence,actions,tick}
        }
      }
    }
  }catch{
    throw new PreviewError(422,'Visual response could not be verified. Simplify the update and drawing, then replay a short working control from spawn.','playtest')
  }
  throw new PreviewError(422,'Visual response missing. Draw the player, projectile, puzzle pieces or camera from live game state so an input visibly changes the playfield during play. Text and score alone are insufficient.','playtest')
}
