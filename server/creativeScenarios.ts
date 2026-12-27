import type {CreativeProject} from '../src/creative/types'
import {createFree,packFree} from '../src/creative/free/game'
import {createCreative} from '../src/creative/physics'
import type {CreativeInput} from '../src/creative/tape'
import {HZ} from '../src/creative/tape'

// Two minutes cover a full compiled course. The operation budget is shared
// by all proposed runs in a batch, including sampled rendering.
export const maxScenarioTicks=120*HZ
const maxWork=3_000_000

export const outcomes=['observe','won','lost','running','score','minimum'] as const
export type Scenario={
  name:string
  actions:string
  expect:typeof outcomes[number]
  score:number
  finalScore?:number
  atTick?:number
  perGate?:number
}
export type Trial={
  test:Scenario
  ticks:number
  status?:'running'|'won'|'lost'
  finalPoints?:number
  result:'matched'|'observed'|'miss'|'invalid'|'budget'|'error'
  outcome:string
  won:boolean
  stages?:number[]
  events?:{tick:number;score:number;sound?:string}[]
}
const keys=['left','right','up','down','a','b','c']
const directions={left:'left',right:'right',up:'up',down:'down',stanga:'left',dreapta:'right',sus:'up',jos:'down'}
const numbers:Record<string,number>={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,
  o:1,un:1,unu:1,doua:2,trei:3,patru:4,cinci:5,sase:6,sapte:7,opt:8,noua:9,zece:10,unsprezece:11,douasprezece:12}

function normalize(intent:string){
  return intent.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/\bsi nu virez\b/g,'fara viraj')
    .replace(/\barrow\s*(up|down|left|right)\b/g,'$1')
    .replace(/\b[a-z]+(?=\s+(?:seconds?|secund[ae]|minutes?|minut(?:e)?|porti|gates?|checkpoints?)\b)/g,w=>Object.hasOwn(numbers,w)?String(numbers[w]):w)
}

export function raceIntent(intent:string){
  return /\b(?:races?|racers?|racing|race ?track|time trial|hover[ -]?cars?|cursa|cursei|intrecere|curse (?:auto|cu masini|de masini)|masin[ai] de curse)\b/.test(normalize(intent))
}

function holdDirection(text:string){
  const hold=text.match(/\b(?:hold(?:ing)?|tin(?:and|e|i)?|apasat[ae]?|doar|only)\s+(?:(?:down the|the|just|only|doar|apasat[ae]?|tasta|sageata|spre|in)\s+)*(up|down|right|left|sus|jos|dreapta|stanga)\b/) ??
    text.match(/\b(up|down|right|left|sus|jos|dreapta|stanga)\s+(?:held|(?:tinut[ae]? )?apasat[ae]?)\b/)
  if(!hold)return
  const key=(s:string)=>directions[s as keyof typeof directions]
  const direction=key(hold[1])
  if(!text.match(/\b(up|down|right|left|sus|jos|dreapta|stanga)\b/g)?.some(k=>key(k)!==direction))return direction
}

function uniqueNumber(matches:RegExpMatchArray[]){
  const values=new Set(matches.map(m=>Number(m[1])))
  if(values.size===1)return Number(matches[0][1])
}
function requestedScore(text:string){
  return uniqueNumber([
    ...text.matchAll(/\b(?:win|victory|castig(?:a|i)?|victorie)\b[^.!?\n]{0,68}?\b(?:with|cu)\s+(?:exact(?:ly)?\s+)?(\d{1,9})\s+(?:de\s+)?(?:points?|puncte)\b(?!\s+(?:each|per|for each|fiecare|pe|pentru fiecare)\b)/g),
    ...text.matchAll(/\b(?:win|winning|victory|finish|castig(?:a|i)?|victori[ea])\s+(?:(?:imediat|doar|only|exact|exactly|immediately)\s+)*(?:at|la)\s+(?:exact(?:ly)?\s+)?(\d{1,9})(?=\s+(?:de\s+)?(?:points?|puncte)\b|\s*(?:$|[,;.!?\n]))/g),
    ...text.matchAll(/\b(?:la|at|reach|get|obtine)\s+(\d{1,9})\s+(?:de\s+)?(?:points?|puncte)\s+(?:(?:and|to|pentru a|si)\s+)?(?:win|castig(?:a|i)?)\b/g),
  ])
}

