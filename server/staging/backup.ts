import type {DurableObjectStorage,R2Bucket,R2Object,SqlStorage,SqlStorageValue} from '@cloudflare/workers-types'

// A daily copy of the Studio database and the images, in a bucket that no page
// or creator route can reach. Point-in-time markers (operations.ts) undo a bad
// change inside Cloudflare's history. This copy can fill an empty store.
export const backupURL='https://studio.internal/internal/backup'
const day=86400000
const keepDays=30
const keepAtLeast=3
const pageBytes=8*1024*1024
// Signing in again is safer than restoring old sessions, one-time links and counters.
const skipped=new Set(['sessions','player_sessions','owner_setup','owner_grants','email_actions','attempts','studio_recovery'])

type Bucket=Pick<R2Bucket,'get'|'put'|'list'|'delete'>
type Table={name:string;sql:string}
type Cursor={table:string;after:number}
type Page={next:Cursor|null;rows:Record<string,number>;schema?:{tables:Table[];extras:string[]};object:string}
export type Manifest={version:1;store:string;stamp:string;at:number;object:string;exact:boolean;tables:(Table&{rows:number})[];extras:string[]
  parts:{key:string;bytes:number;sha256:string}[]}
export type Drill={at:number;stamp:string;ok:boolean;rows:number;dropped:number;images:number;missing:number;games:number;ms:number;problem?:string}
export type BackupRecord={at:number;stamp:string;exact:boolean;tables:number;rows:number;bytes:number;images:number;copied:number;waiting:number;ms:number
  drill?:Drill;failed?:{at:number;problem:string}}

const quote=(name:string)=>'"'+name.replaceAll('"','""')+'"'
const hex=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
const sha256=async(bytes:ArrayBuffer)=>hex(await crypto.subtle.digest('SHA-256',bytes))
const pipe=(data:BodyInit,stream:CompressionStream|DecompressionStream)=>new Response(new Response(data).body!.pipeThrough(stream as never))
const encode=(value:SqlStorageValue)=>value instanceof ArrayBuffer?{b:Buffer.from(value).toString('base64')}:value
const decode=(value:unknown)=>(value&&typeof value==='object'?Uint8Array.from(Buffer.from((value as {b:string}).b,'base64')).buffer:value) as SqlStorageValue

