import { suggestsMaze3D } from './game3d/intent'

type Mode = 'world' | 'runner' | '3d'
export function openStudio(idea:string,mode?:Mode,creative=true) {
  try {
    sessionStorage.setItem('jotcade.studio.idea',idea.trim())
  } catch {
    return false
  }
  // Explicit Auto prevents a previous Studio tab preference from taking over a new idea.
  const format = mode==='3d' ? (suggestsMaze3D(idea)?'fps':'3d') : mode ? '2d' : 'auto'
  location.assign(creative
    ? '/studio?mode=creative&format='+format
    : mode==='3d'?'/studio?mode=3d':mode==='world'?'/studio?mode=2d':'/studio')
  return true
}
