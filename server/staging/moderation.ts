import {createHash} from 'node:crypto'
import type {R2Bucket,SqlStorage} from '@cloudflare/workers-types'
import type {Artwork} from '../../src/artwork'
import {isModelSlot} from '../../src/artwork'
import type {Revision} from '../../src/projects'
import type {ContestGame,ContestSettings} from '../../src/campaigns/spec'
import {topicNames,type Finding,type ReviewTopic} from '../../src/releaseReview'
import {readArtwork} from './artwork'
import {publicStrings} from './safety'
import {screenLimits,type ScreenInput,type Scores} from './screening'

// Every game is checked before anyone else can open it. Text and pictures go to
// an automatic check. What it notices waits for a person, and nothing goes live
// in the meantime. A person also approves each game before it joins Explore.
export type Approval='all'|'flagged'
export type ReleasePolicy={active:boolean;approval:Approval}
/** What the publishing code needs to know about one version of one game. */
export type Gate={version:number;hash:string;findings:Finding[];approved:boolean;trusted:boolean}
type Env={MODERATION?:string;GENERATOR?:{fetch(request:Request):Promise<Response>};ART_BUCKET?:R2Bucket}

export function initModeration(db:SqlStorage,env:Env){
  db.exec('CREATE TABLE IF NOT EXISTS release_policy(id INTEGER PRIMARY KEY CHECK(id=1),active INTEGER NOT NULL,approval TEXT NOT NULL)')
  // Results only. The text and pictures are never copied here.
  db.exec('CREATE TABLE IF NOT EXISTS content_checks(hash TEXT PRIMARY KEY,findings TEXT NOT NULL,approved INTEGER NOT NULL,checked INTEGER NOT NULL)')
  db.exec("INSERT INTO release_policy VALUES(1,?,'all') ON CONFLICT(id) DO UPDATE SET active=excluded.active",Number(env.MODERATION==='on'))
}
export function setApproval(db:SqlStorage,approval:Approval){db.exec('UPDATE release_policy SET approval=? WHERE id=1',approval)}

// Games are full of fights, so ordinary violence is left alone. The limits are
// set per category and checked against real games. See docs/moderation.md.
const limits:Record<string,[ReviewTopic,number]>={
  'sexual/minors':['minors',.15],
  'sexual':['sexual',.5],
  'hate':['hate',.5],'hate/threatening':['hate',.5],
  'harassment':['harassment',.9],'harassment/threatening':['harassment',.9],
  'self-harm':['selfHarm',.5],'self-harm/intent':['selfHarm',.5],'self-harm/instructions':['selfHarm',.4],
  'illicit':['illegal',.9],'illicit/violent':['illegal',.75],
  'violence/graphic':['gore',.75],
}
function judge(scores:Scores,sample?:string):Finding[]{
  return Object.entries(limits).flatMap(([category,[topic,limit]])=>{
    const score=scores[category]??0
    return score>=limit?[{topic,score:Math.round(score*100)/100,...(sample?{sample}:{picture:true})}]:[]
  })
}
const worst=(all:Finding[])=>{
  const best=new Map<string,Finding>()
  for(const f of all)if((best.get(f.topic)?.score??-1)<f.score)best.set(f.topic,f)
  return [...best.values()].sort((a,b)=>b.score-a.score)
}

/** Groups short lines, so a sentence split over several labels is read as one. */
export function chunks(lines:string[]){
  const out:string[]=[]
  let current=''
  for(const line of lines)for(let at=0;at<line.length;at+=screenLimits.characters){
    const part=line.slice(at,at+screenLimits.characters)
    if(current&&current.length+1+part.length>screenLimits.characters){out.push(current);current=''}
    current+=(current?'\n':'')+part
  }
  if(current.trim())out.push(current)
  return out.filter(t=>t.trim())
}
// Far above any real game. Longer text is a reason for a person to look.
const maxChunks=96

async function ask(env:Env,input:ScreenInput):Promise<Scores[]>{
  const response=await env.GENERATOR!.fetch(new Request('https://ai.internal/internal/screen',{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}))
  if(!response.ok){await response.body?.cancel();throw Error('Content check unavailable')}
  return (await response.json() as {scores:Scores[]}).scores
}
export async function checkText(env:Env,lines:string[]):Promise<Finding[]>{
  const all=chunks(lines),found:Finding[]=[]
  if(all.length>maxChunks)found.push({topic:'size',score:1})
  const texts=all.slice(0,maxChunks)
  for(let i=0;i<texts.length;i+=screenLimits.texts){
    const batch=texts.slice(i,i+screenLimits.texts)
    const scores=await ask(env,{texts:batch})
    for(const [n,text] of batch.entries()){
      const noticed=judge(scores[n]??{},text.slice(0,160))
      if(!noticed.length)continue
      // Point the reviewer at the line itself when one line stands out.
      const rows=text.split('\n').filter(l=>l.trim()).slice(0,screenLimits.texts)
      const close=rows.length>1?await ask(env,{texts:rows}):[]
      for(const f of noticed){
        const top=rows.map((row,r)=>({row,score:Math.max(...Object.entries(limits).filter(([,l])=>l[0]===f.topic).map(([c])=>close[r]?.[c]??0))}))
          .sort((a,b)=>b.score-a.score)[0]
        found.push(top&&top.score>.05?{...f,sample:top.row.slice(0,160)}:f)
      }
    }
  }
  return worst(found)
}
async function checkImages(env:Env,images:ArrayBuffer[]){
  const found:Finding[]=[]
  for(let i=0;i<images.length;i+=4)
    found.push(...(await Promise.all(images.slice(i,i+4).map(async bytes=>{
      if(bytes.byteLength>screenLimits.imageBytes)return [{topic:'size',score:1,picture:true} satisfies Finding]
      const [scores]=await ask(env,{image:'data:image/webp;base64,'+Buffer.from(bytes).toString('base64')})
      return judge(scores??{})
    }))).flat())
  return worst(found)
}