/** Parents before children, so that a restore can check every reference as it goes. */
function schema(db:SqlStorage){
  const all=db.exec<{type:string;name:string;sql:string}>(`SELECT type,name,sql FROM sqlite_master WHERE sql IS NOT NULL
    AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' ORDER BY name`).toArray()
  const tables=new Map(all.filter(x=>x.type==='table').map(x=>[x.name,x.sql]))
  const sorted:Table[]=[],seen=new Set<string>()
  const visit=(name:string)=>{
    const sql=tables.get(name)
    if(!sql||seen.has(name))return
    seen.add(name)
    for(const [,parent] of sql.matchAll(/\bREFERENCES\s+["`[]?(\w+)/gi))visit(parent)
    sorted.push({name,sql})
  }
  for(const name of tables.keys())visit(name)
  return {tables:sorted,extras:[...all.filter(x=>x.type==='index'),...all.filter(x=>x.type==='trigger')].map(x=>x.sql)}
}
const columns=(db:SqlStorage,table:string)=>db.exec<{name:string;type:string;pk:number}>('PRAGMA table_info('+quote(table)+')').toArray()

/** Runs inside the store, in one synchronous step. A small database fits in one page and is an exact snapshot. */
export function backupPage(db:SqlStorage,object:string,cursor:Cursor|null,limit=pageBytes){
  const plan=schema(db),lines:string[]=[],rows:Record<string,number>={}
  let size=0,next:Cursor|null=null
  let index=cursor?plan.tables.findIndex(t=>t.name===cursor.table):0
  if(index<0)throw Error('Unknown backup table')
  for(;index<plan.tables.length&&!next;index++){
    const {name}=plan.tables[index]
    if(skipped.has(name))continue
    const cols=columns(db,name),keys=cols.filter(c=>c.pk)
    // An INTEGER PRIMARY KEY is the row number itself.
    const alias=keys.length===1&&keys[0].type.toUpperCase()==='INTEGER'
    lines.push(JSON.stringify({t:name,c:[...(alias?[]:['rowid']),...cols.map(c=>c.name)]}))
    const after=cursor?.table===name?cursor.after:Number.MIN_SAFE_INTEGER
    for(const row of db.exec('SELECT rowid,'+cols.map(c=>quote(c.name)).join(',')+' FROM '+quote(name)+' WHERE rowid>? ORDER BY rowid',after).raw()){
      const values=[...row] as SqlStorageValue[]
      const line=JSON.stringify((alias?values.slice(1):values).map(encode))
      lines.push(line)
      rows[name]=(rows[name]??0)+1
      size+=line.length
      if(size>=limit){next={table:name,after:Number(values[0])};break}
    }
  }
  const page:Page={next,rows,object,...(cursor?{}:{schema:plan})}
  return new Response(JSON.stringify(page)+'\n'+lines.join('\n'))
}
export function backupRequest(db:SqlStorage,object:string,url:string,limit?:number){
  const query=new URL(url).searchParams,table=query.get('table'),after=Number(query.get('after'))
  return backupPage(db,object,table?{table,after}:null,limit)
}

async function* objects(bucket:Bucket,prefix:string):AsyncGenerator<R2Object>{
  let cursor:string|undefined
  do{
    const page=await bucket.list({prefix,cursor})
    yield* page.objects
    cursor=page.truncated?page.cursor:undefined
  }while(cursor)
}

/** Images never change under one name, so only new ones are copied. One that a creator deleted stays 30 more days. */
export async function copyImages(from:Bucket,to:Bucket,now:number,most=3000){
  const kept=new Set<string>()
  for await(const o of objects(to,'art/'))kept.add(o.key)
  let images=0,copied=0,waiting=0
  const live=new Set<string>()
  for await(const o of objects(from,'art/')){
    images++
    live.add(o.key)
    if(kept.has(o.key))continue
    if(copied>=most){waiting++;continue}
    const file=await from.get(o.key)
    if(!file)continue
    await to.put(o.key,await file.arrayBuffer(),{httpMetadata:file.httpMetadata,...(file.checksums.md5?{md5:file.checksums.md5}:{})})
    copied++
  }
  const before=await (await to.get('gone.json'))?.json<Record<string,number>>()??{}
  const gone:Record<string,number>={},expired:string[]=[]
  for(const key of kept)if(!live.has(key)){
    const since=before[key]??now
    if(now-since>keepDays*day)expired.push(key)
    else gone[key]=since
  }
  for(let i=0;i<expired.length;i+=1000)await to.delete(expired.slice(i,i+1000))
  await to.put('gone.json',JSON.stringify(gone))
  return {images,copied,waiting}
}

const folder=(store:string,stamp='')=>'db/'+store+'/'+(stamp?stamp+'/':'')
export async function readManifest(bucket:Bucket,store:string,stamp:string){
  if(!/^\d{8}T\d{6}Z$/.test(stamp))throw Error('Invalid backup name')
  const m=await (await bucket.get(folder(store,stamp)+'manifest.json'))?.json<Manifest>()
  if(!m||m.version!==1||m.store!==store||m.stamp!==stamp)throw Error('Backup is missing or incomplete')
  return m
}

/** The manifest is written last. A folder without one is an interrupted copy and is never used. */
export async function copyDatabase(read:(url:string)=>Promise<Response>,bucket:Bucket,store:string,now:number){
  const stamp=new Date(now).toISOString().replace(/[-:]|\.\d+/g,''),at=folder(store,stamp)
  const parts:Manifest['parts']=[],rows:Record<string,number>={}
  let cursor:Cursor|null=null,plan:Page['schema'],object=''
  do{
    const answer:Response=await read(backupURL+(cursor?'?'+new URLSearchParams({table:cursor.table,after:String(cursor.after)}):''))
    if(!answer.ok)throw Error('The store did not answer the backup')
    const text=await answer.text(),end=text.indexOf('\n')
    const page=JSON.parse(text.slice(0,end)) as Page
    if(page.schema)plan=page.schema
    if(object&&object!==page.object)throw Error('The store changed during the backup')
    object=page.object
    for(const [name,n] of Object.entries(page.rows))rows[name]=(rows[name]??0)+n
    const bytes=await pipe(text.slice(end+1),new CompressionStream('gzip')).arrayBuffer()
    const part={key:at+'part-'+String(parts.length).padStart(4,'0')+'.jsonl.gz',bytes:bytes.byteLength,sha256:await sha256(bytes)}
    await bucket.put(part.key,bytes,{sha256:part.sha256})
    parts.push(part)
    cursor=page.next
  }while(cursor)
  if(!plan?.tables.length)throw Error('Empty schema')
  const manifest:Manifest={version:1,store,stamp,at:now,object,exact:parts.length===1,extras:plan.extras,parts,
    tables:plan.tables.map(t=>({...t,rows:rows[t.name]??0}))}
  await bucket.put(at+'manifest.json',JSON.stringify(manifest))
  return manifest
}

/** Deletes copies older than 30 days, but never the three newest complete ones. */
export async function pruneBackups(bucket:Bucket,store:string,now:number){
  const files=new Map<string,string[]>(),complete:string[]=[]
  for await(const {key} of objects(bucket,folder(store))){
    const [stamp,name]=key.slice(folder(store).length).split('/')
    files.set(stamp,[...files.get(stamp)??[],key])
    if(name==='manifest.json')complete.push(stamp)
  }
  const safe=new Set(complete.sort().slice(-keepAtLeast))
  const limit=new Date(now-keepDays*day).toISOString().replace(/[-:]|\.\d+/g,'')
  const old=[...files].filter(([stamp])=>stamp<limit&&!safe.has(stamp))
  for(const [,keys] of old)for(let i=0;i<keys.length;i+=1000)await bucket.delete(keys.slice(i,i+1000))
  return old.length
}

/**
 * Fills an empty database from a copy. Every part is checked against its digest.
 * A large copy is read in several steps, so a row may refer to one that was
 * deleted meanwhile. Such rows are left out and counted.
 */
export async function loadBackup(storage:DurableObjectStorage,bucket:Bucket,manifest:Manifest){
  const db=storage.sql
  if(schema(db).tables.length)throw Error('Restore needs an empty store')
  for(const {sql} of manifest.tables)db.exec(sql)
  type Row={sql:string;values:SqlStorageValue[]}
  const insert=(row:Row)=>db.exec(row.sql,...row.values)
  let late:Row[]=[]
  for(const part of manifest.parts){
    const bytes=await (await bucket.get(part.key))?.arrayBuffer()
    if(!bytes||await sha256(bytes)!==part.sha256)throw Error('Damaged backup part')
    const list:Row[]=[]
    let sql=''
    for(const line of (await pipe(bytes,new DecompressionStream('gzip')).text()).split('\n')){
      if(!line)continue
      const value=JSON.parse(line) as {t:string;c:string[]}|unknown[]
      if(Array.isArray(value))list.push({sql,values:value.map(decode)})
      else sql='INSERT INTO '+quote(value.t)+'('+value.c.map(quote).join(',')+') VALUES('+value.c.map(()=>'?').join(',')+')'
    }
    try{storage.transactionSync(()=>list.forEach(insert))}
    catch{storage.transactionSync(()=>{for(const row of list)try{insert(row)}catch{late.push(row)}})}
  }
  for(let before=-1;late.length&&late.length!==before;){
    before=late.length
    late=late.filter(row=>{try{insert(row);return false}catch{return true}})
  }
  for(const sql of manifest.extras)db.exec(sql)
  let rows=0
  for(const t of manifest.tables)rows+=db.exec<{n:number}>('SELECT count(*) n FROM '+quote(t.name)).one().n
  const expected=manifest.tables.reduce((n,t)=>n+t.rows,0)
  if(rows+late.length!==expected)throw Error('Restored '+rows+' of '+expected+' rows')
  return {rows,dropped:late.length}
}

/**
 * The rehearsal. It fills a separate, empty object on the same servers, checks
 * the result and erases it. It holds no application code, so restored build
 * orders, emails and payments cannot start again.
 */
export class RecoveryDrill{
  constructor(private state:{storage:DurableObjectStorage},private env:{BACKUP_BUCKET?:Bucket}){}
  async fetch(req:Request):Promise<Response>{
    const {store,stamp,now}=await req.json() as {store:string;stamp:string;now:number}
    const {storage}=this.state,bucket=this.env.BACKUP_BUCKET,started=Date.now()
    const report:Drill={at:now,stamp,ok:false,rows:0,dropped:0,images:0,missing:0,games:0,ms:0}
    try{
      if(!bucket)throw Error('Backup bucket missing')
      const manifest=await readManifest(bucket,store,stamp)
      await storage.deleteAll()
      Object.assign(report,await loadBackup(storage,bucket,manifest))
      const db=storage.sql,has=new Set(manifest.tables.map(t=>t.name))
      if(has.has('revisions'))for(const row of db.exec<{contents:string}>('SELECT contents FROM revisions')){JSON.parse(row.contents);report.games++}
      if(has.has('art_assets')){
        const saved=new Set<string>()
        for await(const o of objects(bucket,'art/'))saved.add(o.key.slice(4).split('.')[0])
        for(const {id} of db.exec<{id:string}>('SELECT id FROM art_assets WHERE remote=1')){report.images++;if(!saved.has(id))report.missing++}
      }
      // An exact copy has no gaps. Later copies may miss what changed while they were read.
      report.ok=report.rows>0&&(!manifest.exact||report.dropped===0)&&report.dropped<=report.rows/1000&&report.missing<=report.images/1000
      if(!report.ok)report.problem='Rows or images are missing'
    }catch(e){report.problem=(e as Error).message.slice(0,200)}
    finally{await storage.deleteAll()}
    report.ms=Date.now()-started
    return Response.json(report)
  }
}

type Fetcher={fetch(request:Request):Promise<Response>}
export type BackupEnv={STUDIO:{getByName(name:string):Fetcher};ART_BUCKET?:R2Bucket;BACKUP_BUCKET?:R2Bucket;DRILL?:{getByName(name:string):Fetcher}}
const recordKey=(store:string)=>'ops/'+store+'/backup.json'
export async function backupRecord(env:Pick<BackupEnv,'ART_BUCKET'>,store:string){
  return await (await env.ART_BUCKET?.get(recordKey(store)))?.json<BackupRecord>()??null
}
/** The nightly slot makes the copy. A later slot of the day makes up for a missed one. */
export const backupDue=(last:BackupRecord|null,now:number)=>!last||now-last.at>30*3600000||now%day<6*3600000&&now-last.at>12*3600000

export async function dailyBackup(env:BackupEnv,store:string,now=Date.now()){
  const {ART_BUCKET:art,BACKUP_BUCKET:bucket}=env
  if(!art||!bucket)return null
  const last=await backupRecord(env,store)
  if(!backupDue(last,now))return null
  const started=Date.now()
  try{
    // Images second, so every image that the copied rows name was already stored.
    const manifest=await copyDatabase(url=>env.STUDIO.getByName(store).fetch(new Request(url)),bucket,store,now)
    const images=await copyImages(art,bucket,now)
    const record:BackupRecord={at:now,stamp:manifest.stamp,exact:manifest.exact,tables:manifest.tables.length,
      rows:manifest.tables.reduce((n,t)=>n+t.rows,0),bytes:manifest.parts.reduce((n,p)=>n+p.bytes,0),...images,ms:0,drill:last?.drill}
    if(env.DRILL&&(!last?.drill?.ok||now-last.drill.at>6.5*day)){
      const answer=await env.DRILL.getByName(store+'-drill').fetch(new Request('https://drill.internal/',{method:'POST',body:JSON.stringify({store,stamp:manifest.stamp,now})}))
      record.drill=await answer.json() as Drill
    }
    await pruneBackups(bucket,store,now)
    record.ms=Date.now()-started
    await art.put(recordKey(store),JSON.stringify(record))
    if(record.drill&&!record.drill.ok)throw Error('Restore rehearsal failed: '+record.drill.problem)
    return record
  }catch(e){
    const problem=(e as Error).message.slice(0,200)
    const current=await backupRecord(env,store)
    if(current)await art.put(recordKey(store),JSON.stringify({...current,failed:{at:now,problem}}))
    throw Error('Jotcade backup failed: '+problem)
  }
}
