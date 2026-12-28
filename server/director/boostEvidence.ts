import {createFree,packFree,type FreeSnapshot} from '../../src/creative/free/game'
import {readState} from '../../src/creative/interactions'
import {HZ} from '../../src/creative/tape'
import type {CreativeProject} from '../../src/creative/types'

// Evidence for the independent reviewer. Geometry samples are deliberately
// separate from the speed check. An extra shape alone proves no animation.
type Frame={tick:number;added:{kind:string;size:number[];rotation:number[]}[]}
type Evidence={status:'measured'|'inconclusive'|'failed';evidence:string;frames?:Frame[]}
export type BehaviorEvidence={boost?:Evidence;winningRoute?:string
  animation?:ReturnType<typeof import('./animationEvidence').animationEvidence>}
const uncertain=(evidence:string):Evidence=>({status:'inconclusive',evidence})
const failed=(evidence:string):Evidence=>({status:'failed',evidence})
const round=(n:number)=>Number(n.toFixed(3))

function actionFrame(active:ReturnType<typeof createFree>,idle:ReturnType<typeof createFree>):Frame{
  function shapes(sim:typeof active){
    return sim.frame().commands.flatMap(({op,args})=>{
      if(!['sphere','box','cylinder','cone'].includes(op))return []
      const dims=op==='sphere'?1:op==='box'?3:2
      const size=(args.slice(3,3+dims) as number[]).map(round)
      const rotation=(args.slice(4+dims,7+dims) as number[]).map(round)
      return [{kind:op,size,rotation}]
    })
  }
  // Ignore camera travel, absolute position, HUD and color. Count identical
  // primitives separately so paired pieces remain observable.
  const counts=new Map<string,number>()
  for(const shape of shapes(idle)){
    const key=JSON.stringify(shape)
    counts.set(key,(counts.get(key)??0)+1)
  }
  const added=shapes(active).filter(shape=>{
    const key=JSON.stringify(shape),remaining=counts.get(key)??0
    if(remaining)counts.set(key,remaining-1)
    return !remaining
  }).slice(0,10)
  return {tick:active.state.tick,added}
}

export function pursuitBoostRequest(prompt:string){
  const text=prompt.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ')
  if(!/\b(?:pursuers?|chasers?|pursuit|chased|chasing|hunters?|predators?|enemies|enemy|wolves|wolf|coyotes?|urmarir\w*|urmarit\w*|urmareste|urmaresc|inamic\w*|dusman\w*|lup(?:ul|i|ii)?|coiot\w*)\b/.test(text))return false
  if(/\b(?:remove|disable|without|no|scoate|elimina|fara|dezactiveaza|nu vreau|keep|preserve|pastreaza)\b[^.!?]{0,36}\b(?:boost\w*|turbo|acceler\w*)\b/.test(text)||
     /\b(?:permanent\w*|hold (?:down )?space|tine\w* (?:apasat\w* )?(?:tasta )?(?:space|spatiu)|while held|only when|doar cand|doar daca)\b/.test(text)||
     /\b(?:change|reduce|adjust|schimba|modifica|scade)\b[^.!?]{0,40}\b(?:cooldown|recharge|reincarcare)\b/.test(text))return false
  return text.split(/[.!?]/).some(line=>
    /\b(?:space(?:bar)?|spatiu(?:l)?)\b/.test(line)&&
    !/\b(?:space|spatiu)\s+(?:to |for |pentru )?(?:jump\w*|sar\w*|runner|ship|game)\b/.test(line)&&
    /\b(?:boost\w*|turbo|speed (?:up|burst|increase)|burst of speed|(?:go|run|move) faster|outrun|acceler\w*|(?:dau|da|prind\w*|mare\w*|cre\w*) (?:mai multa )?viteza|viteza mai mare|mai repede)\b/.test(line))
}

// Only use positions and signed travel distances from live simulation. A
// speed label, timer, score or boost flag alone cannot prove acceleration.
const player=/^(?:player|hero|runner|avatar|racer|vehicle|car|skater|p)?(x|y|z|position|progress|distance|dist|d)$/
const pursuer=/^(?:enemy|enemies|foe|chaser|pursuer|hunter|rival|predator|hound|wolf|wolves|coyote|pack|opponent|guard|bot)s?(x|y|z|position|progress|distance|dist|d)$/
const separation=/^(?:gap|lead|leadgap|chasegap|pursuitgap|enemygap|chasergap|pursuergap)$/
function positions(snapshot:FreeSnapshot){
  const {rows}=snapshot
  const fields:{path:string;axis:string;role:'player'|'pursuer'|'gap'}[]=[]
  const visited=new Set<number>()
  function collect(index:number,path:string,depth:number){
    const row=rows[index]
    if(!row||depth>3||visited.has(index)||visited.size>=128)return
    visited.add(index)
    for(const [key,value] of Object.entries(row).slice(0,64)){
      if(fields.length>=96)return
      const field=path+'.'+key
      if(Array.isArray(value)){collect(value[0],field,depth+1);continue}
      if(typeof value!=='number')continue
      const name=field.slice(2).replace(/[._0-9]/g,'').toLowerCase()
      const hero=player.exec(name),enemy=pursuer.exec(name)
      if(!hero&&!enemy&&!separation.test(name))continue
      const axis=(hero??enemy)?.[1]??''
      fields.push({path:field,axis:/^[xyz]$/.test(axis)?axis:'distance',role:hero?'player':enemy?'pursuer':'gap'})
    }
  }
  const root=rows[0]
  collect(snapshot.hasWorld&&!Array.isArray(root)&&Array.isArray(root.game)?root.game[0]:0,'s',0)
  return fields
}

