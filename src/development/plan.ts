import {parseTest} from './testSyntax'
export type Task={prompt:string;test:string;review?:string;version?:number;evidence?:string}
export type Development={version:number;revision:number;brief:string;steps:Task[]}
export const briefLimit=1200
const buildHeader='Developer build. Brief'
const buildStep='Implement only this step. Preserve other work.'
const buildTest='Pass via gameplay (30 Hz, held input)'
// A Developer step is only a candidate until the local simulator and the
// versioned checkpoint both accept it. Recognize the exact envelope, including
// already issued requests, without treating ordinary mentions as plan steps.
export function isDeveloperBuild(prompt:string) {
  return typeof prompt==='string' && prompt.startsWith(buildHeader+'\n') && prompt.includes('\n'+buildStep+'\n') && prompt.includes('\n'+buildTest+'\n')
}
export const emptyTask=():Task=>({prompt:'',test:''})
export const freshPlan=(version:number,brief=''):Development=>({version,revision:0,brief,steps:[]})
export function validPlan(value:unknown):value is Development {
  const positive=(n:number)=>Number.isSafeInteger(n)&&n>=0
  const plain=(s:string,n:number)=>typeof s==='string'&&s.length<=n&&!/[\u0000-\u0008\u000b-\u001f]/.test(s)
  const doc=value as Development
  let previous=0,pending=false
  return !!doc&&typeof doc==='object'&&Object.keys(doc).every(k=>['brief','revision','steps','version'].includes(k))&&
    positive(doc.version)&&doc.version>0&&positive(doc.revision)&&plain(doc.brief,briefLimit)&&
    Array.isArray(doc.steps)&&doc.steps.length<=8&&doc.steps.every(t=>{
      if(!t||typeof t!=='object'||Object.keys(t).some(k=>!['prompt','test','review','version','evidence'].includes(k))||
        t.review!==undefined&&(!plain(t.review,180)||!t.review.trim())||
        !plain(t.prompt,700)||!t.prompt.trim()||!plain(t.test,180))return false
      if(t.version===undefined){pending=true;return t.evidence===undefined}
      if(pending||!positive(t.version)||t.version<=previous||t.version>doc.version||!plain(t.evidence!,360))return false
      previous=t.version
      return true
    })
}
export function resetFrom(steps:Task[],from:number){
  return steps.map((t,index)=>index<from?t:{prompt:t.prompt,test:t.test,...(t.review?{review:t.review}:{})})
}

// Only AI plan output is normalized automatically. Saved plans do not record
// authorship, so the editor offers this migration as an explicit action there.
export function visualReview(test:string){
  const split=/^(duo\s+)?draw\s*:\s*(.+)$/iu.exec(test.trim())
  if(!split)return
  const review=split[2].trim()
  // Never discard a condition, a second test or an executable input tape.
  if(review.length>180||!/\p{L}{3}/u.test(review)||/[|:;=<>]/.test(review)||!checkProblem(review)||
    /(?:^|\s)(?:idle|left|right|up|down|a|b|c|click)\s+\d/i.test(review))return
  const duo=!!split[1]
  const when=/(?:after|dup[ăa])\s+(\d+)\s*(?:ticks?|frames?|cadre)\b/iu.exec(review)
  if(when&&(+when[1]<1||+when[1]>300))return
  const ticks=when&&+when[1]>1?(duo?'idle/idle ':'idle ')+Number(when[1])+': ':''
  const result={test:(duo?'duo ':'')+ticks+'draw',review}
  parseTest(result.test)
  return result
}
export function checkProblem(test:string){
  if(test.trim()==='?')return 'The plan omitted this test. Enter a measurable outcome.'
  try{parseTest(test);return ''}
  catch(e){return (e as Error).message}
}
export function parsePlan(text:string):Task[]{
  const lines=text.replace(/\r/g,'').replace(/^[ \t]*(?:\*\*)?\d+[.)]\s+/gm,'• ').split('\n')
  const bullets=lines.filter(l=>/^\s*[-•*]\s+/.test(l))
  const rows=bullets.length?bullets:lines.filter(l=>l.includes('|'))
  const tasks=rows.map(l=>{
    const [goal,...checks]=l.replace(/^\s*[-•*]\s+/,'').replace(/\*\*/g,'').split('|')
    // A blank user-authored test means draw. Missing model output instead
    // remains invalid and editable, including after resuming a saved plan.
    const test=checks.join('|').trim().replace(/^`([^`]+)`$/,'$1').trim()
      .replace(/≥/g,'>=').replace(/≤/g,'<=').replace(/‹/g,'<').replace(/›/g,'>')
    // Recognize explanatory AI prose, without changing meaningful checks.
    const check=visualReview(test)??{test:/^(?:duo\s+)?draw\.?$/i.test(test)?test.toLowerCase().replace(/\.$/,''):test||'?'}
    return {prompt:goal.trim(),...check}
  })
  if(!tasks.length||tasks.length>8||tasks.some(t=>!t.prompt||t.prompt.length>700||t.test.length>180))
    throw Error('The plan needs editing. Split your brief into smaller goals or add steps by hand.')
  return tasks
}
export const planningPrompt=(brief:string)=>[
  'Developer plan. Split the brief into 2–5 chronological, independently buildable steps. Keep every explicit constraint.',
  'One numbered line per step, no headings. End each line with | and one deterministic test that will still pass after later steps.',
  'Step one must be playable. For an opening scene end the line with | draw exactly. Keep all scene descriptions before |. Never add prose after a test. Never invent internal state fields.',
  'Each test starts fresh. Without input it runs for one tick. Use idle 60: running to check continued play.',
  'Use a score or win check only with an input sequence that can reach it within 300 ticks at 30 ticks per second.',
  'Hold left/right/up/down/a/b/c/idle for 1–300 ticks. Examples include right 60: score >= 1 and right 90, a 1: win.',
  'For Custom Duo use duo draw or paired inputs such as duo idle/right 30: p2 >= 1.',
  brief,
].join('\n')
// A failed build may only be retried against a corrected test for its own
// pending step. Lock every other input, including previous test evidence.
export function stepKey(current:{id:string;version:number}|undefined,thread:string,format:string,doc:Development,index:number){
  const steps=doc.steps.map((s,i)=>i===index?{...s,test:''}:s)
  return JSON.stringify([thread,current?.id,current?.version,format,index,{...doc,steps}])
}
export function buildPrompt(doc:Development,index:number){
  const step=doc.steps[index]
  const test=step.test.trim()||'draw'
  const prompt=[buildHeader,doc.brief,
    buildStep,step.prompt,
    ...(step.review?['Visual goal to review',step.review]:[]),
    buildTest,test].join('\n')
  // Keep the full brief, task and current test. Fit whole prior checks in the
  // remaining turn budget. The simulator still runs every check before saving.
  const prior=new Set(doc.steps.slice(0,index).map(s=>s.test.trim()||'draw'))
  prior.delete(test)
  let context=''
  for(const check of prior){
    const next=(context||'\nKeep passing these tests')+'\n'+check
    if(prompt.length+next.length<=2400)context=next
  }
  return prompt+context
}