const contentHash=(...parts:unknown[])=>createHash('sha256').update(JSON.stringify(['v1',...parts])).digest('hex')
const known=(db:SqlStorage,hash:string)=>{
  const row=db.exec<{findings:string;approved:number}>('SELECT findings,approved FROM content_checks WHERE hash=?',hash).toArray()[0]
  return row&&{findings:JSON.parse(row.findings) as Finding[],approved:!!row.approved}
}
function remember(db:SqlStorage,hash:string,findings:Finding[],now:number){
  db.exec('DELETE FROM content_checks WHERE rowid IN(SELECT rowid FROM content_checks WHERE checked<? LIMIT 50)',now-180*86400000)
  db.exec('INSERT OR IGNORE INTO content_checks VALUES(?,?,0,?)',hash,JSON.stringify(findings),now)
}
export function approveContent(db:SqlStorage,hash:string){db.exec('UPDATE content_checks SET approved=1 WHERE hash=?',hash)}

export const releasePolicy=(db:SqlStorage):ReleasePolicy=>{
  const row=db.exec<{active:number;approval:Approval}>('SELECT active,approval FROM release_policy WHERE id=1').toArray()[0]
  return {active:!!row?.active,approval:row?.approval??'all'}
}

const fail=(status:number,error:string)=>Response.json({error},{status})
const busy=()=>fail(503,'The safety check did not answer. Nothing was published. Try again in a minute.')
const names=(findings:Finding[])=>[...new Set(findings.map(f=>topicNames[f.topic]))].join(', ')
type Screened={gate?:Gate}|Response|undefined

/**
 * Runs before the publishing transaction, because the check is a network call.
 * It reads only what the signed-in person owns. The transaction repeats every
 * ownership rule, and refuses to publish without a gate for the same version.
 */
export async function screenRequest(db:SqlStorage,env:Env,username:string,path:string,body:Record<string,unknown>,now:number,
  limited:(cost:number)=>boolean):Promise<Screened>{
  if(!releasePolicy(db).active)return
  const id=/^\/api\/games\/([a-f0-9-]{36})\/publish$/.exec(path)?.[1]
  if(id&&body.rotate!==true){
    const row=db.exec<{version:number;contents:string}>(`SELECT p.version,r.contents FROM projects p
      JOIN revisions r ON r.project=p.id AND r.version=p.version WHERE p.id=? AND p.owner=?`,id,username).toArray()[0]
    if(!row||row.version!==body.version)return
    const draft=JSON.parse(row.contents) as Revision
    const lines=publicStrings(draft,typeof body.changelog==='string'?body.changelog.slice(0,280):'')
    const pictures=Object.entries((draft.artwork??{}) as Artwork).filter(([slot])=>!isModelSlot(slot)).map(([,asset])=>asset as string)
    const images=[...new Set(pictures)].sort()
    const hash=contentHash(lines,images)
    let result=known(db,hash)
    if(!result){
      if(!env.GENERATOR)return busy()
      if(limited(1))return fail(429,'You have published many versions in a short time. Try again in an hour.')
      try{
        const bytes=(await Promise.all(images.map(asset=>readArtwork(db,asset,env.ART_BUCKET)))).filter(b=>b!==null)
        const [text,seen]=await Promise.all([checkText(env,lines),checkImages(env,bytes)])
        const findings=worst([...text,...seen])
        remember(db,hash,findings,now)
        result={findings,approved:false}
      }catch{return busy()}
    }
    const trusted=db.exec('SELECT 1 FROM owner_account WHERE username=?',username).toArray().length>0
    return {gate:{version:row.version,hash,...result,trusted}}
  }
  if(path==='/api/campaigns'&&typeof body.id==='string'&&(body.action==='publish'||body.action==='save')){
    const row=db.exec<{settings:string;game:string;published:number|null}>('SELECT settings,game,published FROM campaigns WHERE id=? AND owner=?',body.id,username).toArray()[0]
    // A draft contest is private. Its text is checked when it is published.
    if(!row||(body.action==='save')!==(row.published!==null))return
    const settings=(body.action==='save'?body.settings:JSON.parse(row.settings)) as ContestSettings
    const game=JSON.parse(row.game) as ContestGame
    const lines=publicStrings(settings,game.kind==='kit'?game.spec:undefined)
    const hash=contentHash(lines)
    let result=known(db,hash)
    if(!result){
      if(!env.GENERATOR)return busy()
      if(limited(1))return fail(429,'Try again in an hour.')
      try{const findings=await checkText(env,lines);remember(db,hash,findings,now);result={findings,approved:false}}
      catch{return busy()}
    }
    if(result.findings.length&&!result.approved)
      return fail(422,'The safety check noticed: '+names(result.findings)+(result.findings[0].sample?' in “'+result.findings[0].sample.slice(0,80)+'”':'')+'. Change the text and try again.')
    return
  }
  // Short notes appear at once and can be reported, so an outage does not stop them.
  const note=/^\/api\/reviews\/[a-z0-9-]{1,64}$/.test(path)&&body.action==='save'||path==='/api/player/discover'&&body.action==='comment'?body.text:undefined
  if(typeof note==='string'&&note.trim()&&note.length<=500&&env.GENERATOR){
    if(limited(1))return
    try{
      const findings=await checkText(env,[note])
      if(findings.length)return fail(422,'Rewrite this before posting. The safety check noticed: '+names(findings)+'.')
    }catch{console.warn('Jotcade note check unavailable.')}
  }
}
