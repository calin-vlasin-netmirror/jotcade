import {authorChecks} from '../../src/creative/authorChecks'
import {runInteractions} from '../../src/creative/interactions'
import {readBrief} from '../../src/creative/brief'
import {editViolation} from '../../src/director/editScope'
import {isDesignMemory,isGameDesign,type DesignMemory,type GameDesign} from '../../src/director/types'
import type {WorldSpec} from '../../src/game2d/rules'
import {readComposition} from '../creativeComposition'
import {directionPatch} from '../director/directionPatch'
import type {Candidate} from './cloudTasks'

// The original files are already owner-checked and pinned to the current
// revision by the queue. No planner, generation request or model verdict
// participates in this narrow correction.
export function directionEdit(base:WorldSpec,prompt:string,requests:(string|undefined)[],memory?:DesignMemory){
  const prior=base.creative
  if(!prior?.format||prior.studio||prior.keyboard?.horizontal==='letters')return
  const patch=directionPatch(prior,prompt)
  if(!patch)return
  const {project,file,revisedTests,before,after}=patch
  if(editViolation(prompt,prior,project))return
  const contracts=new Set([prompt,readBrief(prior.memory).brief,...requests])
  const checks=[]
  for(const source of contracts){
    if(!source)continue
    const plan=authorChecks(source)
    if(plan.error||plan.format&&plan.format!==prior.format)return
    checks.push(...plan.tests)
  }
  // Never reinterpret a creator's explicit playback, even if an inferred
  // position assertion was proved wrong. Decline an unbounded history.
  if(checks.length>8)return
  const results=runInteractions(project,[...(readComposition(project)?.tests??[]),...checks])
  if(!results.every(t=>t.passed))return
  const label='Correct left and right movement'
  const design:GameDesign={title:prior.title,format:prior.format,concept:prior.objective,controls:'Left / Right',
    goal:prior.objective,art:'Preserve the scene and camera.',audio:'Preserve existing audio.',constraints:[],
    roles:[{role:'gameplay',brief:label},{role:'qa',brief:'Replay both directions against idle in the browser.'}],
    steps:[{title:label,prompt,acceptance:'Left moves left and Right moves right relative to the playfield. Keep all other controls and game rules.',
      check:'controls',roles:['gameplay','qa']}]}
  const proof='Left and Right move in the requested directions relative to the playfield.'
  const nextMemory:DesignMemory={...memory,title:prior.title,format:prior.format,objective:prior.objective,
    decisions:[proof,...(memory?.decisions??[]).filter(d=>d!==proof)].slice(0,16),mechanics:memory?.mechanics??[],verified:[proof]}
  if(!isGameDesign(design)||!isDesignMemory(nextMemory))return
  const description=[before,after].map(rows=>rows.map(r=>r.left.toFixed(1)+' / '+r.right.toFixed(1)+' px at tick '+r.tick).join(', ')).join(' → ')
  const candidate:Candidate={config:{...base,creative:project},memory:nextMemory,repaired:false,
    responseProbe:{actions:'left 9',tick:9},
    playtest:{status:'passed',runs:6+results.length,ticks:54+results.reduce((sum,t)=>sum+t.ticks,0),won:false,repaired:false,
      checks:[{origin:'proof',requirement:'Direction vs idle',status:'matched',evidence:description},
        {origin:'proof',requirement:'Scope',status:'matched',evidence:'Only horizontal inputs in '+file+' changed. Rechecked '+results.length+' saved conditions. Revised '+revisedTests+' inferred direction checks.'}]}}
  return {design,candidate,file,revisedTests}
}
