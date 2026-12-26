/** Serialized scene choices only. Never accept shader code, remote models or scripts. */
export const sceneChoices = {
  style: ['low-poly', 'cartoon', 'fantasy', 'sci-fi'],
  camera: ['third', 'first'],
  route: ['straight', 'winding', 'zigzag'],
  sky: ['moonlight', 'sunset', 'day'],
  hero: ['scout', 'knight', 'robot'],
  landmark: ['castle', 'temple', 'tower'],
  surface: ['grass', 'stone', 'crystal', 'metal'],
} as const

// Omission is the original sentry mode. Keep its serialized form stable so
// published games and old save identities continue to work.
export type MazeOptions = {size:number;keys:number;enemies:number;ammo:number;behavior?:'patrol'}
import {validStudioScene,type StudioScene} from '../studio3d/scene'
export type Scene3D = { [K in Exclude<keyof typeof sceneChoices,'route'>]: (typeof sceneChoices)[K][number] } & {
  route: (typeof sceneChoices.route)[number] | 'maze'
  studio?: StudioScene
  maze?: MazeOptions
  seed: number
  heroColor: string
}

export const defaultScene3D: Scene3D = {
  style: 'fantasy', camera: 'third', route: 'winding', seed: 2317, sky: 'moonlight',
  heroColor: '#FF9B3F', hero: 'knight', landmark: 'castle', surface: 'grass',
}

export function validScene3D(value: unknown): value is Scene3D {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const scene = value as Record<string, unknown>
  const fps=scene.route==='maze'
  if(fps){
    if(scene.camera!=='first' || !scene.maze || typeof scene.maze!=='object' || Array.isArray(scene.maze))return false
    const {size,keys,enemies,ammo,behavior}=scene.maze as MazeOptions
    const patrol=Object.hasOwn(scene.maze,'behavior')
    if(patrol && (behavior!=='patrol'||!enemies))return false
    if(Object.keys(scene.maze).length!==4+Number(patrol) || ![size,keys,enemies,ammo].every(Number.isInteger) ||
       size<11 || size>25 || size%2!==1 || keys<1 || keys>3 || enemies<0 || enemies>8 || ammo<12 || ammo>96)return false
  }
  return Object.keys(value).length === Object.keys(defaultScene3D).length + Number(fps) + Number('studio' in scene)
    && (!('studio' in scene)||validStudioScene(scene.studio))
    && Number.isInteger(scene.seed) && Number(scene.seed) >= 1 && Number(scene.seed) <= 99999
    && typeof scene.heroColor === 'string' && /^#[A-Fa-f0-9]{6}$/.test(scene.heroColor)
    && Object.entries(sceneChoices).every(([key, options]) => Object.hasOwn(scene, key)
      && ((fps && key==='route') || (options as readonly unknown[]).includes(scene[key])))
}
