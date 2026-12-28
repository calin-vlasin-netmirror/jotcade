import { checkProject, projectFiles } from './project'
import type { CreativeProject } from './types'

function checked(value:unknown) {
  const [issue]=checkProject(value)
  if (issue) throw new Error(issue)
  return value as CreativeProject
}

function parse(source:string):unknown {
  try {return JSON.parse(source)}
  catch {throw new Error('Invalid JSON. Check quotes, commas and brackets.')}
}

export const sourceLimit = 256 * 1024
export const projectFormat=(project:CreativeProject)=>project.format?.toUpperCase() ?? 'FPS'
export function importProject(source:string) {
  if (source.length>sourceLimit) throw new Error('Choose a Jotcade project up to 256 KB.')
  return checked(parse(source))
}

export function changeFile(project:CreativeProject,path:string,content:string):CreativeProject {
  const file=projectFiles(project).find(item=>item.path===path)
  if (!file || file.content===content) throw new Error('Choose a project file and make a change.')
  if (content.length>sourceLimit) throw new Error('File too large.')
  if (path==='design.md') return checked({...project,memory:content})
  if (path==='game.json') {
    const meta=parse(content)
    if(!meta || typeof meta!=='object' || Array.isArray(meta)) throw new Error('Expected a project manifest.')
    const {title,objective,...rest}=meta as Record<string,unknown>
    if(Object.keys(rest).length!==(project.format ? 4 : 3)+Number(!!project.environments)+Number(!!project.audio)+Number(!!project.studio)+Number(!!project.keyboard) ||
        JSON.stringify(rest.keyboard)!==JSON.stringify(project.keyboard) ||
        JSON.stringify(rest.studio)!==JSON.stringify(project.studio) ||
        rest.audio!==project.audio ||
        JSON.stringify(rest.environments)!==JSON.stringify(project.environments) ||
        rest.version!==project.version || rest.format!==project.format ||
        JSON.stringify(rest.scenes)!==JSON.stringify(project.scenes.map(s=>s.id)) ||
        JSON.stringify(rest.scripts)!==JSON.stringify(project.scripts.map(s=>s.id))) {
      throw new Error('Only the project title and objective can change in game.json.')
    }
    return checked({...project,title,objective})
  }
  if(path.startsWith('scripts/')) {
    const scripts=project.scripts.map(script=>
      'scripts/'+script.id+(project.format?'.js':'.jot')===path ? {...script,source:content} : script)
    return checked({...project,scripts})
  }
  const scene=parse(content)
  if(!scene || typeof scene!=='object' || !('id' in scene) || typeof scene.id!=='string' ||
    'scenes/'+scene.id+'.json'!==path) throw new Error('Keep the original scene ID.')
  return checked({...project,scenes:project.scenes.map(old=>old.id===scene.id ? scene : old)})
}

export function downloadProject(project:CreativeProject) {
  // Never include account, chat, release or other game data in the export.
  const blob=new Blob([JSON.stringify(project)],{type:'application/json'})
  const url=URL.createObjectURL(blob)
  const link=document.createElement('a')
  link.href=url
  link.download=(project.title.replace(/[^a-z0-9_-]+/ig,'-').slice(0,60)||'creative')+'.jotcade.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
