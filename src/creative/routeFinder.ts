import {hasCustomDuo} from './duo/custom'
import {controlGuide} from './free/controlGuide'
import {createFree,testProgram,type FreeSnapshot} from './free/game'
import {coreScripts,maxModules,moduleId,sourceBudget,sourceSize} from './free/modules'
import {inputs,parseInteraction,runInteractions,type Interaction} from './interactions'
import {storedChecks} from './lab'
import type {CreativeProject} from './types'

export type RouteResult={
  attempts:number
  ticks:number
  wins:number
  route?:Interaction
  bestScore:number
  reason:'won'|'limit'|'exhausted'|'unsupported'
}
type Options={maxTrials?:number;progress?:(attempts:number)=>void}
type Path={actions:string;ticks:number;shape:string;rank:number}
const maxTicks=12000,maxWork=12_000_000,checkBudget=3_000_000
const keys=['left','right','up','down','a','b','c']
const hold=(key:string,n:number)=>n>1?key+' '+n:key

// Keep the physical release semantics of repeated taps. A held final input
// can usually be shortened to the winning tick, subject to a fresh replay.
function trimWin(actions:string,ticks:number){
  const parts=actions.split(';')
  for(let i=0;i<parts.length;i++){
    const prefix=parts.slice(0,i+1)
    const length=inputs(prefix.join(';'))!.reduce((n,s)=>n+s.duration,0)
    if(length<ticks)continue
    const [key,n='1']=prefix[i].split(' ')
    const duration=Number(n)-(length-ticks)
    if(key!=='tap')prefix[i]=duration<=0?'wait':hold(key,duration)
    return prefix.join(';')
  }
  return actions
}

// Only numeric observations from a real run guide the beam. Nothing here
// inspects the game's solution, writes to its VM or leaves the local search.
function counters(snapshot:FreeSnapshot){
  const root=snapshot.rows[0]
  const data=snapshot.hasWorld&&!Array.isArray(root)&&Array.isArray(root.game)?snapshot.rows[root.game[0]]:root
  return Object.values(data).slice(0,32).map(v=>typeof v==='number'||typeof v==='boolean'?Number(v):0)
}

function* variants(actions:string){
  const parts=actions.split(';')
  if(parts.length>1){
    yield [...parts].reverse().join(';')
    for(let i=0;i<parts.length;i++){
      yield parts.filter((_,j)=>j!==i).join(';')
      if(i+1<parts.length){
        const swap=[...parts]
        swap[i]=parts[i+1];swap[i+1]=parts[i]
        yield swap.join(';')
      }
    }
  }
  for(const [i,part] of parts.entries()){
    const [key,n='1']=part.split(' ')
    if(key==='tap'||Number(n)<=1)continue
    for(const count of [1,Math.floor(Number(n)/2),Number(n)-1]){
      yield parts.map((step,j)=>i===j?hold(key,count):step).join(';')
    }
  }
}

function allowed(project:CreativeProject){
  const files=project?.scripts
  return project?.version===1&&(project.format==='2d'||project.format==='3d')&&
    Array.isArray(project.scenes)&&!project.scenes.length&&Array.isArray(files)&&files.length>=3&&files.length<=3+maxModules&&
    files.every((f,i)=>typeof f?.source==='string'&&f.source.length<=sourceBudget&&
      (i<3?f.id===coreScripts[i]:moduleId(f.id)))&&new Set(files.map(f=>f.id)).size===files.length&&
    sourceSize(files)<=sourceBudget&&!hasCustomDuo(project)
}

