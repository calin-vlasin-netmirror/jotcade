import type {SqlStorage} from '@cloudflare/workers-types'
import {validDirectorDoc,type DirectorDoc} from '../../src/gameDirector'

// Private notes live beside the project, never in a public or remixable revision.
export function initDirector(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS director_docs(
    project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE, doc TEXT NOT NULL)`)
}
// Call only after resolving the owner and version with editSnapshot or privateProject.
export function directorDoc(db:SqlStorage,id:string):DirectorDoc|undefined{
  const value=db.exec<{doc:string}>('SELECT doc FROM director_docs WHERE project=?',id).toArray()[0]
  if(value)return JSON.parse(value.doc)
}
export function directorStore(db:SqlStorage,id:string,version:number,body?:unknown){
  const current=directorDoc(db,id)??{version,revision:0,brief:'',steps:[]}
  if(body===undefined)return Response.json(current)
  if(!validDirectorDoc(body))return Response.json({error:'Check the design brief and plan. Use plain text only.'},{status:400})
  if(version!==body.version||body.revision!==current.revision)
    return Response.json({error:'Your game or design plan changed. Reopen Director on the latest draft.'},{status:409})
  const doc={...body,brief:body.brief.trim(),revision:current.revision+1}
  db.exec('INSERT INTO director_docs(project,doc) VALUES(?,?) ON CONFLICT(project) DO UPDATE SET doc=excluded.doc',id,JSON.stringify(doc))
  return Response.json(doc)
}
