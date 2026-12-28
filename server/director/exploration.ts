import {controlGuide} from '../../src/creative/free/controlGuide'
import {createFree} from '../../src/creative/free/game'
import {sourceSize} from '../../src/creative/free/modules'
import {inputs} from '../../src/creative/interactions'
import type {PlaytestReport} from '../../src/creative/playtest'
import type {CreativeProject} from '../../src/creative/types'
import {readComposition} from '../creativeComposition'

type State=ReturnType<typeof createFree>
type Run={route:string;tick:number;score:number;status:State['state']['status'];stage:number;shape:string;first:string}
const buttons=['left','right','up','down','a','b','c','tap 480 270']
const exhausted=Symbol()

// Only the state the game created counts. The raw input, replay length and
// random seed change even when a button has no effect. Never persist snapshots.
function signature(sim:State){
  const {rows,ecs}=sim.snapshot()
  return JSON.stringify([sim.state.status,sim.state.score,sim.currentStage(),rows,ecs])
}

// Replay each branch from spawn, including the steps leading to the branch.
// This keeps release ticks, pointer state, random events and physics identical
// to the actual player. No puzzle-specific state or generated hints are needed.
function player(game:CreativeProject,report:PlaytestReport){
  const cache=new Map<string,Run>()
  const cost=sourceSize(game.scripts)
  let work=0,ticks=0
  function spend(amount:number){
    work+=amount
    if(work>1_200_000||ticks>1800)throw exhausted
  }
  const targets:string[]=[]
  function play(route:string){
    const existing=cache.get(route)
    if(existing)return existing
    const sequence=route.length<=200&&inputs(route)
    if(!sequence)return
    if(cache.size>=32)throw exhausted
    spend(cost)
    const sim=createFree(game)
    report.runs++
    function draw(){
      const frame=sim.frame()
      spend(sim.drawCost()+frame.commands.length*12)
      return frame
    }
    if(!cache.size&&game.format==='2d'&&(controlGuide(game).mask&128)){
      // Sample centers of visible shapes for touch-only puzzles. A selector
      // is only a guess: only a live tap can establish an actual outcome.
      for(const {op,args} of draw().commands){
        if(op!=='circle'&&op!=='rect'&&op!=='sprite')continue
        const [x,y,w,h]=args.slice(op==='sprite'?1:0) as number[]
        if(op==='rect'&&(w>720||h>440))continue
        const px=Math.round(op==='rect'?x+w/2:x),py=Math.round(op==='rect'?y+h/2:y)
        const tap='tap '+px+' '+py
        if(px>=0&&px<960&&py>=0&&py<540&&!targets.includes(tap))targets.push(tap)
        if(targets.length===5)break
      }
    }
    let first=''
    for(const move of sequence){
      for(let i=0;i<move.duration&&sim.state.status==='running';i++){
        ticks++
        report.ticks++
        spend(sim.step(move.bits))
        if(sim.state.tick===1)first=signature(sim)
        if(!i||i===move.duration-1||sim.state.status!=='running'||sim.state.tick%30===0)draw()
      }
      if(sim.state.status!=='running')break
    }
    const {tick,score,status}=sim.state
    const result={route,tick,score,status,stage:sim.currentStage(),first,shape:signature(sim)}
    cache.set(route,result)
    return result
  }
  return {play,cache,targets}
}

const shortened=(key:string)=>key.startsWith('tap')?key+';wait 6':key+' 8'
const changed=(run:Run,idle:Run)=>run.first!==idle.first||run.shape!==idle.shape
const describe=(run:Run)=>run.route.slice(0,80)+' → '+run.status+' at tick '+run.tick

function intentionalChange(prompt:string){
  const text=prompt.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  return /\b(?:remap|rebind|instead|swap|invert|switch to|redesign|rework|inverseaza|refa jocul)\b/.test(text)||
    /\b(?:replace|change|remove|disable|use|move|inlocui\w*|elimin\w*|scoate|dezactiv\w*|schimba|muta|foloseste)\b.{0,50}\b(?:controls?|keys?|bindings?|keybinds?|buttons?|space|arrows?|taste?\w*|comenzi\w*|control\w*|saget\w*|buton\w*)\b/.test(text)
}

