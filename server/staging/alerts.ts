// Emails the owner when something needs a person. The schedule collects what is
// wrong every hour, and each problem is mailed at most once a day until it ends.
import type {R2Bucket,SqlStorage} from '@cloudflare/workers-types'
import type {BackupRecord} from './backup'
import type {Mail} from './email'
import {policy,summary} from './usage'
import {reviewQueue} from './releases'
import {emailAddress} from './identity'
import {coinProblems} from './coinLedger'

export const alertURL='https://studio.internal/internal/alerts'
export const incidentURL='https://studio.internal/internal/incident'
const hour=3600000,day=24*hour
export type Problem={key:string;text:string}
/** What only the site Worker can see: its own checks and the copy in the other bucket. */
export type Outside={services?:string;backup?:Pick<BackupRecord,'at'|'failed'|'drill'>|null}

/** `first` is the private ALERT_EMAIL setting. The admin page can change the address later. */
export function initAlerts(db:SqlStorage,first?:string){
  db.exec('CREATE TABLE IF NOT EXISTS alert_settings(id INTEGER PRIMARY KEY CHECK(id=1),email TEXT)')
  db.exec('CREATE TABLE IF NOT EXISTS alert_state(problem TEXT PRIMARY KEY,seen INTEGER NOT NULL,sent INTEGER NOT NULL)')
  db.exec('CREATE TABLE IF NOT EXISTS incidents(hour INTEGER NOT NULL,place TEXT NOT NULL,error TEXT NOT NULL,hits INTEGER NOT NULL,PRIMARY KEY(hour,place,error))')
  const email=emailAddress(first)
  if(email)db.exec('INSERT OR IGNORE INTO alert_settings VALUES(1,?)',email)
}
/** The saved address, or the owner's own verified one. An empty saved address means off. */
export function alertAddress(db:SqlStorage){
  const saved=db.exec<{email:string|null}>('SELECT email FROM alert_settings WHERE id=1').toArray()[0]
  if(saved)return saved.email
  return db.exec<{email:string}>('SELECT i.email FROM owner_account o JOIN identities i ON i.username=o.username').toArray()[0]?.email??null
}
export const setAlertAddress=(db:SqlStorage,email:string|null)=>
  db.exec('INSERT INTO alert_settings VALUES(1,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email',email)

