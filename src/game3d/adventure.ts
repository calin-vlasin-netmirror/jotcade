import { campaignStages } from '../game2d/stages'
import type { WorldSpec } from '../game2d/rules'
import { defaultScene3D, type Scene3D } from './spec'

export const bunkerScene: Scene3D = {
  ...defaultScene3D, camera:'first', style:'sci-fi', route:'maze', surface:'metal',
  heroColor:'#35DAFF', seed:2317, maze:{size:17,keys:3,enemies:4,ammo:48},
}

export function mazeAdventure(scene:Scene3D=bunkerScene):WorldSpec{
  return {
    kind:'world',schema:1,title:'Iron Bunker Maze',theme:'space',background:'#0B1628',
    description:'Explore a sealed bunker, recover the color-coded keycards and get through the security doors to the exit.',
    instructions:'WASD to move, mouse or arrows to aim, click or F to fire, R to reload. On touch, drag the view to aim. Find keycards to unlock doors and escape.',
    scene3d:{...scene,maze:{...scene.maze!}},audio:'effects',
    variables:[],objects:[],rules:[],
  }
}

export const instructions3d = 'Move with WASD or arrows. Jump with Space. Use C to switch cameras. Gather coins, defeat guardians and cross the gates to reach the heart.'

// Root campaigns carry a hero and the starting lives. Each playable map
// is expanded lazily by stageWorld, including the physics and control rules.
export function moonlitAdventure(): WorldSpec {
  return {
    kind: 'world', schema: 1, title: "Giovanni’s Moonlit Rescue 3D",
    description: 'Guide Giovanni through three worlds. Follow the lanterns, help the guides and recover the lost heart beyond the last guardian.',
    instructions: instructions3d, scene3d: { ...defaultScene3D }, theme: 'garden',
    background: '#112442', audio: 'both', variables: ['lives=8'],
    objects: [{id:'hero', shape:'hero', x:90, y:368, vx:0, vy:0, w:32, h:40, color:defaultScene3D.heroColor, start:true}],
    rules: ['hero => add x (right-left)*6; clamp','hero if tick>=3600 => lose'],
    shop: true, quests: true, npcChat: true,
    stages: campaignStages('garden', 15, true).map((stage, i) => ({
      ...stage, doubleJump: true, dash: true, weapon: i>=5 && i<10 ? 'boomerang' : 'blaster', powerups:'both',
      ...(i>=1 ? {enemies:true} : {}), ...(i>=2 ? {moving:true} : {}),
      ...((i+1)%5===0 ? {boss:true} : {}),
    })),
  }
}
