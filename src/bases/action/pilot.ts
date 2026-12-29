import {createFree,packFree,type FreeSnapshot} from '../../creative/free/game'
import type {Fields} from '../../creative/free/language'
import type {CreativeProject} from '../../creative/types'
import {buildAction,cleanAction} from './index'
import type {ActionSpec} from './types'

// A test player for the action base. It reads the state, thinks a few times a
// second and uses the same keys as a person, so a win proves a fair game.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type State=any
export type PilotResult={status:'running'|'won'|'lost';tick:number;score:number;wave:number;hp:number;hits:number;cards:number
  update:number;draw:number;commands:number;tape:number[]}
const L=1,R=2,U=4,D=8,A=16,B=32
export function readState({rows}:FreeSnapshot):State{
  const refs:Fields[]=rows.map(row=>Array.isArray(row)?[]:{}) as Fields[]
  rows.forEach((row,j)=>{for(const [key,value] of Object.entries(row))refs[j][key]=Array.isArray(value)?refs[value[0]]:value})
  return refs[0]
}
/** `skill` 0 stands still, 1 is a careful beginner, 2 a good player. */
export function flyAction(project:CreativeProject,{skill=2,limit=9000,look=0,start=12}={}):PilotResult{
  const sim=createFree(project)
  const side=project.scripts[0].source.includes('"camera":"side2d"'),rain=project.scripts[0].source.includes('"camera":"scroll')
  const out={update:0,draw:0,commands:0},tape:number[]=[]
  let keys=0,hits=0,cards=0,phase=0,hp=99,s:State={},wait=0
  const pace=skill>1?4:9
  for(let t=1;t<=limit&&sim.state.status==='running';t++){
    let bits=keys&(L|R|U|D)
    if(t===start)bits=A
    else if(t>start&&(t%pace===0||phase===2)){
      s=readState(sim.snapshot())
      if(s.p.hp<hp)hits++
      hp=s.p.hp
      if(s.phase===2&&phase!==2)cards++
      phase=s.phase
      if(phase===2)bits=wait++%14===12?A:0
      else if(skill){
        const p=s.p
        let ax=0,ay=0
        const away=(x:number,y:number,reach:number,force:number)=>{
          const dx=p.x-x,dy=p.y-y,d=Math.max(1,Math.hypot(dx,dy))
          if(d<reach){const k=force*(1-d/reach);ax+=dx/d*k;ay+=dy/d*k}
        }
        for(const f of s.foes)if(!f.mate&&!(f.veil&&skill<2))away(f.x+f.vx*6,f.y+f.vy*6,f.boss?230:f.wind?210:skill>1?150:105,f.boss?2.6:2)
        for(const o of s.darts)away(o.x+o.vx*5,o.y+o.vy*5,skill>1?92:55,2.4)
        for(const z of s.zones)if(z.k==='mark'||z.k==='pool')away(z.x,z.y,z.r+70,3)
        if(s.home){ax*=.6;ay*=.6}
        if(project.scripts[0].source.includes('"field":"shrinking"')&&!side&&!rain){
          const dx=s.fw/2-p.x,dy=s.fh/2-p.y,d=Math.hypot(dx,dy),out=d-(s.ring-90)
          if(out>0){ax+=dx/d*Math.min(4,out/25);ay+=dy/d*Math.min(4,out/25)}
        }
        const tx=s.home&&!rain?s.home.x:s.fw/2,ty=s.home&&!rain?s.home.y+80:rain?410:s.fh/2
        ax+=(tx-p.x)/s.fw*(s.home?2.4:1.1);ay+=(ty-p.y)/s.fh*(s.home?2.4:1.1)
        for(const [edge,axis] of [[p.x,'x'],[s.fw-p.x,'X'],[p.y-(rain?170:0),'y'],[s.fh-p.y,'Y']] as const)if(edge<110){
          const k=2.4*(1-edge/110)
          if(axis==='x')ax+=k;if(axis==='X')ax-=k;if(axis==='y')ay+=k;if(axis==='Y')ay-=k
        }
        const prize=s.drops.map((o:State)=>({o,d:Math.hypot(o.x-p.x,o.y-p.y)})).sort((a:State,b:State)=>a.d*(a.o.k?0.4:1)-b.d*(b.o.k?0.4:1))[0]
        if(prize&&prize.d<520){ax+=(prize.o.x-p.x)/prize.d*(prize.o.k?1.3:.55);ay+=(prize.o.y-p.y)/prize.d*(prize.o.k?1.3:.55)}
        // Short weapons need the enemy near.
        const short=['swing','spread','pulse','blades','mines'].includes(s.arms[0].k)
        const prey=short&&s.foes.filter((f:State)=>!f.veil).map((f:State)=>({f,d:Math.hypot(f.x-p.x,f.y-p.y)})).sort((a:State,b:State)=>a.d-b.d)[0]
        if(prey&&prey.d>(s.arms[0].k==='spread'?190:112)){ax+=(prey.f.x-p.x)/prey.d*1.1;ay+=(prey.f.y-p.y)/prey.d*1.1}
        if(rain){const f=s.foes.filter((f:State)=>f.y<p.y-30).sort((a:State,b:State)=>b.y-a.y)[0];if(f)ax+=Math.max(-1,Math.min(1,(f.x-p.x)/90))*.9}
        bits=0
        if(ax>.28)bits|=R;if(ax<-.28)bits|=L
        if(side){
          const ground=s.foes.some((f:State)=>Math.abs(f.x-p.x)<95&&f.y>p.y-40)||s.darts.some((o:State)=>Math.abs(o.x-p.x)<90&&Math.abs(o.y-p.y)<50)
          if(ground&&!(keys&U))bits|=U
        }else{if(ay>.28)bits|=D;if(ay<-.28)bits|=U}
        const near=s.foes.filter((f:State)=>Math.hypot(f.x-p.x,f.y-p.y)<120).length+s.darts.filter((o:State)=>Math.hypot(o.x-p.x,o.y-p.y)<70).length
        if(near>=(skill>1?1:3)&&p.cool<=0)bits|=A
        if(t%(pace*3)===0)bits|=B
      }else bits=0
      keys=bits
    }
    const pack=packFree(bits,480,270)
    tape.push(pack)
    out.update=Math.max(out.update,sim.step(pack))
    if(look&&t%look===0){
      const frame=sim.frame()
      out.draw=Math.max(out.draw,sim.drawCost());out.commands=Math.max(out.commands,frame.commands.length)
    }
  }
  s=readState(sim.snapshot())
  return {...sim.state,...out,wave:s.wave,hp:s.p.hp,hits,cards,tape}
}

