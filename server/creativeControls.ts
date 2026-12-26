import {parseInteraction,runInteractions,type Interaction} from './creativeInteractions'
import {hasContinuousControls,pressBrief} from './creativePress'
import type {CreativeProject} from '../src/creative/types'

// Translate only unambiguous control notation into interpreter terms. User
// prose still decides what a sequence does, how many times and with which goal.
const controls=new Map(Object.entries({
  up:'up',sus:'up',down:'down',jos:'down',left:'left',stanga:'left',right:'right',dreapta:'right',
  space:'a',spatiu:'a',e:'b',q:'c',a:'a',b:'b',c:'c',
}))
const word='(?:'+[...controls.keys()].join('|')+')'
const list=new RegExp('\\b'+word+'(?:\\s*(?:\\+|,|si|and|apoi|then|→|->)\\s*'+word+'\\b){1,15}','g')
export function inputNotes(intent:string){
  const text=intent.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  const combos=new Set<string>(),orders=new Set<string>()
  for(const hit of text.matchAll(list)){
    const phrase=hit[0],i=hit.index!
    const nearby=text.slice(Math.max(0,i-56),i).split(/[.!?;\n]/).at(-1)!+' '+
      text.slice(i+phrase.length,i+phrase.length+41).split(/[.!?;\n]/)[0]
    if(/\b(not|never|nu|fara|without|instead|evita)\b/.test(nearby))continue
    const notes=phrase.split(/\s*(?:\+|,|si|and|apoi|then|→|->)\s*/).map(key=>controls.get(key))
    if(notes.some(k=>!k))continue
    if(phrase.includes('+')||/\b(simultan|simultaneously|together|deodata|at once|in acelasi timp|same time)\b/.test(nearby)){
      if(new Set(notes).size===notes.length&&notes.length<=7)combos.add(notes.join('+'))
    }else if(/\b(cod|codul|code|sequence|secventa|pe rand|in order|in ordine|in ordine[a]?|succesiv)\b/.test(nearby))orders.add(notes.join(' '))
  }
  const chord=combos.size===1?[...combos][0]:undefined
  const order=orders.size===1?[...orders][0]:undefined
  const press=pressBrief(intent)
  const reset=order&&/\b(?:reset\w*|restart\w*|reia\w*|reporn\w*)\b/.test(text)?order.split(' '):[]
  // The user supplied a resettable key code, followed by a separate
  // interaction. Other game rules still belong to the builder. A typed
  // confirmation is optional only for a user-specified final score.
  const sequence=press?.discrete&&reset.length>=2&&reset.length<12&&
    !/\b(?:permanent\w*|forever|stay\w* unlocked|remain\w* unlocked|raman\w* deblocat\w*)\b/.test(text)&&
    /\b(?:wrong|incorrect|gresit\w*|eronat\w*)\b/.test(text)&&
    reset.every((key,i)=>key===press.commands[i])&&press.commands.length===reset.length+1&&
    !reset.includes(press.commands.at(-1)!)&&!press.commands.at(-1)!.includes('+')?reset:undefined
  const interruption=reset.find(k=>k!==reset[0]&&k!==reset[1])
  const pointing=/\b(?:touch|mouse|pointer|click|ating\w*|apas pe ecran|deget\w*)\b/.test(text)||
    !press&&/\btaps?\b/.test(text)
  const pattern=/\b(?:pattern|code|order|sequence|combination|symbols?|ordine\w*|tipar\w*|modelul|cod\w*|secvent\w*|simbol\w*)\b/.test(text)
  const finish=sequence?press!.commands.at(-1)!:undefined
  // A program can ask for single taps without using the full ordered-code
  // grammar. Timed and mixed-control games keep the original replay tape.
  const tapDirections=!!sequence||!!press?.discrete||(!hasContinuousControls(text)&&
    (!!press||/\b(?:(?:up|down|left|right) tap|tap (?:of |on )?(?:up|down|left|right)|apasar\w* (?:pe )?(?:sus|jos|stanga|dreapta|unei sageti))\b/.test(text)))
  const guidance=[
    ...(press?[press.guidance]:[]),
    ...(interruption?['For a blocked check, interrupt the code INSIDE the sequence, for example '+JSON.stringify([reset[0],interruption,...reset.slice(1)])+' then try the finishing action. A wrong press followed by the complete correct sequence from its start must still succeed. Do not mark that as a blocked test.']:[]),
    ...(pattern&&!order?['For ordered events first map every symbol in the requested sequence to its exact physical input, including repeated symbols. Use that same order for simulation, hints and the winning test. Each event advances exactly once. Repeated key presses need a release. An interrupted hold after the sequence resets only the hold unless specified.']:[]),
    ...(pointing?['Pointer positions use 960×540, rounded to within 2 pixels. Hit-test visible shapes with a radius or box. Process i.tap once per press. For an ordered pattern assign each target an ID, use advancePattern on hits only, leave background misses alone unless requested. In the positive test tap each requested center ONCE in order, then the final action. Test a mistaken order SEPARATELY from a fresh start.']:[]),
    ...(chord?['Simultaneous controls '+chord+'. Use the complete combined token "'+chord+'" in on and in successful actions with the requested duration. For an interrupted hold, release at least one key. If the requested action repeats on completion, reset the held counter to 0 inside then.']:[]),
    ...(sequence?['The interpreter supplies s.codeStep, read-only, starting at zero. An automatic system named keycode handles the ordered controls '+sequence.join(' → ')+', resets on wrong presses, and reaches '+sequence.length+' BEFORE all your systems. It waits for the confirmation press. Any other new press before confirmation resets even a fully entered code. Do not call pressSequence or implement the code again. Draw each solved step using s.codeStep. Implement the separate final interaction in its own rule: on:"press'+finish![0].toUpperCase()+finish!.slice(1)+'", ticks:1, when:"s.codeStep==='+sequence.length+'". In then, change the relevant game object, award the requested score and win at once when that is the requested ending. No additional movement or proximity gate unless requested. Use on:"always" for visual updates, deriving them directly from s.codeStep. Do not check the raw directional keys again. Each bare key in a code test is a separate press. Consecutive identical arrows include one release tick. Use an explicit duration only to test holding a button. Do not define keycode or write to s.codeStep.']:[]),
    ...(order&&!sequence?['For this ordered input, init s.index=0; in one system with on:"always", when:"true", ticks:1 call s.index=pressSequence(s.index,\''+order+'\'); once each tick. At '+order.split(' ').length+' the sequence is complete. Read progress from later systems. Do not also increment it manually.']:[]),
  ].join(' ')
  return {chord,order,guidance,press,sequence,finish,tapDirections}
}

