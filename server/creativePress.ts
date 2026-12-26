import {createFree,packFree} from '../src/creative/free/game'
import {inputs} from '../src/creative/interactions'
import type {CreativeProject} from '../src/creative/types'
import {playScenarios,type Trial} from './creativeScenarios'

// Named keyboard controls occurring in prose are evidence for an exploratory
// replay, never a creator-authored route. Preserve case: "E" is a key, "e"
// is a Romanian verb. "picks up" must not introduce a movement command.
const buttons:Record<string,string>={
  Up:'up',Down:'down',Left:'left',Right:'right',Sus:'up',Jos:'down',Stanga:'left',Dreapta:'right',
  Space:'a',Spacebar:'a',Spatiu:'a',E:'b',Q:'c',
}
const keyNames=/\b(Up|Down|Left|Right|Sus|Jos|Stanga|Dreapta|Spacebar|Space|Spatiu|E|Q)\b/g
// "The second robot" and "at the second" are ordinal, not time
// limits. Never constrain the builder to single edges for timed input.
export function hasContinuousControls(text:string){
  return /\b(?:mouse|touch|screen|click|pointer|ecran|deget|swipe|drag|wasd|gamepad|seconds|ticks?|secunde|secunda|hold|held|holding|continuous\w*|tine|tinut\w*|mentin\w*|timed)\b/i.test(text)||
    /\b(?:\d+|one|half a|per|for a|after a|in a|every|within a)[ -]second\b/i.test(text)
}
export function pressBrief(intent:string){
  const plain=intent.normalize('NFD').replace(/\p{M}/gu,'')
  if(!/\b(?:(?:one|single|1) (?:(?:key ?)?press|tap) (?:per|for each)|(?:o|una|1|o singura) apasare (?:per|pe|pentru fiecare))\b/i.test(plain))return
  const mapped=plain.replace(/\b(?:Holding|Holding down|Tinand apasat)\s+(\w+)\s+(?:counts (?:only )?once|conteaza o data)\b/gi,'')
  const matches=[...mapped.matchAll(keyNames)]
  const keys=matches.map(m=>buttons[m[0]])
  if(keys.length<2||keys.length>16)return
  const commands=keys.slice()
  for(let i=matches.length-1;i>0;i--){
    const prev=matches[i-1],next=matches[i]
    const middle=mapped.slice(prev.index!+prev[0].length,next.index)
    const context=mapped.slice(Math.max(0,prev.index!-40),prev.index).split(/[.?!;]/).at(-1)!
    const suffix=mapped.slice(next.index!+next[0].length,next.index!+next[0].length+46)
    const simultaneous=/\b(?:simultan|simultaneously|together|in acelasi timp|at once)\b/i.test(context)||
      /^\s+(?:(?:are |must be )?(?:pressed|apasate) )?(?:simultan|simultaneously|together|in acelasi timp|at once)\b/i.test(suffix)
    if(/^\s*\+\s*$/.test(middle)||(/^\s+(?:si|and)\s+$/i.test(middle)&&simultaneous))
      commands.splice(i-1,2,commands[i-1]+'+'+commands[i])
  }
  // Only unambiguous pairs of distinct key edges. A hold must not replace
  // the pair, even if two systems read the same edge during one update.
  const pair=mapped.match(/\b(?:(?:[Tt]wo|2|[Dd]oua) (?:distinct |separate |distincte )?(?:taps|presses|apasari) (?:on|of|pe) (\w+)|(?:[Pp]ress|[Tt]ap|[Aa]pasa) (\w+) (?:twice|de doua ori))\b/)
  const button=pair?.[1]??pair?.[2]
  const twice=button&&Object.hasOwn(buttons,button)&&commands.filter(k=>k===buttons[button]).length===1?buttons[button]:undefined
  if(twice)commands.splice(commands.indexOf(twice),1,twice,'wait',twice)
  const points=[...plain.matchAll(/\b(?:exact|exactly)\s+([1-9]\d{0,6})\s+(?:points?|puncte?)\b/gi)]
  const final=points.length===1&&/\b(?:win|castig|castiga|victor(?:y|ie))\b/i.test(plain)&&
    /\b(?:final|last|ultima)(?: successful)? (?:action|actiune)\b/i.test(plain)&&
    /\b(?:no other (?:scoring|points)|fara alte puncte|only (?:on|at)|doar la)\b/i.test(plain)
  const score=final?Number(points[0][1]):undefined
  // Mixed controls, alternative routes and timed objectives need the full
  // builder grammar. A sentence explaining that a hold counts once is fine.
  // Exclusions such as "no timers or automatic movement" don't offer
  // a choice of inputs. Keep alternatives that mention a control.
  const options=mapped.replace(/\b(?:no|without|fara)\s+[^.!?;\n]*/gi,clause=>
    /\b(?:up|down|left|right|sus|jos|stanga|dreapta|space|spatiu|e|q|touch|mouse|click|pointer|hold|tine|wasd|gamepad)\b/i.test(clause)?clause:'')
  const discrete=!hasContinuousControls(mapped)&&!/\b(?:or|sau|instead|optional|not|never|nu)\b/i.test(options)&&
    commands.length<14&&new Set(keys).size>1&&!commands.some(key=>new Set(key.split('+')).size!==key.split('+').length)
  // A selection followed by an action on the selected target implies
  // an actual selection edge, unless the request grants an initial choice.
  const selector=discrete&&/\b(?:chosen|selected|aleasa|ales(?:e|i|ului|ei)?|selectat\w*)\b/i.test(plain)&&
    !/\b(?:default|initial\w*|preselect\w*|already|implicit\w*|deja)\b/i.test(plain)
    ?matches.find(hit=>/^\s+(?:to\s+)?(?:selects?|chooses?|alege|selecteaza)\b/i.test(mapped.slice(hit.index!+hit[0].length)))?.[0]:undefined
  const selection=selector?buttons[selector]:undefined
  const singleCycle=!!selection&&final&&new Set(commands).size===commands.length&&
    !/\b(?:\d+|twice|multiple|two|three|four|five|several|repeat\w*|doua|trei|patru|cinci|mai multe|repet\w*|runde|waves|rounds)\b/i.test(plain.replace(points[0][0],''))
  const recurring=[...new Set(keys.filter((k,i)=>keys.indexOf(k)!==i))]
  const guidance=[
    ...(discrete&&recurring.length?['A physical button is reused: '+recurring.join(', ')+'. Use ONE on:press rule per reused button, when:"true", with mutually exclusive if/else if branches for its different effects. Advance a phase only after applying the actual gameplay effect. For movement or handoffs, update all linked participants and their locations in one transition. Later interactions must refer to their new positions, including after detachment.']:[]),
    ...(singleCycle?['There is one selected target and one resolution. No wave counter or repetition. Reward the very first successful resolution.']:[]),
    ...(selection?['Nothing is selected at spawn. Set s.hasSelection=0, then set it to 1 only after '+selection+'. Every operation on the chosen target must check s.hasSelection, even if a cursor starts at index 0. dependsOn orders updates but does NOT gate them. Test the action without first selecting.']:[]),
    'Discrete actions. Use one new press per requested step. Space/Spatiu = pressA (test a), E = pressB (b), Q = pressC (c). Arrows use pressLeft, pressRight, pressUp, pressDown. In the HUD and instructions display only the requested physical key names, never internal test symbols A/B/C. A keyboard tap is not a pointer tap. Move a requested actor to the destination on the key edge when specified. Use exclusive phases for a key that has different effects before and after movement. Never require a held direction to finish a discrete move.',
    'Controls in mention order: '+commands.join(' → ')+'. Infer counts from the actual rules, repeat a gather key for each required unit, respect combinations. Gate every action on earned state. Begin without selections or inventory unless given. Never consume a single press twice across systems. For multiple taps use one counter incremented once per press. A second system on that same key sees the previous system’s new state immediately and can incorrectly skip a tap. Show each transition in the scene.',
    ...(final?['Finish on the FIRST completion of the stated objective. No invented rounds, extra controls or return trips. Unless expressly required do not repeat the cycle. Keep score zero until that action, then score('+score+');win(); in the same tick. Include a complete winning test and a blocked attempt. Use won and score for assertions, not stage.']:[]),
  ].join(' ')
  const visible=/\b(?:show|display|visible|visually|arata|afiseaza|vizibil\w*)\b/i.test(plain)&&
    /\b(?:progress|transition\w*|each step|progres\w*|tranziti\w*|fiecare pas)\b/i.test(plain)
  return {guidance,score,commands,discrete,twice,selection,visible,singleCycle}
}

