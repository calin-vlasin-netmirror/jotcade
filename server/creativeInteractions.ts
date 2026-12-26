import {interactionSchema,parseInteraction,type Interaction} from '../src/creative/interactions'
export {interactionSchema,parseInteraction,runInteractions,type Interaction} from '../src/creative/interactions'
const properties=interactionSchema.properties
// Keep stored checks readable and support earlier files. New provider output
// uses individually constrained commands so an extra separator or a physical
// key label cannot invalidate an otherwise playable project.
const button='(up|down|left|right|a|b|c)'
const actionPattern='^((wait|'+button+'(\\+'+button+')*)( [1-9][0-9]{0,2})?|tap [0-9]{1,3} [0-9]{1,3})$'
const fieldPattern='^(score|won|lost|running|stage|s\\.[a-zA-Z_][a-zA-Z0-9_]*(\\.[a-zA-Z_][a-zA-Z0-9_]*|\\[[0-9]{1,4}\\])*)$'
export const providerInteractionSchema={...interactionSchema,properties:{...properties,
  actions:{type:'array',minItems:1,maxItems:16,items:{type:'string',pattern:actionPattern}},
  field:{type:'string',pattern:fieldPattern},
}}
export function providerInteraction(test:Interaction){
  return {...test,actions:test.actions.split(';').map(a=>a.trim().toLowerCase())}
}
export function readProviderInteraction(raw:unknown){
  if(raw&&typeof raw==='object'&&'actions' in raw&&Array.isArray(raw.actions)){
    if(raw.actions.length>16||!raw.actions.every(a=>typeof a==='string'&&a.length<=200&&!a.includes(';')))return
    return parseInteraction({...raw,actions:raw.actions.join(';')})
  }
  return parseInteraction(raw)
}

export const interactionGuide=[
  'Use only deterministic interaction checks with known targets. Each starts at spawn, 30 ticks/second. Check after the final input or at game over, whichever is first.',
  'actions is an array of up to 16 command strings totaling at most 600 ticks. Hold left/right/up/down/a/b/c or combinations with + for N ticks. wait N releases keys. tap X Y presses and releases at 0..959,0..539 in two ticks. Example ["right 20","a","wait 3","b+up 5"].',
  'One command "a 2" HOLDS A for two ticks and only produces ONE i.pressA. Two taps require a release, e.g. ["a","wait","a"]. Separate repeated directions too: ["up","wait","up"] means two Up presses. A single "up 2" is a continuous hold. Use pressUp, pressDown, pressLeft and pressRight for discrete movement. Initialize tested fields explicitly, including zero values.',
  'field (80 chars) is score, stage (engine level 1..256, NEVER zero or a custom counter), won, lost, running or an actual persistent numeric or boolean field such as s.bag.ore or s.team[0].hp. Use op eq/gte/lte/gt/lt and numeric value (1 for true, 0 for false). No expressions, string targets or speculative paths.',
].join(' ')
