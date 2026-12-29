import {tokenizer} from 'acorn'
import {controlGuide} from '../src/creative/free/controlGuide'
import {createFree,packFree,type FreeSnapshot} from '../src/creative/free/game'
import {inputs} from '../src/creative/interactions'
import {HZ} from '../src/creative/tape'
import type {CreativeProject} from '../src/creative/types'
import {readComposition} from './creativeComposition'

// A player that costs no AI. It explores a game from its start the way a
// curious child would: try every control, go back to an interesting moment,
// continue from there. It only reports what it saw. A crash or a dead control
// is a defect. A victory it did not find is never one.

export type FreePlay={
  verdict:'clean'|'defect'|'unsure'
  /** What a repair needs to know. Set only for a proven defect. */
  issue?:string
  /** The game runs, but nobody can really play it. Worth one repair, never worth losing the game. */
  flaw?:string
  /** The flaw is what a test player concluded: this ending cannot be reached. */
  claim?:'win'|'lose'
  /** It is won with nobody at the controls. */
  idle?:true
  won?:{tick:number;score:number}
  lost?:{tick:number}
  /** The game has no victory, so it is played for the score. */
  endless?:true
  /** The rules have a defeat, but a player that tried to lose did not reach it. */
  safe?:true
  best:number
  stages:number
  ticks:number
  runs:number
  /** Played by the test player of the tested base that the game was made with. */
  base?:true
}
// The presses of the winning run. They stay in this process: a report travels, a recording does not.
const tapes=new WeakMap<FreePlay,number[]>()
export const winningTape=(report:FreePlay)=>report.won&&!report.flaw&&!report.issue?tapes.get(report):undefined
export const keepTape=(report:FreePlay,tape:number[])=>{tapes.set(report,tape)}
const seconds=(tick:number)=>(tick/HZ).toFixed(tick<300?1:0)+' s'
/** One line for the creator, with only what was seen. */
export function freePlayCheck({won,lost,endless,best,safe,flaw}:FreePlay){
  if(flaw)return {origin:'proof' as const,requirement:'Automatic player',status:'unverified' as const,
    evidence:('The automatic player found a problem. '+flaw).slice(0,480)}
  const ending=lost?' Losing is possible too, after '+seconds(lost.tick)+'.':safe?' It did not manage to lose, so the game may be too easy.':''
  return won?{origin:'proof' as const,requirement:'Automatic player',status:'matched' as const,
      evidence:'Won from the start in '+seconds(won.tick)+' with a score of '+won.score+'.'+ending}:
    endless&&best?{origin:'proof' as const,requirement:'Automatic player',status:'matched' as const,
      evidence:'Played for the score and reached '+best+'.'+ending}:
    {origin:'proof' as const,requirement:'Automatic player',status:'unverified' as const,
      evidence:'The game runs and answers the controls. The automatic player did not reach the victory'+
        (best?', its best score was '+best:'')+'.'+ending+' Play it once to see if the challenge feels right.'}
}
type Sim=ReturnType<typeof createFree>
type Move={bits:number;pulse:boolean;ticks:number;x:number;y:number}
type Cell={snapshot:FreeSnapshot;path:Move[];visits:number;score:number;stage:number;tick:number}

const spent=Symbol()
const press=16|32|64

export function calls(game:CreativeProject,wanted:string){
  return game.scripts.some(({id,source})=>{
    if(id==='draw')return false
    let named=false
    for(const token of tokenizer(source,{ecmaVersion:2022})){
      if(named&&token.type.label==='(')return true
      named=token.type.label==='name'&&(token as {value?:unknown}).value===wanted
    }
    return false
  })
}
// Numbers near the root, by name. A list can grow, so its rows are not stable.
export function numbers({rows}:FreeSnapshot){
  const all=new Map<string,number>()
  const walk=(row:unknown,path:string,depth:number)=>{
    if(!row||typeof row!=='object'||Array.isArray(row))return
    for(const [key,value] of Object.entries(row)){
      if(typeof value==='number')all.set(path+key,value)
      else if(depth&&Array.isArray(value))walk(rows[value[0] as number],path+key+'.',depth-1)
    }
  }
  walk(rows[0],'',2)
  return all
}
function look(sim:Sim){
  return JSON.stringify(sim.frame().commands.filter(c=>c.op!=='text'&&c.op!=='backdrop'))
}
// The state the game made, without the echo of the last input.
function mind(sim:Sim){
  const {rows,ecs}=sim.snapshot()
  return JSON.stringify([sim.state.status,sim.state.score,sim.currentStage(),rows,ecs])
}
function targets(sim:Sim){
  const spots:[number,number][]=[]
  for(const {op,args} of sim.frame().commands){
    if(op!=='circle'&&op!=='rect'&&op!=='sprite'&&op!=='text')continue
    const [x,y,w,h]=args.slice(op==='sprite'||op==='text'?1:0) as number[]
    if(op==='rect'&&(w>720||h>440))continue
    const px=Math.round(op==='rect'?x+w/2:x),py=Math.round(op==='rect'?y+h/2:y)
    if(px>=0&&px<960&&py>=0&&py<540)spots.push([px,py])
  }
  return spots
}

