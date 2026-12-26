import type { GameConfig } from './catalog'
import type { ManagedProject, TrashedProject } from './projects'

type Item = ManagedProject | TrashedProject
type Filters = { query:string; visibility:string; format:string; sort:string }
const titles = new Intl.Collator(undefined,{sensitivity:'base',numeric:true})
export const formats = {
  '2d':'2D', '3d':'3D', runner:'Runner', fps:'FPS', moba:'MOBA', creative:'Creative',
}
type Format = keyof typeof formats

// A format filter can be broad (3D) or narrow (FPS). Both should find a maze.
export function projectFormat(config:GameConfig):{label:string; matches:Format[]} {
  if(!('kind' in config))return {label:'2D Runner',matches:['2d','runner']}
  if(config.arena)return {label:'3D MOBA',matches:['3d','moba']}
  if(config.creative){
    if(!config.creative.format)return {label:'3D Creative FPS',matches:['3d','creative','fps']}
    return {label:'Creative '+config.creative.format.toUpperCase(),matches:[config.creative.format,'creative']}
  }
  if(config.scene3d?.maze)return {label:'3D Maze FPS',matches:['3d','fps']}
  if(config.scene3d)return {label:'3D Platformer',matches:['3d']}
  return {label:config.stages?'2D Platformer':'2D Game',matches:['2d']}
}

function canonical(s:string){
  return s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
}
const changed=(item:Item)=>'updated' in item?item.updated:item.trashedAt
export function pendingRelease(game:ManagedProject){
  return !!game.live&&game.live.version!==game.version
}
export function browseProjects(items:Item[],filters:Filters){
  const term=canonical(filters.query)
  const parts=term.split(' ')
  const {format,visibility,sort}=filters
  return items.filter(item=>{
    let text=item.title
    if('config' in item){
      const kind=projectFormat(item.config)
      if(format!=='all'&&!kind.matches.some(f=>f===format))return false
      if(visibility==='pending'?!pendingRelease(item):visibility!=='all'&&(item.live?.visibility??'draft')!==visibility)return false
      text+=' '+kind.label
    }
    if(!term)return text.includes(filters.query.trim())
    const normal=canonical(text)
    return parts.every(p=>normal.includes(p))
  }).sort((a,b)=>{
    const first=sort==='title'?titles.compare(a.title,b.title):sort==='plays'?b.plays-a.plays:
      sort==='expiring'&&'expiresAt' in a&&'expiresAt' in b?a.expiresAt-b.expiresAt:0
    return first||changed(b)-changed(a)||a.id.localeCompare(b.id)
  })
}
