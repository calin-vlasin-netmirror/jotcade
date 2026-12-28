import {cleanSpec,type KitSpec} from './index'

// Carries the chosen options through login into a new private project. The
// options stay in this tab and are validated again before anything is saved.
const key='jotcade.kit'
export const kitStart='/studio?kit=1'
export function sendToStudio(spec:KitSpec){
  try{sessionStorage.setItem(key,JSON.stringify(spec))}catch{return false}
  location.assign(kitStart)
  return true
}
export function takeKit():KitSpec|undefined{
  try{
    const saved=sessionStorage.getItem(key)
    sessionStorage.removeItem(key)
    return saved?cleanSpec(JSON.parse(saved)):undefined
  }catch{return}
}
export function keepKit(spec:KitSpec){try{sessionStorage.setItem(key,JSON.stringify(spec))}catch{/* The error message stays visible. */}}