// Lower to ordinary saved, editable VM source. No state is kept outside
// the simulation. Only known button IDs may reach the generated expression.
export function withKeyCode(patch:Record<string,unknown>,keys?:string[],finish?:string,points?:number){
  const graph=patch.composition
  if(!keys||!keys.length||keys.length>12||keys.some(k=>!/^(?:left|right|up|down|a|b|c)$/.test(k))||
    patch.result!=='project'||!Array.isArray(patch.init)||!graph||typeof graph!=='object'||
    Array.isArray(graph))return patch
  const buttons=['left','right','up','down','a','b','c']
  if(!finish||!buttons.includes(finish)||keys.includes(finish))return patch
  const pressedExcept=(allowed:string[])=>buttons.filter(k=>!allowed.includes(k))
    .map(k=>'i.press'+k[0].toUpperCase()+k.slice(1)).join('||')
  // A completed code still awaits confirmation. New wrong edges reset
  // progress, but time passing or holding the previous key must not.
  const wrongBefore=pressedExcept(keys),wrongAfter=pressedExcept([finish])
  const advance="pressSequence(s.codeStep,'"+keys.join(' ')+"')"
  const system={id:'keycode',label:'Ordered input progress',dependsOn:[],update:{
    on:'always',ticks:1,when:'true',
    then:['if(s.codeStep<'+keys.length+'){s.codeStep=('+wrongBefore+')?0:'+advance+';}',
      'else if('+wrongAfter+'){s.codeStep=0;}'],
  }}
  // When the user specified exactly one sequence, one confirmation and
  // a terminal score, the builder can choose this typed objective. Compile
  // the two mechanics and their checks together. Keep the complete game in
  // ordinary editable files and run the same independent review as before.
  if('kind' in graph&&graph.kind==='confirmCode'&&points!==undefined&&
    Number.isSafeInteger(points)&&points>0&&points<=9999999&&
    Array.isArray(patch.update)&&patch.update.length===0){
    const confirm={id:'confirmcode',label:'Confirm completed code',dependsOn:['keycode'],update:{
      on:'press'+finish[0].toUpperCase()+finish.slice(1),when:'s.codeStep==='+keys.length,ticks:1,
      then:['s.codeConfirmed=1;score('+points+');win();'],
    }}
    const route=keys.flatMap((k,i)=>k===keys[i-1]?['wait',k]:[k]).concat(finish)
    if(route.length>16)return patch
    const checks=[
      {actions:[finish],field:'score',op:'eq',value:0},
      {actions:[keys[0],finish,...route.slice(1)],field:'running',op:'eq',value:1},
      {actions:route,field:'score',op:'eq',value:points},
      {actions:route,field:'won',op:'eq',value:1},
    ]
    if(checks[1].actions.length>16)checks[1].actions=[keys[0],finish]
    return {...patch,init:[...patch.init,'s.codeStep=0;s.codeConfirmed=0;'],
      composition:{systems:[system,confirm],remove:[],tests:('tests' in graph?graph.tests:checks)}}
  }
  if(!('systems' in graph)||!Array.isArray(graph.systems))return patch
  return {...patch,init:[...patch.init,'s.codeStep=0;'],composition:{...graph,systems:[system,...graph.systems]}}
}

