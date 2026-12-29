import list from './list.json'
import {isLibraryKind,type LibraryGroup} from './names'
import {unpack,type ModelData} from './format'

export type LibraryEntry={file:string;group:LibraryGroup;by:string;box:number[];paint?:number;poses?:string[]}
/** Everything the library knows about a model without its file. */
export const library=list as Record<string,LibraryEntry>
export const modelFile=(kind:string)=>'/models/'+library[kind].file+'.jcm'

const loaded=new Map<string,ModelData>(),loading=new Map<string,Promise<boolean>>(),missed=new Map<string,number>()
const waiting=new Set<()=>void>()
/** Files that travel inside a one-file game. */
const packed=new Map<string,string>()
export function packModels(files:Record<string,string>){for(const [kind,text] of Object.entries(files))if(isLibraryKind(kind))packed.set(kind,text)}

async function fetchModel(kind:string){
  const text=packed.get(kind)
  if(text)return Uint8Array.from(atob(text),c=>c.charCodeAt(0)).buffer
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),12000)
  try{
    const response=await fetch(modelFile(kind),{signal:abort.signal})
    if(!response.ok)throw Error('Model '+response.status)
    return await response.arrayBuffer()
  }finally{clearTimeout(timer)}
}
/** Resolves to true when the model is ready. A lost connection may be tried again after a while. */
export function loadModel(kind:string):Promise<boolean>{
  if(loaded.has(kind))return Promise.resolve(true)
  if(!isLibraryKind(kind)||Date.now()-(missed.get(kind)??-Infinity)<15000)return Promise.resolve(false)
  const running=loading.get(kind)
  if(running)return running
  const task=fetchModel(kind).then(unpack).then(data=>{loaded.set(kind,data);return true},()=>{missed.set(kind,Date.now());return false})
    .finally(()=>{loading.delete(kind);for(const notify of [...waiting])notify()})
  loading.set(kind,task)
  return task
}
export const readyModel=(kind:string)=>loaded.get(kind)
/** Waits for the named models, but never holds a game back for longer than the limit. */
export async function loadModels(kinds:Iterable<string>,limit=6000){
  const wanted=[...kinds].filter(kind=>isLibraryKind(kind)&&!loaded.has(kind))
  if(!wanted.length)return
  let timer:ReturnType<typeof setTimeout>|undefined
  await Promise.race([Promise.all(wanted.map(loadModel)),new Promise(done=>{timer=setTimeout(done,limit)})])
  clearTimeout(timer)
}
export function onModels(notify:()=>void){waiting.add(notify);return ()=>{waiting.delete(notify)}}
