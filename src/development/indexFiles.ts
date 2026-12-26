import {tokenizer} from 'acorn'
import type {ScriptFile} from '../creative/types'

export function indexFiles(files:ScriptFile[]){
  const rows=files.map(({id,source})=>{
    const defines=new Set<string>(),calls=new Set<string>(),fields=new Set<string>()
    let prior='',second=''
    // Tokenization ignores strings/comments. The game's compiler remains the authority.
    for(const token of tokenizer(source,{ecmaVersion:2022})){
      const name=token.type.label==='name'?source.slice(token.start,token.end):token.type.label
      if(prior==='function')defines.add(name)
      if(name==='('&&second!=='function')calls.add(prior)
      if(second==='s'&&prior==='.')fields.add(name)
      second=prior;prior=name
    }
    return {id,defines:[...defines],calls,fields:[...fields]}
  })
  return rows.map(({id,defines,calls,fields})=>({id,defines,fields,
    needs:rows.filter(r=>r.id!==id&&r.defines.some(d=>calls.has(d))).map(r=>r.id)}))
}

export function fileFocus(files:ScriptFile[],intent:string){
  const index=indexFiles(files)
  const words=new Set(intent.toLowerCase().match(/[a-z][a-z0-9_]*/g))
  const direct=index.filter(r=>[r.id,...r.defines,...r.fields].some(k=>words.has(k.toLowerCase())))
  const related=new Set(direct.flatMap(r=>[...r.needs,...index.filter(v=>v.needs.includes(r.id)).map(v=>v.id)]))
  const weight=(id:string)=>words.has(id)?0:direct.some(f=>f.id===id)?1:related.has(id)?2:3
  return {index,weight}
}
export function compactIndex(files:ScriptFile[]){
  return indexFiles(files).map(r=>({...r,fields:r.fields.slice(0,16),defines:r.defines.slice(0,20)}))
}
