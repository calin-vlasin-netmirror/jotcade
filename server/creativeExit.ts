import type {CreativeProject} from '../src/creative/types'
import {createCreative} from '../src/creative/physics'
import {checkProject} from '../src/creative/project'

// Hidden bodies never receive touch or use events. Only repair a proven
// dead end, and only when an unambiguous trigger sets the required flag.
export function checkExit(project:CreativeProject):{error:string;fixed?:never}|{fixed:CreativeProject;error?:never}|undefined{
  if(project.format||project.scenes.length!==1)return
  const state=createCreative(project).state
  const rules=project.scripts.flatMap((file,index)=>file.source.split('\n').flatMap((line,row)=>{
    const [head,tail]=line.trim().split('->')
    if(!tail||!head.startsWith('on '))return []
    return [{index,row,head:head.trim().replace(/\s+/g,' '),
      actions:tail.split(';').map(a=>a.trim().replace(/\s+/g,' ')).filter(Boolean)}]
  }))
  const wins=rules.filter(r=>r.actions.includes('win'))
  if(wins.length!==1)return
  const match=wins[0].head.match(/^on (?:touch|use) (\w+)(?: if (.*))?$/)
  if(!match)return
  const [,id,condition]=match
  const exit=state.entities.find(e=>e.kind==='exit'&&e.id===id)
  if(!exit||exit.visible||rules.some(r=>r.actions.includes('show '+id)||r.actions.includes('spawn '+id)))return
  const failure={error:'The only winning trigger requires hidden exit '+id+'. Show it after its prerequisite. Hidden objects cannot receive player input.'}
  const guard=condition?.match(/^(\w+)\s*==\s*(\d+)$/)
  if(!guard||!Number(guard[2]))return failure
  const setters=rules.filter(r=>r.actions.includes('set '+guard[1]+' '+guard[2]))
  if(setters.length!==1||!/^on (?:touch|use|kill|shoot) /.test(setters[0].head))return failure
  if(rules.some(r=>r.actions.includes('destroy '+id)||(r.head!=='on start'&&r.actions.includes('hide '+id))))return failure
  const {index,row}=setters[0]
  const fixed=structuredClone(project)
  const lines=fixed.scripts[index].source.split('\n')
  lines[row]=lines[row].trimEnd().replace(/;$/,'')+'; show '+id
  fixed.scripts[index].source=lines.join('\n')
  if(checkProject(fixed).length)return failure
  return {fixed}
}
