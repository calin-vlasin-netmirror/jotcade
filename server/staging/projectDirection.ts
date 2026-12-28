import type {SqlStorage} from '@cloudflare/workers-types'
import type {DesignMemory} from '../../src/director/types'
import {durableNotes} from '../../src/studioFlow'

// Private creator intent and verified design evidence have different lifetimes.
// Even if the first playable version is still awaiting QA, the next edit should
// know what the creator described. Never promote an old request to a test.
export function initProjectDirection(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS project_direction(
    project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    version INTEGER NOT NULL, data TEXT NOT NULL)`)
}

/** Only called after editSnapshot or a successful owner-checked save. */
export function projectRequests(db:SqlStorage,id:string):string[]|undefined{
  const row=db.exec<{data:string}>(`SELECT d.data FROM project_direction d JOIN projects p ON p.id=d.project
    WHERE d.project=? AND d.version<=p.version`,id).toArray()[0]
  if(row)return JSON.parse(row.data)
}

function excerpt(text:string,limit:number){
  const line=text.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069\s]+/gu,' ').trim()
  return line.length<=limit?line:line.slice(0,limit-1).replace(/[\uD800-\uDBFF]$/,'')+'…'
}

export function recordDirection(db:SqlStorage,id:string,version:number,request:string){
  const history=projectRequests(db,id)??[]
  const next=excerpt(request,360)
  // A single build may save a preview, repairs and multiple milestones.
  if(!next||history.at(-1)===next)return
  history.push(next)
  // Retain the founding brief even after the build jobs expire.
  if(history.length>4)history.splice(1,history.length-4)
  db.exec('INSERT OR REPLACE INTO project_direction(project,version,data) VALUES(?,?,?)',id,version,JSON.stringify(history))
}

// checkChatSave has checked the cursor in this same transaction. Only collect
// the accepted user request. A private revision prompt can be unrelated.
export function rememberAcceptedTurn(db:SqlStorage,id:string,version:number){
  const turn=db.exec<{prompt:string}>(`SELECT prompt FROM studio_turns WHERE thread=?
    AND action='build' AND version IS ? ORDER BY position DESC LIMIT 1`,id,version-1||null).toArray()[0]
  if(turn)recordDirection(db,id,version,turn.prompt)
}

export function projectNotes(manual:string|undefined,memory?:DesignMemory,priorRequests?:string[]){
  const lines=manual?.trim()?[manual.trim()]:[]
  if(priorRequests?.length){
    // Newest edit first after the original idea. A long manual brief always wins.
    for(const text of [priorRequests[0],...priorRequests.slice(1).reverse()]){
      const entry='Earlier request · '+excerpt(text,220)
      if([...lines,entry].join('\n').length<=900)lines.push(entry)
    }
  }
  return durableNotes(lines.join('\n'),memory)
}
