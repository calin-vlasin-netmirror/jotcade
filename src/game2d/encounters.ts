import type { World } from './rules'
import { bossInfo } from './stages'
import { bindAbilities } from './abilities'
import { depthTouch } from '../game3d/physics'

type Actor=World['objects'][number]
type Patrol={actor:Actor;home:number;range:number}

// Positions have already advanced by vx,vy. Reflect at the patrol bounds
// before testing contact, including when a frame steps past the endpoint.
function patrol({actor,home,range}:Patrol){
  if(Math.abs(actor.x-home)<range)return
  actor.x=home+Math.sign(actor.x-home)*range
  actor.vx=-actor.vx
}

function touches(hero:Actor,other:Actor){
  return Math.abs(hero.x-other.x)*2<hero.w+other.w && Math.abs(hero.y-other.y)*2<hero.h+other.h &&
    depthTouch(hero,other)
}

// A little forgiveness on the outer edge of the crown. Walking into a
// creature or jumping through its underside never counts as a stomp.
function above(hero:Actor,other:Actor){
  return hero.vy>0 && hero.y+hero.h/2-hero.vy<=other.y-other.h/2+10
}

export function bindEncounter(w:World,remove:(s:Actor)=>void){
  const v=w.variables,region=v.region
  const actor=(id:string)=>w.groups.get(id)?.actors[0]
  const player=actor('hero')
  if(w.width<=800 || !player || ![1,2,3].includes(region) || 'battle' in v || 'flash' in v)return
  const lifts:Patrol[]=[],enemies:Patrol[]=[]
  for(const body of w.objects){
    if(/^lift\d+$/.test(body.id)){
      if(lifts.length>=4 || body.shape!=='bar' || !body.vx)return
      lifts.push({actor:body,home:body.x,range:region===1?16:region===2?20:24})
    }
    if(/^foe\d+$/.test(body.id)){
      const floor=actor('path'+body.id.slice(3))
      if(!floor || enemies.length>=4 || body.shape!=='drone' || !body.vx)return
      enemies.push({actor:body,home:body.x,range:Math.max(1,Math.min(25,Math.floor((floor.w-body.w)/2)))})
    }
  }
  const boss=actor('boss'),wave=actor('wave'),exit=actor('goal')
  const facing=exit && exit.x<player.x?-1:1
  const abilities=bindAbilities(w,remove,facing)
  if(!boss && !enemies.length && !lifts.length && !abilities)return
  if(boss && (!wave || !exit || boss.shape!=='drone' || !boss.vx ||
    !Number.isInteger(v.arena) || v.arena<0 || v.arena>w.width))return
  const guard=boss?{actor:boss,home:boss.x,range:60+region*8}:undefined
  const entrance=v.arena
  const maxHp=bossInfo(region).hp
  const period=115-region*15
  v.battle=0
  v.flash=0
  if(boss){
    v.bossHp=maxHp
    v.shield=0
    v.warning=0
  }
  function clearWave(projectile:Actor){
    projectile.x=-200
    projectile.vx=0
    v.warning=0
  }
  function update(world:World,hero:Actor){
    if(hero!==player)return
    // A rider follows the exact displacement, including the turning frame.
    // The earlier steering rule has already applied this step's input.
    const direction=Number(!!(world.mask&2))-Number(!!(world.mask&1))
    const previousX=hero.x-6*direction
    for(const lift of lifts){
      const p=lift.actor,old=p.x-p.vx
      patrol(lift)
      if(p.alive && hero.vy===1 && hero.y-1+hero.h/2===p.y-p.h/2 &&
        Math.abs(previousX-old)*2<hero.w+p.w && depthTouch(hero,p,0,true))hero.x+=p.x-old
    }
    if(v.shield>0)v.shield--
    abilities?.update(world,hero,direction)
    for(const patrolData of enemies){
      const enemy=patrolData.actor
      if(!enemy.alive)continue
      patrol(patrolData)
      const shot=abilities?.strike(enemy)
      if(!shot && !touches(hero,enemy))continue
      if(shot || above(hero,enemy)){
        remove(enemy)
        if(world.mission)v.patrols++
        world.score=Math.min(1_000_000,world.score+25)
      }else if(!abilities?.absorb()){
        // The ordinary fall rule handles one life and the last active flag.
        hero.y=world.height+30
        return
      }
    }
    if(!boss?.alive || !wave || !guard)return
    if(v.flash>0)v.flash--
    patrol(guard)
    if((hero.x-entrance)*facing< -50 || hero.y>world.height){
      v.battle=0
      boss.a=0
      clearWave(wave)
      return
    }
    v.battle=1
    boss.a++
    const until=period-boss.a
    v.warning=until<=15?until:0
    if(until<=0){
      boss.a=0
      wave.x=boss.x
      wave.vx=(hero.x<boss.x?-1:1)*(4+region)
    }
    if(wave.vx && ((wave.x-entrance)*facing< -40 || (wave.x-entrance)*facing>550))clearWave(wave)

    const stomp=touches(hero,boss) && above(hero,boss)
    if(!v.flash && (stomp || abilities?.strike(boss))){
      v.bossHp--
      v.flash=11
      if(stomp){
        hero.y=boss.y-(boss.h+hero.h)/2
        hero.vy=-11
        hero.b=0
      }
      world.score=Math.min(1_000_000,world.score+50)
      clearWave(wave)
      if(v.bossHp===0){
        remove(boss)
        remove(wave)
        v.battle=0
      }else if(region===2)boss.vx=-boss.vx
      else if(region===3 && v.bossHp===2)boss.vx=Math.sign(boss.vx)*5
      return
    }
    if(!v.shield && !v.flash && (touches(hero,boss) || (wave.vx && touches(hero,wave)))){
      if(abilities?.absorb()){clearWave(wave);return}
      v.lives--
      v.shield=45
      hero.x=entrance
      hero.y=boss.y+10
      hero.vy=1
      hero.b=0
      if(v.burst)v.burst=0
      boss.a=0
      clearWave(wave)
    }
  }
  return {update,cost:4*lifts.length+5*enemies.length+(boss?20:0)+(abilities?.cost??0)}
}