// Infer held Up only for an edit to an existing, measurable straight course.
// At the same pace, adding an equally spaced gate takes one extra interval.
// Check the old run instead of relying on object names or its instructions.
function previousPace(project:CreativeProject|undefined){
  if(project?.format!=='3d'||!/\b(?:gates?|porti|checkpoints?)\b/.test(normalize(project.objective)))return
  const trial=playScenarios(project,[{name:'Existing course',actions:'up '+maxScenarioTicks,expect:'won',score:0}])[0]
  const events=trial.events?.filter((event,index,list)=>event.score!==(list[index-1]?.score??0))
  if(trial.result!=='matched'||!events||events.length<2||events.at(-1)?.tick!==trial.ticks)return
  const pace=trial.ticks/events.length
  if(events.every((e,i)=>Math.abs(e.tick-(i+1)*pace)<=1&&e.score===(i+1)*events[0].score))return pace
}

function route(direction:string,ticks:number,exact:boolean,finalScore?:number,perGate?:number):Scenario{
  return {name:'Hold '+direction+' to win '+(exact?'on tick '+ticks:'within '+ticks+' ticks')+
      (finalScore===undefined?'':' with '+finalScore+' points')+(perGate?' (+'+perGate+' per gate)':''),
    actions:direction+' '+ticks,expect:'won',score:0,finalScore,
    ...(exact?{atTick:ticks}:{}),...(perGate?{perGate}:{})}
}

