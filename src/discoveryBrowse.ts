import type { Game } from './catalog'
import {creatorQuery} from './creatorBrowse'

export const views = {
  'All games':'', 'For you':'personal', Trending:'trending',
  'New releases':'new', Following:'following', 'Weekly jam':'jam',
} as const
export type BrowseView = keyof typeof views
export const filters = ['All','2D','3D','Arena','Community','Remixable'] as const
export type BrowseFilter = (typeof filters)[number]
export type BrowseState = { query:string; filter:BrowseFilter; order:'original'|'title'|'rating'; view:BrowseView }
export const allGames:BrowseState = {query:'',filter:'All',order:'original',view:'All games'}

export function readBrowse(search:string):BrowseState {
  const params=new URLSearchParams(search)
  const order=params.get('sort')
  const view=(Object.keys(views) as BrowseView[]).find(label=>views[label]===params.get('view'))
  return {
    query:(params.get('q')??'').slice(0,120),
    filter:filters.find(key=>key.toLowerCase()===params.get('filter'))??'All',
    order:order==='rating'||order==='title'?order:'original',
    view:creatorQuery(search)?'All games':view??'All games',
  }
}

// Keep creator pages, campaign links and anchors intact while narrowing a catalog.
export function browsePath(current:string,state:BrowseState) {
  const url=new URL(current)
  const creator=creatorQuery(url.search)
  if(creator)url.searchParams.set('creator',creator)
  else url.searchParams.delete('creator')
  const values={q:state.query,filter:state.filter==='All'?'':state.filter.toLowerCase(),
    sort:state.order==='original'?'':state.order,view:views[state.view]}
  for(const [key,value] of Object.entries(values)){
    if(value)url.searchParams.set(key,value)
    else url.searchParams.delete(key)
  }
  return url.pathname+url.search+url.hash
}

// Shared links never include referrers, unrelated parameters or private fragments.
export function sharedBrowsePath(origin:string,profile:string,state:BrowseState) {
  const url=new URL('/explore',origin)
  if(profile)url.searchParams.set('creator',profile)
  return browsePath(url.href,state)
}

function fold(value:string){
  return value.toLowerCase().normalize('NFD').replace(/\p{M}+/gu,'')
}

export function matchesSearch(query:string){
  const terms=fold(query).trim().split(/\s+/)
  return (...labels:(string|undefined)[])=>{
    const text=fold(labels.join(' '))
    return terms.every(term=>text.includes(term))
  }
}

export function gameFormat(game:Game) {
  const c=game.config
  if(!('kind' in c))return '2D'
  if(c.arena)return 'Arena'
  return c.scene3d||c.creative&&c.creative.format!=='2d'?'3D':'2D'
}

export function matchesFilter(filter:BrowseFilter,format:string,community:boolean,remixable:boolean) {
  return filter==='All'||filter===format||(filter==='3D'&&format==='Arena')||
    (filter==='Community'&&community)||(filter==='Remixable'&&remixable)
}
