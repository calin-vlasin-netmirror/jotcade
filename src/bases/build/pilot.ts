import {createFree,packFree} from '../../creative/free/game'
import type {CreativeProject} from '../../creative/types'
import {readState} from '../action/pilot'
import {armed,buildBuild,cleanBuild,trades,type BuildSpec,type Role} from './index'
import {cols,lines} from './maps'
import {cardStep,eye,plane} from './views'

// A test player for the building base. It taps like a person: a building in the
// list, then a field, with a moment to think between two moves.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type State=any
export type BuildResult={status:'running'|'won'|'lost';tick:number;score:number;wave:number;life:number;built:number;folk:number;have:number[]
  update:number;draw:number;commands:number;tape:number[]}
const click=128
/** Where a field is on the screen. */
export function onScreen(view:'2d'|'3d',c:number):[number,number]{
  const x=c%cols+.5,y=Math.floor(c/cols)+.5
  if(view==='2d')return [plane.x+x*plane.size,plane.y+y*plane.size]
  const dx=x-7.5-eye[0],dy=-eye[1],dz=y-4.5-eye[2],depth=-dy*.89101-dz*.45399,up=dy*.45399-dz*.89101
  return [480+dx/depth/.32492*270,270-up/depth/.32492*270]
}
/** `skill` 0 does nothing, 1 builds anywhere, 2 plays with a plan. */
export function flyBuild(project:CreativeProject,{skill=2,limit=30_000,look=0,pace=24,seed:own=0}={}):BuildResult{
  const sim=createFree(project),view=project.format as '2d'|'3d'
  const out={update:0,draw:0,commands:0},tape:number[]=[]
  let at=[400,270],line:number[]=[],wait=6,seed=77+own*7919
  const random=()=>(seed=seed*16807%2147483647)/2147483647
  const tap=(x:number,y:number)=>{at=[Math.round(x),Math.round(y)];line.push(packFree(click,at[0],at[1]),packFree(0,at[0],at[1]),packFree(0,at[0],at[1]))}
  const field=(c:number)=>tap(...onScreen(view,c))
  const near=(c:number,far=1)=>{const x=c%cols,y=Math.floor(c/cols),list:number[]=[]
    for(let r=y-far;r<=y+far;r++)for(let q=x-far;q<=x+far;q++)if(q>=0&&r>=0&&q<cols&&r<lines&&(q!==x||r!==y))list.push(r*cols+q)
    return list}
  function decide(s:State){
    const kinds=s.kinds as State[],built=s.built as State[],money=s.have[0] as number,fight=s.waves>0
    const count=(k:number)=>built.filter(b=>b.k===k).length
    if(s.tw.fill>=1)tap(854,500)
    const price=(k:number)=>Math.max(5,Math.round(kinds[k].cost*(s.sale>0?.6:1)/5)*5)
    const way=s.grid.flatMap((g:number,c:number)=>g===1?[c]:[]) as number[]
    const open=!s.roads.length,line:number[]=[]
    if(open&&fight){
      // On an open field enemies take the shortest way, so towers stand along it.
      for(const g of s.gates as number[]){let x=g%cols,y=Math.floor(g/cols);const X=s.core%cols,Y=Math.floor(s.core/cols)
        for(let n=0;n<30&&(x!==X||y!==Y);n++){line.push(y*cols+x);const here=s.flow.steps[y*cols+x];const next=[[x+1,y],[x,y+1],[x-1,y],[x,y-1]].find(([u,v])=>u>=0&&v>=0&&u<cols&&v<lines&&s.flow.steps[v*cols+u]===here-1);if(!next)break;[x,y]=next}}
    }
    const lane=open?line:way,free=(k:number,c:number)=>{
      if(s.at[c]>=0)return false
      const g=s.grid[c],trap=kinds[k].role==='trap'
      if(g===2||g===4||s.gates.includes(c))return false
      return open?true:trap?g===1:g!==1
    }
    const cells=[...Array(cols*lines).keys()]
    const spot=(k:number)=>{
      const q=kinds[k],flat=(c:number)=>[c%cols,Math.floor(c/cols)]
      const rate=(c:number)=>{
        const [x,y]=flat(c)
        if(skill<2)return random()
        if(q.role==='booster')return near(c).filter(n=>s.at[n]>=0&&kinds[built[s.at[n]].k].role!=='booster').length+random()*.2
        if(armed(q.role as Role)){
          const cover=lane.filter(n=>{const [u,v]=flat(n);return Math.hypot(u-x,v-y)<=q.range}).length
          return cover*(open&&lane.includes(c)?.2:1)-(s.grid[c]===3?1.5:0)+near(c).filter(n=>s.at[n]>=0&&kinds[built[s.at[n]].k].role==='booster').length*2+random()*.4
        }
        const beside=near(c).filter(n=>s.at[n]>=0&&(built[s.at[n]].k===q.near||kinds[built[s.at[n]].k].near===k)).length
        return (q.role==='maker'&&s.grid[c]===3?9:s.grid[c]===3?-3:0)+Math.min(2,beside)*3-lane.filter(n=>{const [u,v]=flat(n);return Math.hypot(u-x,v-y)<2.2}).length*.5+random()*.4
      }
      return cells.filter(c=>free(k,c)).map(c=>[rate(c),c]).sort((a,b)=>b[0]-a[0])[0]?.[1]
    }
    const build=(k:number)=>{
      if(money<price(k)||built.length>=s.room)return false
      const c=spot(k);if(c===undefined)return false
      if(s.sel>=0)tap(376,492)
      tap(850,46+k*s.step+s.step/2-2);field(c);return true
    }
    const rise=(j:number)=>{const b=built[j],cost=Math.round(kinds[b.k].cost*(b.l===1?.9:1.5)/5)*5;if(b.l>2||money<cost)return false
      if(s.sel!==j)field(b.c);tap(510,514);return true}
    if(skill<2){const k=Math.floor(random()*kinds.length);build(k);return}
    // What is wanted: guns against the next wave, then goods, then stronger buildings.
    const guns=kinds.flatMap((q,k)=>armed(q.role)&&q.role!=='trap'?[k]:[]),shooters=built.filter(b=>armed(kinds[b.k].role))
    const power=shooters.reduce((n,b)=>n+b.l*1.2,0),need=fight?1.5+(s.wave+(s.break<200?1:0))*1.35:0
    const rare=[...guns].sort((a,b)=>count(a)-count(b)||kinds[a].cost-kinds[b].cost)
    if(fight&&power<need){
      if(shooters.length&&shooters.length%3===0){const j=built.findIndex(b=>armed(kinds[b.k].role)&&b.l<Math.min(3,1+Math.floor(s.wave/3)));if(j>=0){rise(j);return}}
      if(!shooters.length)build(guns.find(k=>kinds[k].role==='gun')??rare[0]);else build(rare[0])
      return
    }
    const makers=kinds.flatMap((q,k)=>trades(q.role)?[k]:[])
    if(makers.length&&!(fight&&money>260&&power<34)){
      const last=s.goods.length-1,flow=(g:number)=>built.reduce((n,b)=>{const q=kinds[b.k];return n+(q.role!=='home'&&q.makes===g?(b.l===1?1:b.l===2?1.8:3)*(s.grid[b.c]===3?2:1)/q.rest:0)-(q.needs===g?1/q.rest:0)},0)
      const cash=makers.find(k=>kinds[k].makes===0&&kinds[k].role!=='home')
      // Whatever is short comes first, then money, then the goal.
      const short=s.goods.findIndex((_:State,g:number)=>g>0&&g<last+(s.target&&kinds.some(q=>q.needs===last)?1:0)&&flow(g)<=0&&kinds.some(q=>q.needs===g))
      const maker=short>0?makers.find(k=>kinds[k].makes===short&&kinds[k].role!=='home'):undefined
      if(cash!==undefined&&count(cash)<Math.min(7,1+Math.floor(built.length/3))&&(money<price(cash)||build(cash)))return
      if(maker!==undefined&&(kinds[maker].needs<0||flow(kinds[maker].needs)>0)&&(money<price(maker)||build(maker)))return
      const goal=makers.find(k=>kinds[k].role==='home')??makers.find(k=>kinds[k].makes===last)!
      if(count(goal)<Math.max(9,Math.ceil((kinds[goal].role==='home'?s.target:0)/12)+2)){if(build(goal))return;if(count(goal)<4)return}
      const j=built.findIndex(b=>trades(kinds[b.k].role)&&b.l<3);if(j>=0&&rise(j))return
      if(fight&&power>need*1.5)return
    }
    const boost=kinds.findIndex(q=>q.role==='booster')
    if(boost>=0&&count(boost)<Math.floor(shooters.length/4)&&build(boost))return
    const low=built.map((b,j)=>[b.l,j]).filter(([,j])=>armed(kinds[built[j].k].role)).sort((a,b)=>a[0]-b[0])[0]
    if(low&&low[0]<3&&shooters.length>4&&rise(low[1]))return
    if(fight)build(rare[0])
  }
  for(let t=1;t<=limit&&sim.state.status==='running';t++){
    if(!line.length&&--wait<=0){
      wait=pace
      const s=readState(sim.snapshot())
      if(s.phase===0)tap(480,377)
      else if(s.phase===1&&skill)decide(s)
    }
    const pack=line.shift()??packFree(0,at[0],at[1])
    tape.push(pack)
    out.update=Math.max(out.update,sim.step(pack))
    if(look&&t%look===0){const frame=sim.frame();out.draw=Math.max(out.draw,sim.drawCost());out.commands=Math.max(out.commands,frame.commands.length)}
  }
  const s=readState(sim.snapshot())
  return {...sim.state,...out,wave:s.wave,life:s.life,built:s.built.length,folk:s.folk,have:s.have.map(Math.floor),tape}
}
export {cardStep}
export type FairBuild={spec:BuildSpec;project:CreativeProject;tries:number;fair:boolean;win?:BuildResult}
/** Plays the whole game. Makes it easier in small steps until it can be won. */
export function balanceBuild(input:BuildSpec,most=5,budget=110_000,make=buildBuild):FairBuild{
  let spec=cleanBuild(input),project=make(spec),left=budget
  for(let tries=1;;tries++){
    const run=flyBuild(project,{look:60,limit:Math.min(left,40_000)})
    left-=run.tick
    if(run.status==='won'||tries>=most||left<=6000)return {spec,project,tries,fair:run.status==='won',win:run.status==='won'?run:undefined}
    const {tune}=spec,beaten=run.life<=0
    spec={...spec,tune:beaten?{...tune,foeHealth:Math.max(25,Math.round(tune.foeHealth*.8)),income:Math.min(400,Math.round(tune.income*1.1))}:
      {...tune,target:Math.max(20,Math.round(tune.target*.78)),income:Math.min(400,Math.round(tune.income*1.08))}}
    project=make(spec)
  }
}