// Only unambiguous single-key routes become mandatory. An explicit
// duration is different from a deadline, which permits a faster finish.
export function requiredRun(intent:string,current?:CreativeProject):Scenario[]{
  const text=normalize(intent)
  const goals:Scenario[]=[]
  const gates=uniqueNumber([...text.matchAll(/\b(\d{1,2})\s+(?:gates?|checkpoints?|porti)\b/g)])
  const points=uniqueNumber([
    ...text.matchAll(/\b(\d{1,9})\s+(?:de\s+)?(?:points?|puncte)\s+(?:each|fiecare)\b/g),
    ...text.matchAll(/\b(\d{1,9})\s+(?:(?:de\s+)?(?:points?|puncte)\s+)?(?:for each|per|pe|pentru fiecare)\s+(?:gate|poarta|checkpoint)\b/g),
  ])
  const total=gates&&points&&gates*points<=999999999?gates*points:undefined
  const finalScore=requestedScore(text)??total
  const perGate=total&&total===finalScore?points:undefined
  let pace:number|undefined
  // A prompt may contain multiple timing clauses. Simulate the base at most once.
  const baseline=()=>pace??=previousPace(current)??0
  for(const sentence of text.split(/[!?\n]|\.(?!\d)/)){
    const race=/\b(?:race|run|cursa|cursei|traseul|traseului)\b/.test(sentence)
    const finish=/\b(?:win|winning|victory|castig(?:i|a)?|victori[ea]|finish|final|sosire)\b/.test(sentence)||
      (finalScore!==undefined&&/\b(?:trec\w* prin toate|traversez\w* toate|pass all|cross all)\b/.test(sentence))
    if(!finish&&!(race&&/\b(?:lasts?|takes?|dureze|dureaza|durata|duration)\b/.test(sentence)))continue
    if(/\b(?:not|don't|don’t|never|no earlier|at least|after|then|nu|dupa|apoi|cel putin|jump|tap|sar|sari|saritura|space|click|fire|about|around|approximately|circa|aproximativ)\b/.test(sentence))continue
    const times=[...sentence.matchAll(/\b(within|in at most|at most|no more than|cel mult|in maxim|maximum|maxim|max|in|exactly|exact|lasts?|takes?|dureze|dureaza|durata de|duration of)\s+(?:exact(?:ly)?\s+)?(\d{1,4}(?:[.,]\d+)?)\s*(s|sec(?:s|onds?|und[ae])?|min(?:ute?s?)?|ticks?)\b/g)]
    if(times.length!==1)continue
    const [,qualifier,amount,unit]=times[0]
    const exact=!/within|most|more than|cel mult|max/.test(qualifier)
    const ticks=(exact?Math.round:Math.floor)(Number(amount.replace(',','.'))*(unit.startsWith('tick')?1:unit.startsWith('min')?60*HZ:HZ))
    if(!ticks||ticks>maxScenarioTicks)continue
    let direction=holdDirection(sentence)
    if(!direction && race && !/\b(up|down|right|left|sus|jos|dreapta|stanga)\b/.test(sentence)){
      if(holdDirection(text)==='up'||baseline())direction='up'
    }
    if(direction)goals.push(route(direction,ticks,exact,finalScore,perGate))
  }
  if(goals.length)return goals.length===1?goals:[]
  if(gates&&/\b(?:extend|longer|add|prelung\w*|adauga)\b/.test(text)&&
    /\b(?:keep|preserve|maintain|pastreaza|mentine)\b[^.!?\n]{0,35}\b(?:speed|pace|viteza|ritmul)\b/.test(text)&&
    !/\b(?:seconds?|secunde|ticks?|spacing|interval|not|nu)\b/.test(text)){
    const ticks=Math.round(baseline()*gates)
    if(ticks>0&&ticks<=maxScenarioTicks)return [route('up',ticks,true,finalScore,perGate)]
  }
  return []
}
const shooter=['left','right','up','down','jump','use','fire','reload']
type Step={duration:number;bits:number;fps:CreativeInput}
function parse(actions:string,fps:boolean){
  const steps:Step[]=[]
  let duration=0
  for(const part of actions.toLowerCase().split(';')){
    if(!part.trim())continue
    const tap=part.trim().match(/^tap\s+(\d{1,3})\s+(\d{1,3})$/)
    if(tap&&!fps&&Number(tap[1])<960&&Number(tap[2])<540){
      steps.push({bits:packFree(128,Number(tap[1]),Number(tap[2])),duration:1,fps:{}},
        {bits:packFree(0,Number(tap[1]),Number(tap[2])),duration:1,fps:{}})
      duration+=2
      continue
    }
    const hold=part.trim().replace(/\barrow(?=up|down|left|right)/g,'')
      .match(/^(?:hold\s+)?([a-z]+(?:\+[a-z]+)*)(?:\s+(?:for\s+)?(\d{1,4})(?:\s+ticks?)?)?$/)
    if(!hold)return
    const ticks=Number(hold[2]??1)
    if(!ticks)return
    const buttons=hold[1]==='wait'?[]:hold[1].split('+')
    const held=(v:string)=>buttons.includes(v)
    if(buttons.some(key=>!(fps?shooter:keys).includes(key)))return
    const mask=buttons.reduce((n,b)=>n|(1<<keys.indexOf(b)),0)
    // As in the builder, two discrete taps include a physical release.
    // An explicit multi-tick hold remains one uninterrupted key press.
    const previous=steps.at(-1)
    if(!fps&&ticks===1&&previous?.duration===1&&previous.bits===packFree(mask)&&[16,32,64].includes(mask)){
      steps.push({bits:packFree(0),duration:1,fps:{}})
      duration++
    }
    steps.push({duration:ticks,bits:packFree(mask),fps:{
      forward:+held('up')-+held('down'),right:+held('right')-+held('left'),
      fire:held('fire'),reload:held('reload'),jump:held('jump'),use:held('use'),
    }})
    duration+=ticks
  }
  if(steps.length&&steps.length<=32&&duration<=maxScenarioTicks)return steps
}

// The reviewer can only describe ordinary player inputs. No evaluation of
// provider text, mutation of game internals, or reliance on a claimed result.
export function playScenarios(project:CreativeProject,tests:Scenario[]){
  let work=0
  const results:Trial[]=[]
  // Two tests from each of the two earlier review passes can need replay.
  for(const test of tests.slice(0,4)){
    const steps=parse(test.actions,!project.format)
    const trial:Trial={test,ticks:0,result:'invalid',outcome:'No valid input sequence',won:false}
    results.push(trial)
    if(!steps)continue
    if(work>=maxWork){trial.result='budget';trial.outcome='Simulation budget reached';continue}
    try{
      const program=project.format?createFree(project):undefined
      const fps=program?undefined:createCreative(project)
      const state=program?.state??fps!.state
      let wrongStep=false,lastScoreTick=0
      let lastStage=program?.currentStage()??1
      for(const step of steps){
        for(let n=0;n<step.duration&&state.status==='running'&&work<maxWork;n++){
          const before=state.score
          if(program){
            work+=program.step(step.bits)
            const stage=program.currentStage()
            if(stage!==lastStage){
              if((trial.stages?.length??0)<16)(trial.stages??=[lastStage]).push(stage)
              lastStage=stage
            }
          }
          else{fps!.step(step.fps);work+=700}
          trial.ticks=state.tick
          if(state.score!==before){
            lastScoreTick=state.tick
            if(test.perGate!==undefined&&state.score-before!==test.perGate)wrongStep=true
          }
          const sound=program?.takeCue()
          if((before!==state.score||sound)&&(trial.events?.length??0)<12)
            (trial.events??=[]).push({tick:state.tick,score:state.score,...(sound?{sound}:{})})
          // Exercise input-dependent rendering too, especially the last
          // click of a puzzle or frame of a win. Never send a canvas or tape.
          if(program&&(n===0||state.tick%15===0||n===step.duration-1||state.status!=='running')){
            const frame=program.frame()
            work+=program.drawCost()+frame.commands.length*12
          }
        }
        if(state.status!=='running'||work>=maxWork)break
      }
      trial.status=state.status
      trial.finalPoints=state.score
      trial.won=state.status==='won'
      trial.outcome=state.status+', score '+state.score+' after '+state.tick+' ticks'
      if(trial.stages)trial.outcome+=' · stages '+trial.stages.join(' → ')
      if(work>=maxWork&&state.status==='running'){trial.result='budget';trial.outcome+=' (simulation budget reached)';continue}
      const matches=test.expect==='score'?state.score===test.score:test.expect==='minimum'?state.score>=test.score:state.status===test.expect
      const correctScore=test.finalScore===undefined||state.score===test.finalScore
      const correctTime=test.atTick===undefined||state.tick===test.atTick
      const correctGates=test.perGate===undefined||(!wrongStep&&lastScoreTick===state.tick)
      if(!correctGates)trial.outcome+=' (score events at ticks '+(trial.events??[]).map(e=>e.tick+'='+e.score).join(', ')+')'
      trial.result=test.expect==='observe'?'observed':matches&&correctScore&&correctTime&&correctGates?'matched':'miss'
    }catch{
      trial.result='error'
      trial.outcome='Runtime or drawing error near tick '+trial.ticks
    }
  }
  return results
}

// A reviewer may guess when an unattended game ends. Only a new reviewer
// prediction can use this evidence. Creator checks, inherited assertions,
// and the real survival, victory and mechanic gates are independent.
export function compareIdleLoss(trial:Trial,sample:Trial|undefined,brief:string):Trial{
  const {test}=trial
  if(!sample||sample.result!=='observed'||sample.status!=='lost'||sample.ticks<=trial.ticks||
    sample.test.actions!=='wait 600'||trial.result!=='miss'||trial.status!=='running'||
    test.expect!=='lost'||test.atTick!==undefined||test.finalScore!==undefined||test.perGate!==undefined||
    !/^wait(?: +\d+)?$/i.test(test.actions.trim()))return trial
  // Fail closed on timing, numeric or prescribed inputs. Ignore dimension tags.
  const words=normalize(brief+' '+test.name).replace(/\b[23]d\b/g,'')
  if(/\d|\b(?:ticks?|frames?|cadre|seconds?|secs?|minutes?|mins?|secund\w*|minut\w*|deadline|exact\w*|within|before|after|dupa|inainte|asteapta|wait|idle|fara comenzi|without input)\b/.test(words))return trial
  return {...sample,test:{...test,actions:'wait '+sample.ticks},result:'matched',
    outcome:trial.outcome+'. Continued without input: '+sample.outcome}
}

// A short opening probe is poor evidence for a racing game. Sample a
// sustained drive and, where available, a drive with Space held. Both
// start from spawn and share one bounded simulation budget. A collision
// or loss on either route is evidence for review, never a required win.
export function sampleDrives(project:CreativeProject){
  if(project.format!=='3d')return []
  const keys=['up']
  if(project.scripts.some(s=>/\bi\.a\b/.test(s.source)))keys.push('up+a')
  return playScenarios(project,keys.map(key=>({
    name:'Drive with '+key,actions:key+' '+maxScenarioTicks,expect:'observe',score:0,
  })))
}

// The reviewer may guess that e.g. Up for 90 ticks reaches the finish.
// If the creator gave no timing constraint and the *identical held input*
// actually wins later, preserve both observations and mark the guessed
// timing unverified. Never substitute a different route or override a loss,
// runtime error, score assertion, explicit target or previously failed test.
export function checkDriveTime(trial:Trial,drives:Trial[],brief:string):Trial{
  if(!drives.length||trial.result!=='miss'||trial.test.expect!=='won'||trial.status!=='running'||
    trial.test.atTick!==undefined||trial.test.finalScore!==undefined||trial.test.perGate!==undefined)return trial
  const instructions=normalize(brief+'\n'+trial.test.name)
  if(/\b(?:ticks?|frames?|seconds?|secs?|minutes?|mins?|milliseconds?|secund\w*|minut\w*|cadre|exact\w*|within|deadline|maxim\w*|cel mult|at most|developer)\b|\d\s*(?:ms|s|m)\b|\d:\d/.test(instructions))return trial
  const steps=parse(trial.test.actions,false)
  if(steps?.length!==1)return trial
  const longer=drives.find(t=>{
    const held=parse(t.test.actions,false)
    return t.result==='observed'&&t.won&&t.ticks>trial.ticks&&held?.length===1&&held[0].bits===steps[0].bits
  })
  return longer?{...trial,result:'observed',outcome:trial.outcome+'. Same controls held longer: '+longer.outcome}:trial
}