const controls:Record<number,string>={1:'Left',2:'Right',4:'Up',8:'Down',16:'A',32:'B',64:'C',128:'a click'}
/** When the game is won with nobody at the controls, the tick of that victory. */
export function winsAlone(game:CreativeProject,limit:number){
  const sim=createFree(game)
  let work=0
  while(sim.state.status==='running'&&sim.state.tick<limit&&work<20_000_000)work+=sim.step(packFree(0))
  return sim.state.status==='won'?sim.state.tick:undefined
}
/** Plays badly on purpose: waits, runs into every wall, presses one thing for ever. The tick of the first defeat. */
export function losesCarelessly(game:CreativeProject,limit=5400){
  const {mask}=controlGuide(game)
  let work=0
  for(const bits of [0,...[1,2,4,8,16,32,64,128].filter(b=>mask&b)]){
    const sim=createFree(game),most=bits?limit/3:limit
    while(sim.state.status==='running'&&sim.state.tick<most&&work<40_000_000)
      work+=sim.step(packFree(bits&(press|128)&&sim.state.tick%6>2?0:bits,480,270))
    if(sim.state.status==='lost')return sim.state.tick
  }
}
export const wonAlone=(tick:number)=>'The game is won after '+seconds(tick)+' without touching the controls. Only what the player does may lead to the victory.'

export const crashed=(report:FreePlay,error:unknown,when:string):FreePlay=>({...report,flaw:undefined,verdict:'defect',
  issue:'The game stops '+when+'. '+(error instanceof Error?error.message:'Runtime error').replace(/\s+/g,' ').slice(0,220)})

