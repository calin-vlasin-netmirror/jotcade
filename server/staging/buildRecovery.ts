import type {SqlStorage} from '@cloudflare/workers-types'
import {productionBuild} from '../deploymentTarget'
import {readPlaytest} from '../../src/studioChat'
import {isDeveloperBuild} from '../../src/development/plan'

export const recoveryKiB=160
const lifetime=2*60*60*1000
const maxPending=3
const fits=(text:string)=>text.length<=recoveryKiB*1024 && new TextEncoder().encode(text).length<=recoveryKiB*1024

// Called only on the private generator's successful, validated build result.
// Keep metadata out of the buffer except for a sanitized playtest and Runner art.
export function recoveryPayload({config,art,playtest}:Record<string,unknown>) {
  if(productionBuild)return
  try{
    if(art!==undefined && art!==null && !(typeof art==='number' && Number.isInteger(art) && art>=0 && art<4))return
    const report=readPlaytest(playtest)
    const payload={config,art,playtest:report}
    if(fits(JSON.stringify(payload)))return payload
    if(report && fits(JSON.stringify({config,art})))return {config,art}
  }catch{ /* Optional backup must never prevent accounting for the build. */ }
}

export function initRecovery(db:SqlStorage) {
  if(productionBuild)return
  try{
    db.exec(`CREATE TABLE IF NOT EXISTS studio_recovery(
      thread TEXT PRIMARY KEY REFERENCES studio_chats(id) ON UPDATE CASCADE ON DELETE CASCADE,
      owner TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
      session TEXT NOT NULL REFERENCES sessions(token) ON DELETE CASCADE,
      request TEXT NOT NULL COLLATE NOCASE, position INTEGER NOT NULL, version INTEGER,
      expires INTEGER NOT NULL, payload TEXT NOT NULL)`)
    db.exec('CREATE INDEX IF NOT EXISTS recovery_by_owner ON studio_recovery(owner,expires)')
    db.exec('CREATE INDEX IF NOT EXISTS recovery_by_session ON studio_recovery(session)')
    db.exec('CREATE INDEX IF NOT EXISTS recovery_expiry ON studio_recovery(expires)')
  }catch{ /* A missing buffer degrades to the existing transcript and billing. */ }
}

// finishChat has verified ownership, request, current cursor and base revision.
// This runs inside its settlement transaction. The private receipt is never a public input.
export function saveRecovery(db:SqlStorage, owner:string, session:string, request:string, thread:string,
  position:number, version:number|undefined, value:unknown, now:number) {
  if(productionBuild || !value || typeof value!=='object' || !('config' in value))return false
  try{
    const payload=JSON.stringify(value)
    if(!fits(payload))return false
    db.exec(`INSERT OR REPLACE INTO studio_recovery(thread,owner,session,request,position,version,expires,payload)
      VALUES(?,?,?,?,?,?,?,?)`,thread,owner,session,request,position,version??null,now+lifetime,payload)
    db.exec(`DELETE FROM studio_recovery WHERE thread IN (SELECT thread FROM studio_recovery
      WHERE owner=? ORDER BY expires DESC,rowid DESC LIMIT -1 OFFSET ?)`,owner,maxPending)
    return true
  }catch{ return false }
}

// Never advertise an obsolete answer, even if a cleanup was delayed. A new
// claim invalidates the previous build before the provider returns a result.
const current=` FROM studio_recovery r
  JOIN studio_chats c ON c.id=r.thread AND c.owner=r.owner AND c.request=r.request
  JOIN ai_usage a ON a.id=r.request AND a.username=r.owner AND a.success=1
  JOIN sessions s ON s.token=r.session AND s.username=r.owner
  JOIN studio_turns t ON t.thread=r.thread AND t.position=r.position-2 AND t.action='build' AND t.version IS r.version
  LEFT JOIN projects p ON p.id=r.thread LEFT JOIN project_lifecycle l ON l.project=p.id
  WHERE r.owner=? AND r.expires>? AND s.expires>? AND p.version IS r.version
  AND (p.id IS NULL OR p.owner=r.owner) AND l.trashed_at IS NULL
  AND NOT EXISTS(SELECT 1 FROM studio_turns next WHERE next.thread=r.thread AND next.position>=r.position)`

export function readRecovery(db:SqlStorage,owner:string,thread:string,position:number,version:number|undefined,now:number){
  if(productionBuild)return
  try{
    if(position===0 && version===undefined){
      // A pending Developer step from a previous Worker version must not
      // displace an ordinary unsaved game or bypass its local acceptance test.
      const row=db.exec<{thread:string;prompt:string}>('SELECT r.thread,t.prompt'+current+
        ' AND r.version IS NULL AND r.thread<>? ORDER BY r.expires DESC,r.rowid DESC LIMIT ?',owner,now,now,thread,maxPending)
        .toArray().find(row=>!isDeveloperBuild(row.prompt))
      if(row)return {resumeThread:row.thread}
    }else if(position>0){
      const row=db.exec<{expires:number;payload:string;prompt:string}>('SELECT r.expires,r.payload,t.prompt'+current+
        ' AND r.thread=? AND r.position=? AND r.version IS ?',owner,now,now,thread,position,version??null).toArray()[0]
      if(row&&!isDeveloperBuild(row.prompt)){
        const {config,art,playtest}=JSON.parse(row.payload)
        return {recovery:{position,version,expires:row.expires,config,art,playtest}}
      }
    }
  }catch{ /* A backup must not block access to the transcript. */ }
}

export function forgetRecovery(db:SqlStorage,owner:string,thread:string,position?:number){
  if(productionBuild)return false
  try{
    return !!db.exec('DELETE FROM studio_recovery WHERE owner=? AND thread=?'+(position===undefined?'':' AND position=?'),
      owner,thread,...(position===undefined?[]:[position])).rowsWritten
  }catch{ return false }
}

export function pruneChangedRecoveries(db:SqlStorage,owner:string) {
  if(productionBuild)return
  try{
    db.exec(`DELETE FROM studio_recovery WHERE owner=? AND
      (version IS NOT (SELECT version FROM projects WHERE id=thread)
      OR EXISTS(SELECT 1 FROM project_lifecycle WHERE project=thread AND trashed_at IS NOT NULL))`,owner)
  }catch{ /* Reads independently check the project version and trash state. */ }
}

export function nextRecoveryExpiry(db:SqlStorage) {
  if(productionBuild)return null
  try{return db.exec<{next:number|null}>('SELECT min(expires) AS next FROM studio_recovery').one().next}
  catch{return null}
}

export function purgeExpiredRecoveries(db:SqlStorage,now:number){
  if(productionBuild)return
  try{db.exec('DELETE FROM studio_recovery WHERE expires<=?',now)}
  catch{ /* Expired entries are also filtered at read time. */ }
}
