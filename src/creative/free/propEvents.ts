import {parse} from 'acorn'
import type {Format} from './api'
import type {FreeSnapshot} from './game'
import type {Placement} from './layout'

export type Motion={axis:'x'|'depth';distance:number;seconds:number}
export type Action={kind:'pickup'|'hazard'|'finish'|'gate';radius:number;points:number}
export const hudPositions={top:'Top center',topLeft:'Top left',topRight:'Top right',bottom:'Bottom center',bottomLeft:'Bottom left',bottomRight:'Bottom right',off:'Hidden'}
export type Binding={mode:'contact'|'tap';x:string;depth:string;hud:keyof typeof hudPositions}
export const actionLabels={pickup:'Collect for points',hazard:'Lose the round',finish:'Win the round',gate:'Win after all pickups'}
export const controlled=/(?:initPlacedProps|beginPlacedProps|stepPlacedProps|paintPlacedProps|jotPlacedProps)/

// Resolve coordinates only from the initial serialized game state. Never run a
// creator-supplied expression or attempt to infer positions from drawing calls.
const keyOk=(s:string)=>/^[a-zA-Z_][a-zA-Z0-9_]{0,39}$/.test(s)&&!['constructor','prototype','jotPlacedProps'].includes(s)
const pathOk=(s:unknown):s is string=>typeof s==='string'&&(s==='0'||(s.startsWith('s.')&&s.split('.').length<=3&&s.split('.').every(keyOk)))
export function numericFields(snapshot:FreeSnapshot){
  const rows=snapshot.rows,root=rows[0]
  const game=snapshot.hasWorld&&!Array.isArray(root)&&Array.isArray(root.game)?rows[root.game[0]]:root
  const fields=new Map<string,number>()
  function visit(row:typeof game,prefix:string){
    if(!row||Array.isArray(row))return
    for(const [name,value] of Object.entries(row)){
      if(!keyOk(name))continue
      if(typeof value==='number')fields.set(prefix+name,value)
      if(prefix==='s.'&&Array.isArray(value))visit(rows[value[0]],prefix+name+'.')
    }
  }
  visit(game,'s.')
  return fields
}
export function guessBinding(f:Format,fields:Map<string,number>):Binding{
  const second=f==='2d'?'y':'z'
  const prefixes=['s.player.','s.hero.','s.car.','s.','s.p','s.player','s.ship.','s.ball.','s.p.']
  const prefix=prefixes.find(k=>fields.has(k+'x')&&fields.has(k+second))
    ??prefixes.find(k=>fields.has(k+'x')||fields.has(k+second))
  const x=prefix&&fields.has(prefix+'x')?prefix+'x':'0'
  const depth=prefix&&fields.has(prefix+second)?prefix+second:'0'
  return {mode:f==='2d'&&(!prefix||depth==='0'||x==='0')?'tap':'contact',x,depth,hud:'top'}
}
function shape(o:object,keys:string){
  return !!o&&typeof o==='object'&&Object.keys(o).sort().join(',')===keys
}
const range=(v:number,min:number,max:number)=>Number.isFinite(v)&&v>=min&&v<=max
export function validateEvents(f:Format,items:Placement[],binding?:Binding){
  const flat=f==='2d'
  for(const {action:a,motion:m} of items){
    if(m!==undefined&&(!shape(m,'axis,distance,seconds')||!['x','depth'].includes(m.axis)||
      !range(m.distance,flat?1:.1,flat?480:16)||!range(m.seconds,.5,30)))throw Error('Check the travel distance and cycle time.')
    if(a!==undefined&&(!shape(a,'kind,points,radius')||typeof a.kind!=='string'||!Object.hasOwn(actionLabels,a.kind)||
      !range(a.radius,flat?4:.1,flat?320:12)||!Number.isInteger(a.points)||!range(a.points,0,10000)||
      a.kind!=='pickup'&&a.points!==0))throw Error('Check the event, radius and whole points.')
  }
  if(!items.some(p=>p.action))return
  if(!binding||!shape(binding,'depth,hud,mode,x')||!['contact','tap'].includes(binding.mode)||
    !pathOk(binding.x)||!pathOk(binding.depth)||typeof binding.hud!=='string'||!Object.hasOwn(hudPositions,binding.hud)||
    (!flat&&binding.mode==='tap')||(binding.mode==='contact'&&binding.x===binding.depth))
    throw Error('Choose two different player coordinates. One can stay fixed at zero.')
  if(items.some(p=>p.action?.kind==='gate')&&!items.some(p=>p.action?.kind==='pickup'))
    throw Error('Add a pickup to unlock this goal, or choose Win the round.')
}

