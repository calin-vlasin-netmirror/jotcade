import type {WorldSpec} from '../game2d/rules'
import type {CreativeProject} from './types'
import {keyboardLabel} from './free/keyboard'

// Keep catalog metadata independent of the Creative runtime and validators.
export function creativeWorld(creative:CreativeProject):WorldSpec{
  return {kind:'world',schema:1,theme:'space',background:creative.scenes[0]?.sky??'#101423',
    title:creative.title,description:creative.objective,creative,
    instructions:creative.format?'Use '+keyboardLabel(creative.keyboard)+', Space (A), E (B), Q (C), or tap the game. Press P to pause.':
      'WASD to move, mouse to aim, click to fire, R to reload, E to interact and Space to jump. On touch, drag to look around.',
    variables:[],objects:[],rules:[]}
}