type Brief=NonNullable<ReturnType<typeof pressBrief>>
type Replay={actions:string;status:string;score:number;ticks:number}

// Compare a single traversal with the generated winning path. Text order can
// differ from play order. Give both to the reviewer, but block only objective
// contradictions (e.g. scoring before victory) based on measured play.
export function checkPress(project:CreativeProject,brief:Brief,replayed:Replay[],sequence?:string[]){
  const actions=brief.commands.join(';')
  const win=replayed.filter(t=>t.status==='won').sort((a,b)=>a.ticks-b.ticks)[0]
  const paths=[...new Set([actions,...(win?[win.actions]:[])])]
  const single=brief.twice&&brief.discrete?actions.replace(brief.twice+';wait;'+brief.twice,brief.twice+' 3'):undefined
  if(single)paths.push(single)
  const skipped=brief.selection&&brief.commands.includes(brief.selection)
    ?brief.commands.map(key=>key===brief.selection?'wait':key).join(';'):undefined
  if(skipped)paths.push(skipped)
  // A premature activation must not skip the remaining code. Measure
  // recovery as well: one wrong command followed by a fresh, complete
  // entry is a valid attempt. Keep both probes inside the four-run limit.
  const confirm=sequence&&brief.commands.at(-1)
  const interrupted=confirm&&[sequence![0],confirm,...brief.commands.slice(1)].join(';')
  const restarted=confirm&&[sequence![0],confirm,actions].join(';')
  if(interrupted&&restarted)paths.push(interrupted,restarted)
  const runs=playScenarios(project,paths.map(path=>({name:'Keyboard probe',actions:path,expect:'observe',score:0})))
  const gaps:string[]=[]
  if(interrupted&&runs.find(t=>t.test.actions===interrupted)?.won)
    gaps.push('A premature finishing press in '+interrupted+' did not reset the incomplete code. Require a complete new sequence after an incorrect key.')
  if(restarted&&runs[0]?.won&&runs.find(t=>t.test.actions===restarted&&t.result==='observed')?.status==='running')
    gaps.push('The full code succeeded from spawn but not after a wrong input in '+restarted+'. Reset progress and allow a fresh entry.')
  if(brief.singleCycle&&runs[0]?.status==='running'&&win&&win.actions.startsWith(actions+';')&&
    win.actions.slice(actions.length+1).split(';').every(key=>brief.commands.includes(key)))
    gaps.push('After one complete selection and action cycle the game was still running. Victory required extra actions '+win.actions.slice(actions.length+1)+'. Remove the unrequested repetitions and reward the first successful resolution.')
  const route=runs.find(t=>t.result==='observed'&&t.won)
  if(brief.visible&&route&&route.ticks>=3&&route.ticks<=16&&silentProgress(project,route))
    gaps.push('Every pre-win frame of '+route.test.actions+' draws exactly the idle scene at the same tick. Show the changed object, position or progress after each successful action before winning.')
  if(skipped&&runs.find(t=>t.test.actions===skipped)?.won)
    gaps.push('From spawn '+skipped+' won without selecting a target. Require an explicit choice before any effects on the selected target. An initial cursor position must not count as a selection.')
  if(single&&runs.find(t=>t.test.actions===single)?.won)
    gaps.push('A single hold ('+single+') won instead of two distinct presses. Use just one counter update per new press and require both presses.')
  if(brief.score!==undefined){
    for(const run of runs){
      if(run.result!=='observed')continue
      const problem=scoreProblem(run,brief.score)
      if(problem)gaps.push(problem)
    }
  }
  return {gaps,evidence:runs.map(t=>({keys:t.test.actions,outcome:t.outcome,events:t.events?.filter(e=>e.score)}))}
}

