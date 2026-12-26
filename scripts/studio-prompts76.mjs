// Independent first-attempt cohort. Interleave difficulty so a service
// interruption cannot preferentially select only the easier half.
import {regular76} from './studio-regular76.mjs'
import {complex76} from './studio-complex76.mjs'
import {matrix as previous} from './studio-prompts.mjs'
import assert from 'node:assert/strict'

const prompts=new Set(Object.values(previous).map(x=>x.prompt.trim().toLowerCase()))
const titles=new Set()
export const matrix={}
for(const cohort of [regular76,complex76]){
  const all=Object.values(cohort)
  assert.equal(all.length,50)
  assert.equal(all.filter(g=>g.format==='3d').length,25)
  assert.equal(all.filter(g=>g.language==='ro').length,25)
}
for(let n=1;n<=50;n++)for(const [type,cohort] of [['regular',regular76],['complex',complex76]]){
  const key=type+'-'+String(n).padStart(2,'0')
  const g=cohort[key]
  assert(g&&['ro','en'].includes(g.language)&&['2d','3d'].includes(g.format),key)
  assert(typeof g.title==='string'&&g.title.trim()&&!titles.has(g.title.toLowerCase()),key+' title')
  titles.add(g.title.toLowerCase())
  const prompt=g.prompt.trim().toLowerCase()
  assert(!prompts.has(prompt)&&prompt.length>60&&g.prompt.length<=2400,key+' repeated or invalid prompt')
  prompts.add(prompt)
  assert.equal(g.tests.length,4,key)
  assert.equal(new Set(g.tests.map(t=>t[0])).size,4,key+' duplicate test')
  assert.equal(g.tests.at(-1)[1],'won',key+' missing win')
  assert(g.tests.some(t=>t[1]!=='won'),key+' missing control case')
  for(const [actions,status,score] of g.tests){
    assert(typeof actions==='string'&&actions.length&&actions.split(';').length<=16,key+' actions')
    assert(['running','won','lost'].includes(status)&&Number.isSafeInteger(score),key+' invalid target')
  }
  matrix[key]=g
}