// Select the nearest approaching actor on the same travel axis. In a
// track-relative game with no pursuer coordinate, infer travel from the gap.
function trajectory(start:FreeSnapshot,before:FreeSnapshot){
  const fields=positions(before)
  const candidates=[]
  for(const runner of fields.filter(f=>f.role==='player')){
    const from=readState(start,runner.path),to=readState(before,runner.path)
    if(from===undefined||to===undefined||from===to)continue
    const sign=Math.sign(to-from)
    for(const target of fields){
      const inferred=target.role==='gap'
      if(!inferred&&(target.role!=='pursuer'||runner.axis!==target.axis))continue
      const read=(sample:FreeSnapshot)=>{
        const p=readState(sample,runner.path),t=readState(sample,target.path)
        if(p===undefined||t===undefined)return
        return {position:sign*p,gap:inferred?t:sign*(p-t)}
      }
      const a=read(start),b=read(before)
      if(!a||!b||b.gap<=0||b.gap>a.gap+1e-6)continue
      candidates.push({read,before:b,base:(b.position-a.position)*HZ/before.tick,inferred,axis:runner.axis})
    }
  }
  const direct=candidates.filter(c=>!c.inferred)
  const choices=direct.length?direct:candidates
  if(new Set(choices.map(c=>c.axis)).size>1)return
  return choices.sort((a,b)=>a.before.gap-b.before.gap)[0]
}

export function boostEvidence(project:CreativeProject,prompt:string):Evidence|undefined{
  if(!pursuitBoostRequest(prompt))return
  const incomplete=()=>uncertain('Space boost needs a longer unobstructed chase to verify acceleration, separation and recovery.')
  if(!project.format)return incomplete()
  try{
    const control=createFree(project),start=control.snapshot()
    let work=0
    for(let i=0;i<6;i++)work+=control.step()
    if(control.state.status!=='running')return incomplete()
    const checkpoint=control.snapshot(),track=trajectory(start,checkpoint)
    if(!track)return uncertain('No unambiguous advancing player and pursuing actor were observable from spawn.')
    // Fork the complete deterministic state including seed, timers and input.
    const active=createFree(project,'',checkpoint)
    const frames:Frame[]=[]
    let prior=track.before,other=prior,boostTicks=0,returned=0,speed=0,chaser=0,gain=0,gap=0
    const epsilon=Math.max(1e-6,track.base*.001)
    for(let tick=1;tick<=4*HZ;tick++){
      work+=control.step()+active.step(packFree(tick===1?16:0))
      if(work>2_000_000||active.state.status!=='running'||control.state.status!=='running')return incomplete()
      const a=track.read(active.snapshot()),b=track.read(control.snapshot())
      if(!a||!b||a.gap<=0||b.gap<=0)return incomplete()
      const v=(a.position-prior.position)*HZ,normal=(b.position-other.position)*HZ
      const closing=(a.gap-prior.gap)*HZ
      prior=a;other=b
      if(v>normal+epsilon&&v>track.base+epsilon){
        if(project.format==='3d'&&[0,4,9].includes(boostTicks)){
          frames.push(actionFrame(active,control))
          work+=active.drawCost()+control.drawCost()
        }
        boostTicks++;returned=0
        speed+=v;chaser+=v-closing;gap=a.gap;gain=a.gap-b.gap
      }else if(boostTicks&&normal>0&&Math.abs(v-normal)<=epsilon){
        if(++returned<3)continue
        if(boostTicks<2||speed<=chaser+epsilon||gap<=track.before.gap||gain<=epsilon)
          return failed('Space must increase forward travel above the pursuer speed and open the gap for several ticks.')
        return {status:'measured',...(frames.length?{frames}:{}),evidence:'Space at tick 7 vs idle. Player speed '+round(track.base)+' → '+round(speed/boostTicks)+
          ' → '+round(v)+' units/s, '+boostTicks+' boosted ticks. Pursuer '+round(chaser/boostTicks)+(track.inferred?' inferred':'')+
          '. Gap '+round(track.before.gap)+' → '+round(gap)+' (+'+round(gain)+' vs idle).'}
      }else if(!boostTicks&&tick>=HZ/2){
        return failed('Space did not increase forward travel versus the same chase without the key during the first half second.')
      }else returned=0
    }
    return incomplete()
  }catch{return incomplete()}
}
