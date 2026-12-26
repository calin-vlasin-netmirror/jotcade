import { FRAME_RATE, type Shape, type WorldSpec } from '../src/game2d/rules'
import { PreviewError } from './openai'

// A compact alternative to asking the model to implement contact physics.
// Nothing new is executed in the player. This expands into ordinary, editable
// schema-1 objects and rules on the private Worker.
const palettes = {
  garden:['#143745','#7FE080'], dusk:['#291F42','#FFA871'], neon:['#160E38','#B598FF'],
  space:['#100D32','#8DADFF'], ocean:['#062D51','#62DDD7'],
} as const
// Centers of successive one-way platforms. Each jump rises at most 80px
// and covers at most 160px, within the same jump arc on touch and keyboard.
const routes = {
  terraces:[[80,440],[240,396],[400,360],[560,320],[720,278],[720,198],[560,154],[400,114],[240,148],[80,170]],
  canyon:[[80,370],[240,422],[400,392],[560,354],[720,402],[720,322],[600,246],[440,180],[280,138],[120,174]],
  summit:[[80,442],[240,382],[400,306],[560,246],[720,176],[560,108]],
} as const
const choices = {
  kind:['platformer'], theme:Object.keys(palettes), route:Object.keys(routes),
  heroColor:['cyan','lime','violet','orange','pink'],
  goal:['rescue','gate'], pickup:['coin','star','diamond','flower','none'],
  hazard:['spikes','gaps'], key:['required','none'], lives:[1,2,3,4,5],
} as const
const inks = {cyan:'#44EFFA',lime:'#C0FF44',violet:'#BD8BFF',orange:'#FF9B49',pink:'#FF66BF'}
const properties = {
  ...Object.fromEntries(Object.entries(choices).map(([name,values])=>
    [name,{type:name==='lives'?'integer':'string',enum:values}])),
  title:{type:'string'}, heroName:{type:'string'}, seconds:{type:'integer',minimum:5,maximum:120},
}
export const platformSchema = {
  type:'object',properties,required:Object.keys(properties),additionalProperties:false,
}
export const platformGuide = [
  'For a new single-screen platform jumper, use the compact platformer object instead of writing physics. This includes classic side-view jump-and-rescue games and platformer style comparisons.',
  'Use the requested original title and hero name (max 60 and 28 chars). Set seconds to the time requested in seconds (one minute = 60, default 60).',
  'Choose terraces for a winding ascent, canyon for a valley, summit for a short level. Choose theme, heroColor, pickup, hazard, lives, optional key and goal (rescue a friend or reach a gate).',
  'The engine supplies left/right, jump, gravity, ledges, collectibles, hazards, timer and win rules. For unrelated genres or bespoke mechanics use world.',
].join(' ')

type Design = {
  [K in keyof typeof choices]: (typeof choices)[K][number]
} & {title:string;heroName:string;seconds:number;theme:keyof typeof palettes;route:keyof typeof routes}

function valid(value:Record<string,unknown>):value is Design {
  return Object.keys(value).length===platformSchema.required.length &&
    platformSchema.required.every(name=>Object.hasOwn(value,name)) &&
    Object.entries(choices).every(([name,values])=>values.some(v=>value[name]===v)) &&
    typeof value.title==='string' && !!value.title.trim() && value.title.length<=60 &&
    typeof value.heroName==='string' && !!value.heroName.trim() && value.heroName.length<=28 &&
    typeof value.seconds==='number' && Number.isInteger(value.seconds) && value.seconds>=5 && value.seconds<=120
}

export function expandPlatformer(value:Record<string,unknown>):WorldSpec {
  if (!valid(value)) throw new PreviewError(422,'The platform layout was invalid. Try a simpler course.','format')
  const {title,heroName,theme,route,heroColor,seconds,lives,goal,key,pickup,hazard}=value
  const [background,platform]=palettes[theme]
  const ledges=routes[route]
  const [startX,startY]=ledges[0]
  const [endX,endY]=ledges[ledges.length-1]
  const rescue=goal==='rescue'
  const locked=key==='required'
  const objective=rescue ? 'rescue your friend' : 'reach the gate'
  const objects:WorldSpec['objects']=[]
  function add(id:string,shape:Shape,color:string,x:number,y:number,w:number,h:number,vy=0) {
    objects.push({id,shape,color,x,y,w,h,vx:0,vy,start:true})
  }
  const rules=[
    'hero if tick>='+seconds*FRAME_RATE+' => lose',
    'hero => add x (right-left)*6; set a 0',
    'hero if x<16 => set x 16',
    'hero if x>784 => set x 784',
    // Land only when the previous bottom was above the ledge. Side and
    // underside contacts leave the current jump trajectory unchanged.
    ...ledges.map((_,i)=>'hero touch path'+i+' if vy>=0 && y+h/2-vy<=other.y-other.h/2 => set y other.y-(other.h+h)/2; set vy 0; set a 1'),
    'hero => add vy 1',
    'hero if b>0 => add b -1',
    'hero if pressAction || pressUp => set b 4',
    'hero if a && b => set vy -14; set b 0',
  ]
  function addPickup(i:number,x:number,y:number) {
    if (locked && i===Math.floor(ledges.length/2)) {
      add('key','key','#FFE263',x,y-38,40,30)
      rules.push('hero touch key => add score 50; destroy other')
    } else if (pickup!=='none') {
      add('prize'+i,pickup,'#FFC744',x,y-44,26,26)
      rules.push('hero touch prize'+i+' => add score 10; destroy other')
    }
  }
  ledges.forEach(([x,y],i)=>{
    add('path'+i,'bar',platform,x,y,108,20)
    if(i && i<ledges.length-1) addPickup(i,x,y)
  })
  if (hazard==='spikes') {
    for (const i of [1,3]){
      const [x,y]=ledges[i]
      const [nx,ny]=ledges[i+1]
      add('thorn'+i,'spike','#FF567C',(x+nx)/2,Math.max(y,ny)-4,34,32)
      rules.push('hero touch thorn'+i+' => set y 510')
    }
  }
  // Respawn on a safe ledge and retain pickups after a missed jump.
  rules.push('hero if y>500 => add lives -1; set x '+startX+'; set y '+(startY-30)+'; set vy 1; set b 0',
    'hero if lives<=0 => lose',
    'hero touch goal'+(locked?' if count.key==0':'')+' => add score 100; win')
  add('goal',rescue?'hero':'gate',rescue?'#FFD265':'#FF78AF',endX,endY-34,40,48)
  if(rescue) add('signal','heart','#FF447C',endX,endY-79,26,24)
  add('hero','hero',inks[heroColor],startX,startY-30,32,40,1)
  return {
    kind:'world',schema:1,title:title.trim(),theme,background,
    description:'Help '+heroName.trim()+' cross the platforms and '+objective+' in '+seconds+' seconds.',
    instructions:'Move left or right. Jump with Up or Action. '+(hazard==='spikes'?'Avoid spikes. ':'')+
      (locked?'Get the key and ':'Climb to ')+objective+' before time runs out.',
    variables:['lives='+lives],objects,rules,
  }
}
