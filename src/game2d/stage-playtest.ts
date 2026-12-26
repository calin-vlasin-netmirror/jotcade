import { stageWorld, type StageSpec } from './stages'
import { createWorld, tickWorld } from './rules'
import { pack3DInput } from '../game3d/physics'
import type { Scene3D } from '../game3d/spec'

// Simulate a player who taps jump, steers to the centre of the next ledge,
// then waits a few frames to settle. End the sequence at the scene change.
export function stageMoves(stage:StageSpec,scene3d?:Scene3D):number[] {
  if(scene3d || stage.enemies || stage.moving || stage.boss)return encounterMoves(stage,scene3d)
  const moves=[0,0,0,0,0]
  let x=stage.platforms[0][0]
  for (const [target] of stage.platforms.slice(1)) {
    for (let t=0;t<38;t++) {
      const direction=target-x>3 ? 2 : target-x< -3 ? 1 : 0
      moves.push(direction | (t===0 ? 16 : 0))
      x+=direction===2 ? 6 : direction===1 ? -6 : 0
    }
  }
  return moves
}

// Only generate controller inputs. The public simulation and cloud replay
// consume this tape independently, with no checkpoint or actor overrides.
function encounterMoves(stage:StageSpec,scene3d?:Scene3D){
  const scene=stageWorld({kind:'world',schema:1,title:'Playtest',description:'Route',instructions:'Jump',
    theme:stage.theme,background:'#000000',rules:[],objects:[],variables:['lives=1'],stages:[stage],scene3d},0)
  const w=createWorld(scene),moves:number[]=[]
  const get=(id:string)=>w.groups.get(id)?.actors[0]
  const hero=get('hero')!
  const go=(x:number,z?:number)=>{
    const forward=scene3d?w.variables.forward:1
    const dx=(x-hero.x)*forward
    const dz=(z===undefined?0:z-hero.z!)*forward
    return (dx>3?2:dx< -3?1:0)|(dz>2?8:dz< -2?4:0)
  }
  const move=(mask:number)=>{moves.push(mask);tickWorld(w,mask)}
  for(let i=0;i<5;i++)move(0)
  const n=stage.platforms.length
  for(let i=1;i<=(stage.boss?n-4:n-1);i++){
    const [x]=stage.platforms[i]
    const z=(get('path'+i)??get('lift'+i))?.z
    for(let t=0;t<38 && w.status==='running';t++){
      const input=go(x,z) | (t===0?16:0)
      move(scene3d?pack3DInput(input):input)
    }
  }
  if(stage.boss)while(w.status==='running'){
    const boss=get('boss')
    const unclaimed=w.objects.find(o=>o.id.startsWith('prize'))
    const target=boss?.x??unclaimed?.x??stage.platforms[n-1][0]
    const jump=boss && hero.a && Math.abs(target-hero.x)<144
    move(go(target,get('goal')?.z) | (jump?16:0))
  }
  return moves
}