/** The kind of page and the kind of error. No names, addresses, ids or content. */
export const placeOf=(path:string)=>{
  const parts=path.split('/').filter(Boolean).slice(0,path.startsWith('/api/')?3:1)
  return '/'+parts.map(p=>/^[a-z-]{1,20}$/.test(p)?p:'*').join('/')
}
/** What the site Worker notes when a public page waits too long for the store. */
export const slowStore={place:'store',error:'Slow answer'}
export const errorOf=(error:unknown)=>error instanceof Error?
  (error.name+': '+error.message).replace(/["'`][^"'`]*["'`]|\S*@\S*|[\w-]*\d[\w-]*/g,'*').slice(0,120):'Unknown error'
export function recordIncident(db:SqlStorage,place:unknown,error:unknown,now:number){
  if(typeof place!=='string'||typeof error!=='string'||place.length>80||error.length>120)return
  db.exec('DELETE FROM incidents WHERE hour<?',Math.floor((now-7*day)/hour))
  // One broken page cannot fill the table.
  if(db.exec<{n:number}>('SELECT count(*) n FROM incidents').one().n>=2000)return
  db.exec('INSERT INTO incidents VALUES(?,?,?,1) ON CONFLICT(hour,place,error) DO UPDATE SET hits=hits+1',Math.floor(now/hour),place,error)
}
export const recentIncidents=(db:SqlStorage,now:number)=>db.exec<{place:string;error:string;hits:number;last:number}>(
  `SELECT place,error,sum(hits) hits,max(hour)*3600000 last FROM incidents WHERE hour>=? GROUP BY place,error ORDER BY hits DESC LIMIT 20`,
  Math.floor((now-day)/hour)).toArray()

const count=(db:SqlStorage,sql:string,...values:(string|number)[])=>db.exec<{n:number}>('SELECT count(*) n FROM '+sql,...values).one().n
const plural=(n:number,one:string,many:string)=>n+' '+(n===1?one:many)
const hoursAgo=(at:number,now:number)=>plural(Math.floor((now-at)/hour),'hour','hours')
export function problems(db:SqlStorage,outside:Outside,now:number):Problem[]{
  const found:Problem[]=[],add=(key:string,text:string)=>found.push({key,text})
  if(outside.services)add('services','A scheduled check failed: '+outside.services)
  const since=Math.floor(now/hour)-1,hits=(rule:string)=>db.exec<{hits:number|null}>('SELECT sum(hits) hits FROM incidents WHERE hour>=? AND place'+rule,since,slowStore.place).one().hits??0
  const errors=hits('<>?'),slow=hits('=?')
  if(slow>=5)add('slow','The database answered slowly in '+slow+' different minutes of the last two hours, so players had to wait. docs/scale-26.md says what to do.')
  if(errors>=5){
    const worst=recentIncidents(db,now).find(row=>row.place!==slowStore.place)!
    add('errors',plural(errors,'request','requests')+' failed on the server in the last two hours. Most often: '+worst.place+' ('+worst.error+').')
  }
  const calls=db.exec<{n:number;failed:number}>(`SELECT count(*) n,count(*) FILTER(WHERE success=0) failed FROM ai_usage
    WHERE finished>=?`,now-3*hour).one()
  if(calls.failed>=4&&calls.failed/calls.n>=.4)add('ai-failures',calls.failed+' of '+calls.n+' AI requests failed in the last three hours. Creators get their coins back.')
  const held=count(db,'ai_usage WHERE held>0 AND started<?',now-hour)
  if(held)add('ai-held',plural(held,'AI request has','AI requests have')+' waited more than an hour for a final cost. Check them under AI & Usage.')
  const limits=policy(db),used=summary(db,now)
  for(const [name,label,limit] of [['today','Today',limits.dailyMicros],['month','This month',limits.monthlyMicros]] as const){
    const period=used[name],spent=period.costMicros+period.heldMicros
    if(limit>0&&spent>=.8*limit){
      const full=spent>=limit
      add('budget-'+name+(full?'-full':''),label+' AI has used $'+(spent/1e6).toFixed(2)+' of the $'+(limit/1e6).toFixed(2)+' budget.'+(full?' New builds stop until the budget is raised or the period ends.':''))
    }
  }
  const refunds=count(db,"connect_refund_requests WHERE state='pending' AND created<?",now-hour)
  if(refunds)add('refunds',plural(refunds,'refund has','refunds have')+' been pending for more than an hour.')
  found.push(...coinProblems(db,now))
  const {backup}=outside
  if(backup===null)add('backup','There is no copy of the data yet.')
  else if(backup){
    if(now-backup.at>31*hour)add('backup','The last copy of the data is '+hoursAgo(backup.at,now)+' old.'+(backup.failed?' Reason: '+backup.failed.problem:''))
    if(backup.drill&&!backup.drill.ok)add('rehearsal','The last restore rehearsal failed: '+(backup.drill.problem??'unknown reason'))
  }
  const waiting=reviewQueue(db)
  if(waiting.length)add('approvals',plural(waiting.length,'game waits','games wait')+' for your approval. The oldest came '+hoursAgo(Math.min(...waiting.map(w=>w.created)),now)+' ago.')
  const reports=count(db,"game_issues WHERE resolved IS NULL AND topic IN ('fraud','safety')")
  if(reports)add('reports',plural(reports,'safety or fraud report is','safety or fraud reports are')+' open.')
  return found
}
/** What to mail now. Call `alertSent` only after the email left. */
export function alertsDue(db:SqlStorage,outside:Outside,now:number):{to:string|null;mail?:Mail;keys?:string[]}{
  const active=problems(db,outside,now)
  for(const {key} of active)db.exec('INSERT INTO alert_state VALUES(?,?,0) ON CONFLICT(problem) DO UPDATE SET seen=excluded.seen',key,now)
  // A problem that comes and goes counts as one until it stayed away for a while.
  db.exec('DELETE FROM alert_state WHERE seen<?',now-6*hour)
  const to=alertAddress(db)
  const due=new Set(db.exec<{problem:string}>('SELECT problem FROM alert_state WHERE seen=? AND sent<=?',now,now-day+hour/2).toArray().map(r=>r.problem))
  const news=active.filter(p=>due.has(p.key))
  return to&&news.length?{to,mail:{kind:'alert',to,lines:news.map(p=>p.text)},keys:news.map(p=>p.key)}:{to}
}
export const alertSent=(db:SqlStorage,keys:string[],now:number)=>
  keys.forEach(key=>db.exec('UPDATE alert_state SET sent=? WHERE problem=?',now,key))

type Env={STUDIO:{getByName(name:string):{fetch(request:Request):Promise<Response>}};ART_BUCKET?:R2Bucket}
/** Hourly, from the schedule. The address is also kept outside the database, for the day the database is what broke. */
export async function runAlerts(env:Env,store:string,outside:Outside,send:(mail:Mail)=>Promise<void>,now=Date.now()){
  const key='ops/'+store+'/alerts.json',studio=env.STUDIO.getByName(store)
  const post=async(body:object)=>{
    const response=await studio.fetch(new Request(alertURL,{method:'POST',body:JSON.stringify(body)}))
    if(!response.ok)throw Error('Alerts answered '+response.status)
    return await response.json() as ReturnType<typeof alertsDue>
  }
  const known=await env.ART_BUCKET?.get(key).then(o=>o?.json<{to:string|null;down?:number}>()).catch(()=>undefined)
  let due
  try{due=await post({outside})}catch(e){
    if(known?.to&&now-(known.down??0)>6*hour){
      await send({kind:'alert',to:known.to,lines:['The database of the site does not answer. Nobody can sign in, save or publish. ('+errorOf(e)+')',
        ...(outside.services?['A scheduled check failed: '+outside.services]:[])]})
      await env.ART_BUCKET?.put(key,JSON.stringify({to:known.to,down:now}))
    }
    throw e
  }
  if(known?.to!==due.to||known?.down)await env.ART_BUCKET?.put(key,JSON.stringify({to:due.to}))
  if(due.mail&&due.keys){
    await send(due.mail)
    await post({sent:due.keys})
  }
  return due.keys?.length??0
}
