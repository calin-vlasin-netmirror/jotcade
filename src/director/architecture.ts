import {requiredProofs} from './requirements'
import type {GameDesign} from './types'

export function estimateBuild(design:GameDesign,index=0){
  const steps=design.steps.slice(index)
  const tests=steps.flatMap(requiredProofs)
  const systems=design.architecture?.systems.length??0
  const load=steps.length*2+systems+tests.filter(t=>t.effect!=='manual').length
  return {steps:steps.length,checks:tests.filter(t=>t.effect!=='manual').length,manual:tests.filter(t=>t.effect==='manual').length,
    scope:load>=14?'Large':load>=7?'Multi-system':'Compact',
    reservation:(steps.length*.36).toFixed(2),format:design.format==='3d'?'3D · WebGL':'2D · Canvas'}
}

export function planningHints(text:string){
  const s=text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
  const hints:string[]=[]
  if(/\b(?:offline only|offline exclusiv|exclusiv offline|fara (?:internet|conexiune))\b/.test(s)&&
    /\b(?:live multiplayer|online (?:multiplayer|co-op)|multiplayer online|co-op online)\b/.test(s))
    hints.push('Online play needs a connection. Specify what should work offline.')
  if(/\b(?:no (?:time limit|timer)|fara (?:limita de timp|cronometru))\b/.test(s)&&
    /\b(?:countdown|time runs out|expira timpul|contra cronometru|before time is up)\b/.test(s))
    hints.push('Clarify whether time ends the run or only affects an optional challenge.')
  if(/\b(?:mmo(?:rpg)?|battle royale|[3-9]\d* (?:jucatori|players)|\d{2,} (?:jucatori|players))\b/.test(s))
    hints.push('Creative supports solo and two-player programs. Large team battles use a dedicated arena.')
  return hints
}