export function checkBinding(binding:Binding,fields:Map<string,number>,update:string){
  if(binding.mode==='contact'&&[binding.x,binding.depth].some(k=>k!=='0'&&!fields.has(k)))
    throw Error('Player coordinates changed. Choose numeric fields from the opening frame.')
  // Ensure both score hooks run even in scripts with helper functions. Early
  // returns in the main update would skip the second hook.
  try{parse(update,{ecmaVersion:2022})}
  catch{throw Error('Move early returns in update.js into a helper before adding contact events.')}
}

export function movingPosition(f:Format,p:Placement,time:number){
  const m=p.motion
  if(!m)return p
  const axis=m.axis==='x'?'x':f==='2d'?'y':'z'
  return {...p,[axis]:p[axis]+m.distance*Math.sin(2*Math.PI*time/m.seconds)}
}

// This source uses only the existing bounded interpreter. A helper computes
// the same center at the same tick for collision and draw, including on replay.
export function propProgram(f:Format,items:Placement[],binding?:Binding){
  const flat=f==='2d'
  const lines:string[]=[],events:string[]=[],draw:string[]=[]
  const count=items.filter(p=>p.action?.kind==='pickup').length
  for(const [index,p] of items.entries()){
    const m=p.motion,a=p.action,angle=Number((p.angle*Math.PI/180).toFixed(6))
    const shift=m?'+sin(2*PI*time/'+m.seconds+')*'+m.distance:''
    const x=p.x+(m?.axis==='x'?shift:''),depth=(flat?p.y:p.z)+(m?.axis==='depth'?shift:'')
    const args=[JSON.stringify(p.kind),x,...(flat?[]:[p.y]),depth,p.size,JSON.stringify(p.color),angle]
    const free='!s.jotPlacedProps.taken.includes('+index+')'
    draw.push('  '+(a?.kind==='pickup'?'if('+free+') ':'')+(flat?'sprite':'model')+'('+args.join(', ')+')')
    if(!a)continue
    const effect=a.kind==='pickup'
      ?'s.jotPlacedProps.taken.push('+index+'); s.jotPlacedProps.bonus+='+a.points
      :a.kind==='hazard'?'lose()':'win()'
    const guard=a.kind==='pickup'?free+' && ':a.kind==='gate'?'s.jotPlacedProps.taken.length==='+count+' && ':''
    const check='hypot(px-('+x+'),py-('+depth+'))<='+a.radius
    events.push('  if('+guard+check+') { '+effect+'; emitEvent("layout_'+a.kind+'",'+(index+1)+') }')
  }
  if(binding){
    const tap=binding.mode==='tap'
    lines.push('function initPlacedProps() { s.jotPlacedProps={taken:[],bonus:0} }',
      'function beginPlacedProps() { score(score()-s.jotPlacedProps.bonus) }',
      'function stepPlacedProps() {')
    if(tap)lines.push('  if(i.tap) {')
    else{
      const parents=[...new Set([binding.x,binding.depth].filter(k=>k.split('.').length===3).map(k=>k.split('.').slice(0,2).join('.')))]
      lines.push('  if('+[...parents,...[binding.x,binding.depth].filter(k=>k!=='0').map(k=>k+'!==undefined && '+k+'!==null')].join(' && ')+') {')
    }
    lines.push('    const px='+(tap?'i.x':binding.x)+', py='+(tap?'i.y':binding.depth),
      ...events.map(e=>'  '+e),'  }','  score(score()+s.jotPlacedProps.bonus)','}')
    if(binding.hud!=='off'){
      const y=binding.hud.startsWith('top')?27:513
      const x=binding.hud.endsWith('Left')?156:binding.hud.endsWith('Right')?804:480
      draw.push('  rect('+(x-142)+','+(y-17)+',284,34,"#13182e",12)',
        '  text('+(count?'"Items  "+s.jotPlacedProps.taken.length+" / '+count+'     "+"Bonus  +"+s.jotPlacedProps.bonus':'"Score  "+score()')+','+x+','+y+',17,"#dbff80")')
    }
  }
  return [...lines,'function paintPlacedProps() {',...draw,'}'].join('\n')
}
