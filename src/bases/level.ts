import {applyDials,readDials,type Dial} from '../creative/free/tuning'
import type {CreativeProject} from '../creative/types'

// Finds settings that make a game as hard as its maker wants it. Test players
// with human hands play it many times. Then the numbers that make it harder or
// easier move together, a little further every round, until enough of them win.
export const crowds=['beginner','average','good'] as const
export type Crowd=typeof crowds[number]
export type Tester={who:Crowd;seed:number}
export type Outcome={won:boolean;ticks:number}
/** How many of the test players should win. */
export const aims={easy:.92,normal:.75,hard:.5} as const
export type Aim=keyof typeof aims
/** 1: a higher number makes the game harder. -1: easier. `pull` is how far it moves compared with the others. */
type Lever=[key:string,way:1|-1,pull?:number]
export type Way={id:string;label:string;levers:Lever[]}
const ways:Record<string,Way[]>={
  action:[{id:'foes',label:'Change the enemies',levers:[['foeCount',1],['foeSpeed',1,.4],['foeHealth',1],['bossHealth',1]]},
    {id:'hero',label:'Change the player',levers:[['damage',-1],['fireRate',-1,.5],['health',-1]]}],
  aim:[{id:'throws',label:'Change the throws',levers:[['shots',-1],['hearts',-1]]},
    {id:'targets',label:'Change the targets',levers:[['size',-1,.5],['moves',1],['sight',-1],['time',-1,.5]]}],
  build:[{id:'foes',label:'Change the enemies',levers:[['foeHealth',1],['foeCount',1,.6],['foeSpeed',1,.3]]},
    {id:'town',label:'Change the economy',levers:[['income',-1,.7],['target',1],['damage',-1,.7],['core',-1]]}],
  platform:[{id:'dangers',label:'Change the dangers',levers:[['foes',1,.7],['dangers',1],['rise',1]]},
    {id:'hero',label:'Change the player',levers:[['hearts',-1],['time',-1,.7],['power',-1]]}],
  puzzle:[{id:'limits',label:'Change the limits',levers:[['time',-1],['moves',-1],['tries',-1]]},
    {id:'puzzles',label:'Change the puzzles',levers:[['level',1],['rounds',1,.5]]}],
  race:[{id:'rivals',label:'Change the rivals',levers:[['rivals',1,.35],['time',-1,.6],['count',1,.6]]},
    {id:'track',label:'Change the track',levers:[['dangers',1],['hearts',-1],['power',-1]]}],
  story:[{id:'foes',label:'Change the enemies',levers:[['foes',1]]},
    {id:'hero',label:'Change the player',levers:[['power',-1,.7],['hearts',-1],['lives',-1]]}],
}
/** The value of a lever after a step. `push` above 0 makes the game harder. */
function pushed(dial:Dial,[,way,pull=1]:Lever,push:number){
  const by=way*pull*push
  // Small whole numbers, such as hearts, move by ones. They can also start at 0.
  const next=dial.unit?dial.value*Math.exp(by):dial.value+Math.sign(by)*Math.round(Math.abs(by)*Math.max(2,dial.value))
  return Math.max(dial.min,Math.min(dial.max,Math.round(next/dial.step)*dial.step))
}
export type Share=Record<Crowd,{games:number;won:number}>&{seconds:number}
export type Change={key:string;label:string;unit?:string;from:number;to:number}
export type Proposal={way:Way['id'];label:string;changes:Change[];share:Share;project:CreativeProject;
  /** Whether as many win as wanted. Otherwise it is only the closest that these numbers can do. */
  close:boolean}