export function findRoute(project:CreativeProject,{maxTrials=160,progress}:Options={}):RouteResult{
  const cap=Number.isFinite(maxTrials)?Math.min(320,Math.max(0,Math.floor(maxTrials))):0
  let attempts=0,ticks=0,bestScore=0,wins=0,work=0
  let best:Interaction|undefined, winningTick=Infinity
  const visited=new Set<string>()
  const limited=()=>attempts>=cap||ticks>=maxTicks||work>=maxWork
  const done=()=>winningTick===1||limited()
  const answer=(reason:RouteResult['reason']):RouteResult=>({attempts,ticks,wins,bestScore,reason})
  try{
    if(!allowed(project))return answer('unsupported')
    if(!cap)return answer('limit')
    // The same bounded startup, visibility and input smoke checks used by
    // Creative validation. Never try to solve an invalid or blank scene.
    testProgram(project)
    const {mask}=controlGuide(project),compileCost=sourceSize(project.scripts)
    const buttons=keys.filter((_,i)=>mask&(1<<i))
    const directions=buttons.filter(b=>b.length>1)
    const triggers=buttons.filter(b=>b.length===1)
    const taps=mask&128?['tap 480 270','tap 240 135','tap 720 405','tap 240 405','tap 720 135']:[]
    const moves=[...buttons,'wait',...taps.slice(0,1)]
    const chords=buttons.flatMap((a,i)=>buttons.slice(i+1)
      .filter(b=>!(a==='left'&&b==='right'||a==='up'&&b==='down')).map(b=>a+'+'+b))
    if(triggers.length===3)chords.push(triggers.join('+'))
    const claimsWin=(test:Interaction)=>Number(test.field==='won'&&test.op==='eq'&&test.value===1)
    const seeds=(storedChecks(project)??[]).sort((a,b)=>claimsWin(b)-claimsWin(a))
      .map(test=>test.actions.trim().toLowerCase().replace(/ +/g,' ').replace(/ *; */g,';'))
    let baseline:number[]|undefined
    function probe(actions:string):Path|undefined{
      if(done()||visited.has(actions))return
      const test=parseInteraction({actions,field:'won',op:'eq',value:1})
      if(!test)return
      visited.add(actions)
      attempts++
      progress?.(attempts)
      const game=createFree(project)
      const initial=baseline??=counters(game.snapshot())
      // Charge all frames to the search budget so a broken intermediate
      // draw fails safely. Only sampled frames count against the individual
      // check, matching the replay budget in runInteractions.
      work+=compileCost
      let cost=0
      const draw=(sampled:boolean)=>{
        const frame=game.frame()
        const expense=game.drawCost()+frame.commands.length*12
        work+=expense
        if(sampled)cost+=expense
      }
      draw(true)
      for(const step of inputs(actions)!){
        for(let i=0;i<step.duration&&game.state.status==='running';i++){
          if(ticks>=maxTicks||work>=maxWork||cost>=checkBudget||game.state.tick>=winningTick-1)return
          const expense=game.step(step.bits)
          ticks++;work+=expense;cost+=expense
          draw(i===0||i===step.duration-1||game.state.tick%15===0||game.state.status!=='running')
          bestScore=Math.max(bestScore,game.state.score)
        }
        if(game.state.status!=='running')break
      }
      if(cost>=checkBudget||game.state.status==='lost')return
      const snapshot=game.snapshot()
      if(game.state.status==='won'){
        const short=trimWin(actions,game.state.tick)
        for(const route of new Set([short,actions])){
          const proof=parseInteraction({...test,actions:route})
          if(!proof)continue
          const [verified]=runInteractions(project,[proof])
          if(verified.passed&&verified.ticks===game.state.tick){
            best=proof;winningTick=verified.ticks;wins++
            break
          }
        }
        return
      }
      const values=counters(snapshot)
      const novelty=values.reduce((total,n,i)=>total+Math.min(8,Math.log2(1+Math.abs(n-(initial[i]??0)))),0)
      const level=game.currentStage(),points=game.state.score
      return {actions,ticks:game.state.tick,shape:JSON.stringify([level,points,values]),
        rank:level*1000+Math.log2(1+points)*50+novelty}
    }
    const frontier:Path[]=[]
    function tryPath(actions:string){
      const path=probe(actions)
      if(path)frontier.push(path)
    }
    // Treat supplied checks as suggestions, regardless of their asserted
    // result. Each path is tested against the actual win condition.
    for(const seed of seeds)tryPath(seed)
    const tweakLimit=Math.floor(cap*.18)
    for(const seed of seeds){
      for(const route of variants(seed)){
        if(done()||attempts>=tweakLimit)break
        tryPath(route)
      }
    }
    for(const move of [...moves,...taps.slice(1),...chords])tryPath(move)
    for(const move of [...buttons,'wait'])tryPath(hold(move,30))

    // Each layer expands a small set of distinct outcomes. Prefer short
    // paths when a hold and a tap arrive at the same state. Explicit waits
    // make repeated direction presses distinct in the shared input parser.
    function expand(start:Path[],macro:boolean,until:number){
      let layer=start
      const expanded=new Set<string>()
      for(let depth=0;depth<16&&layer.length&&!done()&&attempts<until;depth++){
        const beam:Path[]=[]
        for(const path of layer.filter(p=>p.ticks+1<winningTick).sort((a,b)=>b.rank-a.rank||a.ticks-b.ticks)){
          if(expanded.has(path.shape))continue
          expanded.add(path.shape)
          beam.push(path)
          if(beam.length===4)break
        }
        layer=[]
        for(const path of beam)for(const move of moves){
          if(done()||attempts>=until)return
          const repeated=path.actions.split(';').at(-1)===move
          const next=macro&&['right','up','left','down','wait'].includes(move)?hold(move,15):
            repeated&&move!=='wait'&&!move.startsWith('tap ')?'wait;'+move:move
          const trial=probe(path.actions+';'+next)
          if(trial)layer.push(trial)
        }
      }
    }
    expand(frontier,false,Math.ceil(cap*.65))
    // Two otherwise identical snapshots may need different timing. Try
    // delayed presses and starting a long movement after activating a switch.
    function timed(){
      const until=Math.min(attempts+32,Math.ceil(cap*.84))
      for(const direction of directions)for(const action of triggers){
        if(done()||attempts>=until)return
        tryPath(action+';'+hold(direction,120))
      }
      for(const span of [60,10,20,30,90,150,180])for(const first of ['wait',...directions])for(const press of triggers){
        if(done()||attempts>=until)return
        if(span>=winningTick-1)continue
        tryPath(hold(first,span)+';'+press)
      }
    }
    timed()
    for(const move of [...buttons,...chords,'wait']){
      if(done())break
      tryPath(hold(move,90))
    }
    for(const move of [...buttons,'wait']){
      if(done())break
      tryPath(hold(move,600))
    }
    expand(frontier,true,cap)
    // Remove redundant waits or a detour from a discovered path. Every
    // improvement must replay independently in the same checker as Test game.
    if(best&&!done())for(const route of variants(best.actions)){
      if(done())break
      probe(route)
    }
    if(best)return {...answer('won'),route:best,ticks:winningTick}
    return answer(limited()?'limit':'exhausted')
  }catch{return answer('unsupported')}
}
