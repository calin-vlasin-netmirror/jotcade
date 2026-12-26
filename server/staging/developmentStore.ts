import type {SqlStorage} from '@cloudflare/workers-types'
import {freshPlan,validPlan,type Development} from '../../src/development/plan'

export function initDevelopment(db:SqlStorage){
  db.exec('CREATE TABLE IF NOT EXISTS developer_docs(project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE, doc TEXT NOT NULL)')
}
// Owner and current draft version are resolved in games(), inside the account transaction.
function load(db:SqlStorage,id:string,version:number){
  const row=db.exec<{doc:string}>('SELECT doc FROM developer_docs WHERE project=?',id).toArray()[0]
  return row?JSON.parse(row.doc) as Development:freshPlan(version)
}
export function checkpointPlan(db:SqlStorage,id:string,next:number,value:unknown){
  if(value===undefined)return
  if(!validPlan(value)||value.version!==next||!value.steps.some(t=>t.version===next))
    return Response.json({error:'Invalid Developer checkpoint.'},{status:400})
  if(value.revision!==(next===1?0:load(db,id,next-1).revision))
    return Response.json({error:'Your plan changed in another tab. Reopen Developer.'},{status:409})
}
export function developmentStore(db:SqlStorage,id:string,version:number,body?:unknown){
  const current=load(db,id,version)
  if(body===undefined)return Response.json(current)
  if(!validPlan(body))return Response.json({error:'Check the brief and each step before saving.'},{status:400})
  if(version!==body.version||current.revision!==body.revision)
    return Response.json({error:'The game or plan changed. Reopen Developer on the latest draft.'},{status:409})
  const doc={...body,revision:current.revision+1}
  db.exec('INSERT INTO developer_docs(project,doc) VALUES(?,?) ON CONFLICT(project) DO UPDATE SET doc=excluded.doc',id,JSON.stringify(doc))
  return Response.json(doc)
}