export type Balanced={spec:ActionSpec;project:CreativeProject;tries:number;fair:boolean;win?:PilotResult;idle?:PilotResult}
/**
 * Plays the game before a person does. When no test player can finish it, the
 * enemies get weaker in small steps. When standing still is enough, there are
 * more of them. Throws only when the game itself stops with an error.
 */
export function balanceAction(input:ActionSpec,most=5,budget=45_000,make=buildAction):Balanced{
  let spec=cleanAction(input),project=make(spec),win:PilotResult|undefined,idle:PilotResult|undefined,left=budget
  for(let tries=1;;tries++){
    const runs=[2,1].map(skill=>()=>flyAction(project,{skill,look:skill>1?15:0,limit:7500}))
    win=idle=undefined
    for(const run of runs){const result=run();left-=result.tick;if(result.status==='won'){win=result;break}}
    if(win){idle=flyAction(project,{skill:0,limit:Math.min(5400,win.tick+600),look:30});left-=idle.tick}
    const lazy=idle?.status==='won'
    if(win&&!lazy||tries>=most||left<=0)return {spec,project,tries,fair:!!win&&!lazy,win,idle}
    const t=spec.tune,scale=(value:number,by:number)=>Math.max(25,Math.min(400,Math.round(value*by)))
    spec={...spec,tune:win?{...t,foeCount:scale(t.foeCount,1.2),foeSpeed:scale(t.foeSpeed,1.08)}:
      {...t,damage:scale(t.damage,1.15),foeHealth:scale(t.foeHealth,.82),foeCount:scale(t.foeCount,.84),bossHealth:scale(t.bossHealth,.75),foeSpeed:scale(t.foeSpeed,.94)}}
    project=make(spec)
  }
}
