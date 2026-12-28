import {parse,type AnyNode} from 'acorn'
import type {CreativeProject} from '../../src/creative/types'
import {checkProject} from '../../src/creative/project'
import {runInteractions,type Interaction} from '../../src/creative/interactions'
import {readComposition,storeRetest} from '../creativeComposition'
import {directionCorrection,directionSamples,type DirectionSample} from './controlRegression'

const directionWords=new Set([
  'please can you the they are have your my it them is work not do when i press pressing go goes move moves should',
  'to and but in player bear character direction directions control controls movement arrow arrows key keys left right',
  'reversed inverted swapped backwards wrong way opposite fix correct repair restore',
  'te rog sa imi mi poti ai le e este sunt nu mai merg functioneaza cand apas dau pe se duce merge misca la in spre',
  'trebuie mearga miste iar si dar ursul personajul jucatorul directiile directia tastele tasta sageti sagetile sageata',
  'sagetilor comenzile controalele miscarea problema stanga dreapta invers inverse inversa inversat inversate inversata',
  'dos gresit gresite gresita opusa corecteaza repara rezolva remediaza indreapta',
].join(' ').split(' '))
const preserveWords=new Set([
  'the rest unchanged as it is all of other everything else game my existing controls and or',
  'restul jocului jocul neschimbat tot totul celelalte ceva altceva la fel si sau de pe space boost burst ul',
  'coioti coiotii coyotes coyote urmarirea obstacolele obstacles finish finalul viteza',
].join(' ').split(' '))

// Only short, single-purpose corrections can take this route. Requests with
// additional work, new bindings or unknown qualifiers go to ordinary editing.
export function directionPatchRequest(prompt:string){
  if(prompt.length>640||!directionCorrection(prompt))return false
  const request=prompt.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim()
  if(/[^a-z /,.!?'-]/.test(request)||/\b(?:nu (?:repara|corecta|rezolva|remedia)|do not|not (?:fix|repair|correct))\b/.test(request))return false
  const [correction,...preserve]=request.split(/\b(?:keep|preserve|leave|without changing|pastreaza|fara sa (?:schimbi|schimbe|modifici)|nu (?:schimba|modifica))\b/)
  const allowed=(part:string,words:Set<string>)=>part.split(/[^a-z]+/).every(word=>!word||words.has(word))
  return directionCorrection(correction)&&allowed(correction,directionWords)&&preserve.every(part=>allowed(part,preserveWords))
}

const opposite=new Map([['left','right'],['right','left'],['pressLeft','pressRight'],['pressRight','pressLeft']])

// Rewrite exactly one pair of actual input reads. No string matching inside
// method names, test metadata, literals or comments. Reject ambiguous handlers.
function swapped(project:CreativeProject){
  const reads:{index:number;name:string;start:number;end:number}[]=[]
  for(const [index,file] of project.scripts.entries()){
    const tree=parse(file.source,{ecmaVersion:2022,allowReturnOutsideFunction:true})
    function visit(n:AnyNode){
      if(n.type==='MemberExpression'&&n.object.type==='Identifier'&&n.object.name==='i'&&
        !n.computed&&n.property.type==='Identifier'&&opposite.has(n.property.name)){
        const {name,start,end}=n.property
        reads.push({index,name,start,end})
      }
      for(const child of Object.values(n)){
        if(Array.isArray(child)){
          for(const item of child)if(item?.type)visit(item)
        }else if(child?.type)visit(child)
      }
    }
    visit(tree)
  }
  if(reads.length!==2)return
  const [a,b]=reads
  if(a.index===0||a.index===2||a.index!==b.index||a.name!==opposite.get(b.name))return
  const scripts=project.scripts.map(file=>({...file}))
  const file=scripts[a.index]
  for(const {name,start,end} of reads.sort((x,y)=>y.start-x.start))
    file.source=file.source.slice(0,start)+opposite.get(name)+file.source.slice(end)
  return {file:file.id,project:{...project,scripts}}
}

// The generated position assertion may encode the bug. Only a strict
// directional inequality around a neutral point can be superseded. Keep the
// key, duration and threshold. Require independent opposite and idle checks.
// Authored creator checks are a separate contract and never edited here.
function revise(test:Interaction,project:CreativeProject):Interaction|undefined{
  const match=/^(left|right)( +\d+)?$/i.exec(test.actions)
  if(!match||!/^s\.(?:\w+\.)*(?:(?:hero|player|avatar|pos|actor|char|world|target)?_?x|lane(?:target)?)$/i.test(test.field)||
      test.op!=='lt'&&test.op!=='gt')return
  const reverse=(match[1].toLowerCase()==='left'?'right':'left')+(match[2]??'')
  const idle='wait'+(match[2]??'')
  const replacement:Interaction={...test,op:test.op==='lt'?'gt':'lt'}
  const [held,other,neutral]=runInteractions(project,[replacement,{...test,actions:reverse},{...test,actions:idle,op:'eq'}])
  if(held.passed&&other.passed&&neutral.passed)return replacement
}

export type DirectionPatch={
  project:CreativeProject;file:string;revisedTests:number;before:DirectionSample[];after:DirectionSample[]
}

export function directionPatch(project:CreativeProject,prompt:string):DirectionPatch|undefined{
  if(!project.format||project.keyboard?.horizontal==='letters'||!directionPatchRequest(prompt))return
  try{
    const patch=swapped(project)
    if(!patch)return
    const before=directionSamples(project)
    if(!before?.every(s=>s.left>0&&s.right<0))return
    const next=patch.project
    const after=directionSamples(next)
    if(!after?.every((s,i)=>s.left<0&&s.right>0&&s.tracking===before[i].tracking&&
      s.left===before[i].right&&s.right===before[i].left))return
    const original=readComposition(project)
    let revisedTests=0
    if(original){
      const {tests}=original
      const revised=runInteractions(next,tests)
      const previous=runInteractions(project,tests)
      const checks:Interaction[]=[]
      for(const [i,test] of tests.entries()){
        if(!previous[i].passed)return
        if(revised[i].passed){checks.push(test);continue}
        const replacement=revise(test,next)
        if(!replacement)return
        checks.push(replacement)
        revisedTests++
      }
      if(revisedTests){
        storeRetest(next,checks)
        if(!runInteractions(next,checks).every(r=>r.passed))return
      }
    }else if(project.scripts[1].source.includes('@jotcade-composition'))return
    if(checkProject(next).length)return
    return {...patch,revisedTests,before,after}
  }catch{/* Leave invalid or unsupported projects on the existing edit path. */}
}