// Only the builder's structured test arrays in a NEW discrete game are
// authored as separate presses. Stored replays and player input are exact
// timing data. Never reinterpret a duration, chord, pointer or creator test.
export function withArrowTaps(patch:Record<string,unknown>){
  const graph=patch.composition
  if(patch.result!=='project'||!graph||typeof graph!=='object'||!('tests' in graph)||!Array.isArray(graph.tests))return patch
  const tests=graph.tests.map((test:unknown)=>{
    if(!test||typeof test!=='object'||!('actions' in test)||!Array.isArray(test.actions))return test
    const actions:unknown[]=test.actions
    if(actions.length>16||!actions.every(k=>typeof k==='string'&&/^(?:wait|(?:left|right|up|down|a|b|c)(?:\+(?:left|right|up|down|a|b|c)){0,6})$/.test(k)))return test
    const taps=actions.flatMap((key,i)=>key===actions[i-1]&&['left','right','up','down'].includes(key as string)
      ?['wait',key]:[key])
    return taps.length>actions.length&&taps.length<=16?{...test,actions:taps}:test
  })
  return {...patch,composition:{...graph,tests}}
}

// A builder can predict only part of an explicitly simultaneous press. Before
// the independent review, try the whole chord with the EXACT same timing and
// assertion. Do not change a game, designer test, successful test, or any
// negative check. Leave uncertain cases blocked. One fresh bounded replay.
export function chordTrial(project:CreativeProject,tests:Interaction[],chord:string){
  const keys=chord.split('+')
  const proposals=tests.flatMap((prior,index)=>{
    if(!['score','won'].includes(prior.field)||prior.value<=0||!['eq','gte'].includes(prior.op))return []
    const steps=prior.actions.split(';').map(s=>s.trim())
    const matches=steps.flatMap((step,i)=>{
      const [key,duration]=step.split(/\s+/)
      return keys.includes(key)&&Number(duration)>1?[i]:[]
    })
    if(matches.length!==1||steps.some(s=>s.includes('+')))return []
    const pos=matches[0]
    steps[pos]=chord+' '+steps[pos].split(/\s+/)[1]
    const next=parseInteraction({...prior,actions:steps.join(';')})
    return next?[{index,prior,next}]:[]
  })
  if(proposals.length!==1)return
  const {prior,index,next}=proposals[0]
  const [original,trial]=runInteractions(project,[prior,next])
  if(original.passed||!original.outcome.startsWith('Observed 0 ')||!trial.passed||original.ticks!==trial.ticks)return
  return {index,next,evidence:'The generated test predicted '+prior.actions+'. Measured '+original.outcome+' Replaying '+next.actions+' with the requested simultaneous press passed the same target. Verify the complete binding.'}
}
