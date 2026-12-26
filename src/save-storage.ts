import type {PlaySave} from './progress'

export type LocalCopy = {save:PlaySave; pending:boolean}
const prefix = 'jotcade.run.'
let db:Promise<IDBDatabase>|undefined
function database() {
  if(!db)db=new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('jotcade-progress',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('saves')
    request.onsuccess=()=>resolve(request.result)
    request.onerror=request.onblocked=()=>reject(new Error('Storage unavailable'))
  })
  return db
}
function journal(key:string) {
  try{return localStorage.getItem(prefix+key)}catch{return null}
}

export async function readCopy(key:string):Promise<LocalCopy|null> {
  const cached=journal(key)
  if(cached) {
    try{return JSON.parse(cached)}catch{ /* Recover from IndexedDB. */ }
  }
  try{
    const repo=await database()
    return await new Promise<LocalCopy|null>((resolve,reject)=>{
      const request=repo.transaction('saves').objectStore('saves').get(key)
      request.onsuccess=()=>resolve(request.result??null)
      request.onerror=()=>reject()
    })
  }catch{return null}
}

// Pause, tab close and navigation may not allow an IndexedDB transaction
// to finish. Journal the small input tape synchronously before every commit.
export async function writeCopy(key:string,copy:LocalCopy) {
  const data=JSON.stringify(copy)
  let fallback=false
  try{ localStorage.setItem(prefix+key,data);fallback=true }catch{ /* storage is optional */ }
  try{
    const repo=await database()
    await new Promise<void>((resolve,reject)=>{
      const tx=repo.transaction('saves','readwrite')
      tx.oncomplete=()=>resolve()
      tx.onerror=tx.onabort=()=>reject()
      tx.objectStore('saves').put(copy,key)
    })
    try{if(journal(key)===data)localStorage.removeItem(prefix+key)}catch{ /* already committed */ }
    return true
  }catch{return fallback}
}

export function lastRules(slot:string, compatibility:string) {
  try{
    const key='jotcade.rules.'+slot
    const previous=localStorage.getItem(key)
    return !!previous && previous!==compatibility
  }catch{return false}
}
export function markRules(slot:string, compatibility:string) {
  try{localStorage.setItem('jotcade.rules.'+slot,compatibility)}catch{ /* optional hint */ }
}
