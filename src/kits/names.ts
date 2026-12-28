import type {KitId} from './types'
// Mirrors the full list for pages that must not load every game.
export const formatNames:[KitId,string][]=[['catch','Catch'],['swap','Match three'],['quiz','Quiz'],['lanes','Lane dash'],['memory','Pairs'],
  ['stack','Stack tower'],['glide','Glide'],['bricks','Brick breaker'],['pop','Quick tap'],['snake','Long trail']]

/** Format of a saved project, read from its first line without loading the format code. */
export function formatOf(project?:{scripts:{source:string}[]}){
  const id=/^\/\/ @jotcade-kit \{"kit":"([a-z]{1,12})"/.exec(project?.scripts[0]?.source??'')?.[1]
  return formatNames.find(([name])=>name===id)?.[0]
}
