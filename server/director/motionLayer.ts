import {createFree,packFree} from '../../src/creative/free/game'
import {readState} from '../../src/creative/interactions'
import type {CreativeProject} from '../../src/creative/types'
import {actorGeometry} from './animationEvidence'

const choice=(values:string[])=>({type:'string',enum:values})
const materials={
  copper:['#5a3527','#ffb539','#743713'],
  steel:['#334968','#59ebf5','#18294a'],
  ember:['#532936','#ff7748','#411934'],
}

// Bind a timed action to the actual moving body. Offer the art model only
// existing coordinates and clocks that match a replay. Unsupported rigs
// stay on the normal scoped draw editor.
export function motionLayer(game:CreativeProject){
  try{
    const sim=createFree(game)
    for(let n=0;n<6;n++)sim.step()
    const snap=()=>({body:actorGeometry(sim.frame()),state:sim.snapshot()})
    const start=snap()
    sim.step(packFree(16))
    const first=snap()
    for(let n=0;n<4;n++)sim.step()
    const later=snap()
    const actor=start.body
    if(!actor||first.body?.id!==actor.id||later.body?.id!==actor.id||sim.state.status!=='running')return
    const {center,r,ground,width}=actor
    const dz=later.body.center.z-center.z
    if(Math.abs(dz)<r*.1||Math.abs(later.body.center.y-center.y)>r*.1||width>r*.3)return
    const names=Array.from(new Set(game.scripts.flatMap(file=>
      file.source.match(/\bs(?:\.[a-zA-Z_]\w*){1,3}\b/g)??[]))).slice(0,180)
    const fields=names.flatMap(name=>{
      const [a,b,c]=[start,first,later].map(s=>readState(s.state,name))
      if(a===undefined||b===undefined||c===undefined)return []
      return [{name,a,b,c}]
    })
    const axis=(key:'x'|'z')=>fields.filter(({a,b,c,name})=>Math.abs(a-center[key])<.001&&
      Math.abs(b-first.body!.center[key])<.001&&Math.abs(c-later.body!.center[key])<.001&&
      (key==='z'||/x$/i.test(name))).map(f=>f.name)
    const xs=axis('x'),zs=axis('z')
    if(!xs.length)xs.push(String(center.x))
    const clocks=fields.filter(f=>f.a===0&&f.b>=9&&f.b<=180&&Math.abs(f.b-f.c-4)<.001)
    if(!clocks.length||!zs.length)return
    const options={
      result:['patch','rights','unsafe','unsupported'],x:xs,z:zs,countdown:clocks.map(f=>f.name),
      palette:Object.keys(materials),stroke:['strong','smooth'],cadence:['single','double'],
    }
    const schema={type:'object',additionalProperties:false,required:Object.keys(options),
      properties:Object.fromEntries(Object.entries(options).map(([k,list])=>[k,choice(list)]))}
    const compile=(reply:Record<string,unknown>)=>{
      if(reply.result!=='patch'||Object.keys(reply).length!==schema.required.length||
        !Object.entries(options).every(([k,list])=>typeof reply[k]==='string'&&list.includes(reply[k])))return
      const [arm,glove,shaft]=materials[reply.palette as keyof typeof materials]
      const clock=clocks.find(f=>f.name===reply.countdown)!
      const cycles=reply.cadence==='double'&&clock.b>=15?2:1
      const n=(x:number)=>Number(x.toFixed(5))
      const travel=Math.sign(dz)
      // One shared joint per hand and a fixed shaft length. The tip stays
      // near the measured floor throughout the push and recovery phases.
      const code=[
        'if('+clock.name+'>0){',
        'let jcPhase=1-'+clock.name+'/'+n(clock.b+1)+';',
        'let jcPush=.5-.5*cos(jcPhase*'+n(2*Math.PI*cycles)+');',
        'let jcTilt=.14+jcPush*'+(reply.stroke==='strong'?'.75':'.59')+';',
        'let jcY='+n(ground+.08*r)+'+cos(jcTilt)*'+n(2.1*r)+';',
        'let jcZ='+reply.z+'+(.46-jcPush)*'+n(travel*r)+';',
        'let jcEnd=jcZ-sin(jcTilt)*'+n(travel*r*2.1)+';',
      ]
      for(const side of [-1,1]){
        const x=(offset:number)=>reply.x+'+('+n(side*offset*r)+')'
        const hand=x(1.45)+',jcY,jcZ'
        const tip=x(1.96)+','+n(ground+.08*r)+',jcEnd'
        code.push("line("+x(.61)+','+n(center.y+.36*r)+','+reply.z+','+hand+",'"+arm+"',"+n(.31*r)+");",
          "line("+hand+','+tip+",'"+shaft+"',"+n(Math.max(width,.155*r))+");",
          "sphere("+hand+','+n(.24*r)+",'"+glove+"');",
          "sphere("+tip+','+n(.105*r)+",'"+shaft+"');")
      }
      return code.join('\n')+'\n}'
    }
    return {schema,compile}
  }catch{return}
}