export function exploreGame(game:CreativeProject,report:PlaytestReport,prior?:CreativeProject,prompt=''){
  const active=player(game,report)
  const before=prior?.format===game.format&&prior?player(prior,report):undefined
  const keys=(g:CreativeProject)=>{
    const {mask}=controlGuide(g)
    return buttons.filter((_,i)=>mask&(1<<i))
  }
  const available=keys(game)
  let failure='',current='',unexplored=false,compared=0,preserved=0
  const play=(route:string)=>{
    current=route
    return active.play(route)
  }
  const baseline=(route:string)=>{
    // An old defect is not evidence that this revision introduced it.
    try{return before?.play(route)}catch{return}
  }
  const branches:Run[]=[]
  try{
    const idle=play('wait 8')!
    const previous=baseline('wait 8')
    if(before&&previous&&prior){
      for(const key of new Set([...keys(prior),...before.targets])){
        const old=baseline(shortened(key))
        if(!old||!changed(old,previous))continue
        const next=play(old.route)!
        compared++
        if(changed(next,idle)){preserved++;continue}
        // Timing can change. Require both a missing binding and a lost
        // measured response before blocking an unrelated edit.
        if(!key.startsWith('tap')&&!available.includes(key)&&!intentionalChange(prompt)){
          failure='Edit regression. '+old.route+' changed gameplay in the saved version but now matches idle and its binding is absent. Restore this control without reverting the requested edit.'
          break
        }
      }
      if(!failure)for(const test of readComposition(prior)?.tests??[]){
        const old=baseline(test.actions)
        if(!old||old.status==='running')continue
        const next=play(old.route)!
        compared++
        if(next.status===old.status)preserved++
        // A changed route after an intentional gameplay edit can be valid.
        // The normal victory/creator gates still verify the changed rules.
      }
    }
    if(!failure){
      for(const key of new Set([...available,...active.targets])){
        const run=play(shortened(key))!
        if(changed(run,idle))branches.push(run)
      }
      play('wait 180')
      // Explore changed states first. Keep escapes and adverse routes
      // separate so a losing prefix can never become a winning witness.
      const live=branches.filter(r=>r.status==='running')
        .sort((a,b)=>b.stage-a.stage||b.score-a.score)
      const actions=available.filter(key=>key.length===1)
      const directions=available.filter(key=>key.length>1&&!key.startsWith('tap'))
      const choices=[...actions,...active.targets,...directions]
      for(const key of choices){
        for(const branch of live.slice(0,4)){
          const first=branch.route.split(';')[0]
          const next=key.length===1?'wait;'+key:key.startsWith('tap')?key:key+' 12'
          play(first+';'+next)
        }
      }
      for(const key of directions){
        for(const button of actions)play(key+'+'+button+' 24')
        play(key+' 120')
      }
      for(const button of actions)play('wait 24;'+button+';wait 15;'+button)
    }
  }catch(error){
    if(error===exhausted)unexplored=true
    else failure='Autonomous play failed while replaying '+current.slice(0,100)+' from spawn. Check updates, drawing and terminal states on this route.'
  }
  const samples=[...active.cache.values()]
  const win=samples.find(r=>r.status==='won'&&inputs(r.route)?.some(move=>move.bits&255))
  const loss=samples.find(r=>r.status==='lost')
  if(!failure&&samples.length){
    const detail=[samples.length+' input routes ran from spawn.',win&&describe(win),loss&&describe(loss),
      unexplored&&'Search budget reached.'].filter(Boolean).join(' ')
    report.checks.push({origin:'specialist',requirement:'Autonomous exploration',status:'matched',evidence:detail})
    if(before&&compared)report.checks.push({origin:'specialist',requirement:'Edit regression',
      status:compared===preserved?'matched':'unverified',evidence:preserved+' of '+compared+' previously responsive controls or terminal routes retained their effect.'})
    if(compared>preserved)report.status='partial'
  }
  return {failure,winning:win?.route,losing:loss?.route,discovered:branches[0]?.route,unexplored,count:samples.length}
}