export type Balancing={now:Share;fits:boolean;idle:boolean;proposals:Proposal[];games:number}
export const winners=(share:Share)=>{
  const [games,won]=crowds.reduce(([a,b],who)=>[a+share[who].games,b+share[who].won],[0,0])
  return games?won/games:0
}
/** Half of the players are average. The others are beginners and good players. */
export const crew=(rounds:number):Tester[]=>Array.from({length:rounds},(_,k)=>(['average','beginner','average','good'] as Crowd[]).map((who,n)=>({who,seed:k*4+n+1}))).flat()
/** Whoever plays. `idle` starts the game and then does nothing. */
export type Play={games:(project:CreativeProject,testers:Tester[])=>Promise<Outcome[]>;idle:(project:CreativeProject)=>Promise<boolean>}
export async function measure(project:CreativeProject,play:Play,rounds=3):Promise<Share>{
  const testers=crew(rounds),runs=await play.games(project,testers),none=()=>({games:0,won:0}),share:Share={beginner:none(),average:none(),good:none(),seconds:0}
  runs.forEach((run,k)=>{const one=share[testers[k].who];one.games++;if(run.won)one.won++})
  const times=runs.map(run=>run.ticks).sort((a,b)=>a-b)
  return {...share,seconds:Math.round(times[times.length>>1]/30)}
}
export const baseOf=(project:CreativeProject)=>/^\/\/ @jotcade-base \{(?:"seal":"\w+",)?"base":"(\w+)"/.exec(project.scripts[0]?.source??'')?.[1]
export const canBalance=(project:CreativeProject)=>{const base=baseOf(project);return !!base&&base in ways&&readDials(project).some(dial=>!('inferred' in dial))}
export const tolerance=.13
/** Further than this, a setting would turn it into another game. */
const most=1.1

export async function balance(project:CreativeProject,aim:Aim,play:Play,{tell,rounds=3,steps=5}:{tell?:(found:Balancing)=>void;rounds?:number;steps?:number}={}):Promise<Balancing>{
  const dials=readDials(project),goal=aims[aim]
  let games=0
  const judge=async(next:CreativeProject)=>{games+=rounds*4;return measure(next,play,rounds)}
  const now=await judge(project),lazy=await play.idle(project),found:Balancing={now,idle:lazy,fits:!lazy&&Math.abs(winners(now)-goal)<=tolerance,proposals:[],games}
  tell?.({...found})
  if(found.fits)return found
  const harder=lazy||winners(now)>goal
  for(const way of ways[baseOf(project)!]){
    const levers=way.levers.flatMap(lever=>{const dial=dials.find(one=>one.key===lever[0]);return dial?[{lever,dial}]:[]})
    const build=(push:number)=>{
      const changes=levers.flatMap(({lever,dial}):Change[]=>{const to=pushed(dial,lever,push);return to===dial.value?[]:[{key:dial.key,label:dial.label,unit:dial.unit,from:dial.value,to}]})
      return changes.length?{changes,project:applyDials(project,new Map(changes.map(({key,to})=>[key,to])))}:undefined
    }
    let low=0,high=most,best:Proposal|undefined,last=''
    for(let step=0,at=.35;step<steps;step++){
      const made=build(harder?at:-at),name=JSON.stringify(made?.changes)
      if(made&&name!==last){
        last=name
        const share=await judge(made.project),off=Math.abs(winners(share)-goal),proposal:Proposal={way:way.id,label:way.label,...made,share,close:off<=tolerance}
        if(!best||off<Math.abs(winners(best.share)-goal)-1e-9)best=proposal
        if(proposal.close)break
        if(harder===winners(share)>goal)low=at;else high=at
      }else low=at
      if(low>=most)break
      at=high===most&&low>0?Math.min(most,low*1.9):(low+high)/2
    }
    // Only what brings the game closer to the wish is worth showing.
    if(best&&(best.close||Math.abs(winners(best.share)-goal)<Math.abs(winners(now)-goal)-.08))found.proposals.push(best)
    found.games=games
    tell?.({...found,proposals:[...found.proposals]})
  }
  found.proposals.sort((a,b)=>Number(b.close)-Number(a.close)||Math.abs(winners(a.share)-goal)-Math.abs(winners(b.share)-goal))
  return {...found,games}
}