export function playFree(game:CreativeProject,budget=24_000):FreePlay{
  const report:FreePlay={verdict:'unsure',best:0,stages:1,ticks:0,runs:0}
  const {mask}=controlGuide(game)
  const directions=[1,2,4,8].filter(b=>mask&b),buttons=[16,32,64].filter(b=>mask&b),pointer=!!(mask&128)
  let seed=20261228
  const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const pick=<T,>(list:readonly T[])=>list[Math.floor(random()*list.length)]
  let work=0,longest=0
  function spend(amount:number,ticks=0){
    report.ticks+=ticks;work+=amount
    if(report.ticks+report.runs*40>budget||work>60_000_000)throw spent
  }
  // Tap and pulse release the control between presses, like a finger does.
  function run(sim:Sim,{bits,pulse,ticks,x,y}:Move,tape?:number[]){
    for(let n=0;n<ticks&&sim.state.status==='running';n++){
      const input=packFree(pulse&&n%6>2?bits&~(press|128):bits,x,y)
      tape?.push(input)
      spend(sim.step(input),1)
    }
  }
  const start=(snapshot?:FreeSnapshot)=>{
    report.runs++
    spend(400)
    return createFree(game,'',snapshot)
  }
  function finish(sim:Sim,path:Move[]){
    const {status,tick,score}=sim.state
    longest=Math.max(longest,tick)
    report.best=Math.max(report.best,score)
    report.stages=Math.max(report.stages,sim.currentStage())
    if(status==='running')return false
    sim.frame()
    if(status==='lost'&&tick<18_000)report.lost??={tick}
    if(status==='won'&&!report.won&&path.some(m=>m.bits)){
      // Confirm from the start, in one run, exactly as a person would play it.
      const again=start(),tape:number[]=[]
      for(const move of path)run(again,move,tape)
      if(again.state.status==='won'&&again.state.tick===tick){
        report.won={tick,score:again.state.score}
        keepTape(report,tape)
        if(path.length===1&&tick<45)report.flaw=(controls[path[0].bits]??'One press')+' alone wins the game after '+seconds(tick)+
          '. The victory needs the steps, dangers and distances that the request describes.'
      }
    }
    return true
  }
  const idle:Move={bits:0,pulse:false,ticks:12,x:480,y:270}
  let watching='at the start'
  try{
    const canWin=calls(game,'win'),canLose=calls(game,'lose')
    const still=start()
    look(still)
    run(still,idle)
    const base=numbers(still.snapshot()),picture=look(still),thought=mind(still)
    const steering=new Map<string,number>()
    let reacts=false,notices=false
    const first:Move[]=[...directions,...buttons].flatMap(bits=>[
      {bits,pulse:!!(bits&press),ticks:12,x:480,y:270}])
    if(pointer)for(const [x,y] of [...targets(start()).slice(-10),[480,270]])first.push({bits:128,pulse:true,ticks:12,x,y})
    for(const move of first){
      watching='when the player uses the controls'
      const sim=start()
      run(sim,move)
      reacts||=sim.state.status!=='running'||look(sim)!==picture||sim.state.score!==still.state.score
      notices||=reacts||mind(sim)!==thought
      if(finish(sim,[move]))continue
      for(const [key,value] of numbers(sim.snapshot())){
        const change=Math.abs(value-(base.get(key)??value))
        if(change>1e-6&&/(?:^|\.)(?:x|y|z|px|py|pz|lane|row|col|cx|cy|gx|gy|pos|dist|distance|progress)$/i.test(key))
          steering.set(key,Math.max(steering.get(key)??0,change))
      }
    }
    if(!notices){
      // Some games open with a short countdown.
      for(const move of first){
        const sim=start(),twin=start()
        for(const [s,m] of [[sim,move],[twin,idle]] as const){run(s,{...idle,ticks:120});run(s,{...m,ticks:20})}
        if(mind(sim)!==mind(twin)){notices=true;break}
      }
      // A pointer can miss a small target, so only a dead keyboard is proven.
      if(!notices&&!pointer)return {...report,verdict:'defect',
        issue:'No control changes the game. Connect the controls to the player and draw the result.'}
    }
    // Remember one moment for each place the player reached.
    const axes=[...steering].sort((a,b)=>b[1]-a[1]).slice(0,3)
    const cells=new Map<string,Cell>()
    const keep=(sim:Sim,path:Move[])=>{
      const snapshot=sim.snapshot(),values=numbers(snapshot),stage=sim.currentStage()
      const {score,tick}=sim.state
      const where=axes.map(([key,step])=>Math.round((values.get(key)??0)/(step*2.5)))
      const id=[stage,score,...where,axes.length?0:Math.floor(tick/60)].join()
      const old=cells.get(id)
      if(old&&old.tick<=tick){old.visits++;return}
      cells.set(id,{snapshot,path,visits:old?.visits??0,score,stage,tick})
    }
    keep(start(),[])
    // The builder's own test routes are good places to start from.
    for(const {actions} of readComposition(game)?.tests??[]){
      const moves=inputs(actions)
      if(!moves)continue
      watching='on a route the builder suggested'
      const sim=start()
      let path:Move[]=[]
      for(const {bits,duration} of moves){
        for(let left=duration;left>0;left-=30){
          const move:Move={bits:bits&255,pulse:false,ticks:Math.min(30,left),x:((bits>>8)&255)*960/255,y:(bits>>16)*540/255}
          run(sim,move);path=[...path,move]
          if(finish(sim,path))break
          keep(sim,path)
        }
        if(sim.state.status!=='running')break
      }
    }
    let last=0
    while(!report.won||!report.lost&&canLose&&last++<20){
      watching='in a longer game'
      const all=[...cells.values()]
      if(!all.length)break
      const top=Math.max(...all.map(c=>c.score)),level=Math.max(...all.map(c=>c.stage))
      // Mostly the furthest places, sometimes any place seen rarely.
      let from=all[0],value=-1
      for(let n=0;n<10;n++){
        const c=pick(all)
        const worth=(1+(c.stage===level?2:0)+(top?2*c.score/top:0)+c.tick/1800)/(1+c.visits)*(0.4+random())
        if(worth>value){value=worth;from=c}
      }
      from.visits++
      const sim=start(from.snapshot)
      let path=from.path
      for(let n=0;n<6;n++){
        let bits=0
        if(directions.length&&random()<.86){
          bits=pick(directions)
          if(random()<.35)bits|=pick(directions)
          if((bits&3)===3||(bits&12)===12)bits&=5
        }
        if(buttons.length&&random()<.6)bits|=pick(buttons)
        let x=480,y=270
        if(pointer&&(random()<.5||!bits)){
          const spots=targets(sim)
          if(spots.length){[x,y]=pick(spots);bits|=128}
        }
        const move:Move={bits,pulse:random()<.7,ticks:random()<.2?40+Math.floor(random()*50):6+Math.floor(random()*30),x,y}
        run(sim,move)
        path=[...path,move]
        if(finish(sim,path))break
        if(!n||n===3)sim.frame()
        keep(sim,path)
      }
      if(cells.size>1500)break
      if(!canWin&&report.lost&&report.best>0)break
    }
    if(!canWin)report.endless=true
  }catch(error){
    if(error!==spent)return crashed(report,error,watching)
  }
  // Nobody pressed anything and won. A person must take part in a victory.
  let alone:number|undefined
  try{alone=report.won&&winsAlone(game,Math.min(2700,report.won.tick+300))}
  catch(error){return crashed(report,error,'while the player waits')}
  if(alone){report.flaw=wonAlone(alone);report.idle=true}
  // Every run, with every control, ended before a person could react.
  else if(!report.won&&report.lost&&longest<90&&report.runs>40)
    report.flaw='The round is lost after '+seconds(longest)+' at most, whatever the player does. Start in a safe place, with ground under the player and time to react.'
  if(report.flaw)return report
  if(report.won?report.won.tick>=45:report.endless&&report.best>0)report.verdict='clean'
  return report
}