// Compare the commands actually rendered on a measured route with idle
// commands at the same tick, so a clock or background animation alone cannot
// stand in for progress. No canvas, source text or commands leave the worker.
function silentProgress(project:CreativeProject,route:Trial){
  const steps=inputs(route.test.actions)
  if(!steps)return false
  try{
    const playing=createFree(project),idle=createFree(project)
    let work=0
    for(const step of steps)for(let i=0;i<step.duration;i++){
      if(playing.state.tick>=route.ticks-1)return true
      work+=playing.step(step.bits)+idle.step(packFree(0))
      if(idle.state.status!=='running'||playing.state.status!=='running')return false
      const a=playing.frame().commands,b=idle.frame().commands
      work+=playing.drawCost()+idle.drawCost()+12*(a.length+b.length)
      if(work>250000||a.length>200||a.length!==b.length||JSON.stringify(a)!==JSON.stringify(b))return false
    }
  }catch{/* Unmeasured input or idle behavior cannot prove a missing effect. */}
  return false
}

function scoreProblem(t:Trial,target:number){
  if(t.won&&t.finalPoints!==target)
    return 'Measured '+t.test.actions+' won with '+t.finalPoints+' points, expected exactly '+target+'.'
  if(t.events?.some(e=>e.score!==0&&(!t.won||e.tick<t.ticks))||(!t.won&&t.finalPoints!==0))
    return 'Measured points before victory on '+t.test.actions+'. Keep score zero until the final winning action.'
}
