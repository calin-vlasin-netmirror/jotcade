import type { SqlStorage } from '@cloudflare/workers-types'
import type { Deployment } from './deployment'
import type { Release } from '../../src/releases'

type Row = {
  seq:number
  target:Deployment['target']
  date:string
  changes:string
  build_time:string|null
  ref:string|null
}
export function initAppReleases(db:SqlStorage) {
  db.exec('CREATE TABLE IF NOT EXISTS app_release_log ('+
    'seq INTEGER PRIMARY KEY, target TEXT NOT NULL, deployment TEXT NOT NULL, '+
    'date TEXT NOT NULL, changes TEXT NOT NULL, build_time TEXT, ref TEXT UNIQUE, '+
    'areas TEXT NOT NULL, UNIQUE(target,deployment))')
  db.exec('CREATE INDEX IF NOT EXISTS app_release_target ON app_release_log(target,seq DESC)')
  db.exec('INSERT OR IGNORE INTO app_release_log(seq,target,deployment,date,changes,build_time,areas) '+
    'VALUES(0,?,?,?,?,?,?)','site','baseline','2026-12-23T17:14:06.000Z',
    JSON.stringify(['The bottom corner shows the environment, app version and build time.',
      'Studio offers web research with linked sources and editable suggestions for game ideas.']),
    '2026-12-23 17:14:06','{}')
}

function notesFor(entry:Deployment, previous?:string) {
  if(entry.notes.length)return entry.notes
  const name=entry.target==='ai'?'AI service':'site'
  if(!previous || previous==='{}' || !Object.keys(entry.areas).length)
    return ['Deployed a new version of the '+name+'. No additional notes were provided.']
  const before:Record<string,string>=JSON.parse(previous)
  const areas=[...new Set([...Object.keys(entry.areas),...Object.keys(before)])]
    .filter(key=>entry.areas[key]!==before[key]).sort()
  if(!areas.length)return ['Redeployed the '+name+'. The tracked application files are unchanged.']
  return areas.map(area=>'Updated '+area+'.')
}

// Run in the store's synchronous transaction. A rollout may serve the old
// and new Workers concurrently, or receive many simultaneous first visits.
export function appHistory(db:SqlStorage, active:Deployment[]) {
  for(const entry of active.slice().sort((a,b)=>a.date.localeCompare(b.date))){
    const previous=db.exec<{date:string;areas:string}>('SELECT date,areas FROM app_release_log '+
      'WHERE target=? AND seq>0 ORDER BY seq DESC LIMIT 1',entry.target).toArray()[0]
    if(previous && previous.date>entry.date)continue
    if(db.exec('SELECT 1 FROM app_release_log WHERE target=? AND deployment=?',entry.target,entry.id).toArray().length)continue
    // Cloudflare can carry a previous variable over to a new Worker revision.
    // Do not repeat that revision's announcement or confirmation token.
    const inherited=!!entry.ref && db.exec('SELECT 1 FROM app_release_log WHERE ref=?',entry.ref).toArray().length>0
    const changes=inherited?['Redeployed the '+(entry.target==='site'?'site':'AI service')+' with the existing build.']:
      notesFor(entry,previous?.areas)
    db.exec('INSERT INTO app_release_log(target,deployment,date,changes,build_time,ref,areas) VALUES(?,?,?,?,?,?,?)',
      entry.target,entry.id,entry.date,JSON.stringify(changes),entry.buildTime??null,
      inherited?null:entry.ref??null,JSON.stringify(entry.areas))
  }
  const releases=db.exec<Row>('SELECT seq,target,date,changes,build_time,ref FROM app_release_log ORDER BY seq DESC LIMIT 100')
    .toArray().map(({seq,target,date,changes,build_time,ref}):Release & {ref?:string}=>({
      version:'0.1.'+seq,target,date,changes:JSON.parse(changes),
      ...(build_time?{buildTime:build_time}:{}),...(ref?{ref}:{}),
    }))
  return Response.json({releases})
}
