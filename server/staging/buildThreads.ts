import type {SqlStorage} from '@cloudflare/workers-types'
import {checkChatSave,prepareChat,readChat,recordDraftTurn,validChat} from './chat'
import {forgetRecovery} from './buildRecovery'

// An untitled chat has a client UUID. The server still chooses the project
// UUID. Keep the original URL usable after the first checkpoint, including
// when the tab was closed during generation. Never infer a project from
// account-wide build history or a title match.
export function initBuildThreads(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS studio_build_threads(
    origin TEXT PRIMARY KEY,
    thread TEXT UNIQUE NOT NULL REFERENCES studio_chats(id) ON UPDATE CASCADE ON DELETE CASCADE,
    job TEXT REFERENCES cloud_builds(id) ON DELETE SET NULL)`)
}

const changed=()=>Response.json({error:'This conversation has changed. Reopen the latest draft before continuing.'},{status:409})

export function readBuildChat(db:SqlStorage,owner:string,id:string,unlimited:boolean){
  const link=db.exec<{thread:string;job:string|null}>(`SELECT t.thread,b.id AS job FROM studio_build_threads t
    JOIN studio_chats c ON c.id=t.thread
    LEFT JOIN cloud_builds b ON b.id=t.job AND b.owner=c.owner AND b.status!='cancelled'
    WHERE (t.origin=? OR t.thread=?) AND c.owner=?`,id,id,owner).toArray()[0]
  return readChat(db,owner,link?.thread??id,unlimited,link?.job??undefined)
}

// Reads follow the original URL, but writes must always name the current
// project and revision. A second tab may still have the empty chat's cursor.
export function checkQuickChat(db:SqlStorage,owner:string,thread:string){
  if(db.exec('SELECT 1 FROM studio_build_threads WHERE origin=? AND thread<>?',thread,thread).toArray().length)
    return changed()
  if(db.exec(`SELECT 1 FROM cloud_builds WHERE owner=? AND status='running'
    AND (project=? OR id=(SELECT job FROM studio_build_threads WHERE thread=?))`,owner,thread,thread).toArray().length)
    return Response.json({error:'Wait for this build to finish before changing the game.'},{status:409})
}

// moveChat already verified ownership and moved every existing turn.
export function linkQuickChat(db:SqlStorage,origin:string,id:string){
  db.exec(`INSERT INTO studio_build_threads(origin,thread) VALUES(?,?)
    ON CONFLICT(thread) DO UPDATE SET job=NULL`,origin,id)
}

export function checkBuildChat(db:SqlStorage,owner:string,body:Record<string,unknown>){
  const {chatThread:thread,chatCursor:after,projectId}=body
  if(thread===undefined&&after===undefined)return // existing non-chat clients
  const chat={thread,after,action:'build'}
  if(!validChat(chat))return changed()
  const prior=db.exec<{thread:string}>('SELECT thread FROM studio_build_threads WHERE origin=?',chat.thread).toArray()[0]
  if(prior&&prior.thread!==thread)return changed()
  const check=prepareChat(db,owner,chat,projectId,true,true)
  if(check instanceof Response)return check
  return checkChatSave(db,owner,chat.thread)??chat.thread
}

export function linkBuildChat(db:SqlStorage,owner:string,thread:string,jobId:string){
  db.exec("INSERT OR IGNORE INTO studio_chats(id,owner,request) VALUES(?,?,'')",thread,owner)
  db.exec(`INSERT INTO studio_build_threads(origin,thread,job) VALUES(?,?,?)
    ON CONFLICT(thread) DO UPDATE SET job=excluded.job`,thread,thread,jobId)
}

// Also checked before spending on a resumed job. A superseded, unbound
// build must never create a second game from an already-bound conversation.
export function ownsBuildThread(db:SqlStorage,owner:string,thread:string,id:string){
  return !!db.exec(`SELECT 1 FROM studio_build_threads t JOIN studio_chats c ON c.id=t.thread
    WHERE t.thread=? AND c.owner=? AND t.job=?`,thread,owner,id).toArray().length
}

export function commitBuildChat(db:SqlStorage,owner:string,thread:string,id:string,prompt:string,version:number){
  forgetRecovery(db,owner,thread)
  if(thread!==id)db.exec('UPDATE studio_chats SET id=? WHERE owner=? AND id=?',id,owner,thread)
  recordDraftTurn(db,id,prompt,version)
}
