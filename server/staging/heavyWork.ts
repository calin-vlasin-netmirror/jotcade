import {createHash,randomBytes,scryptSync} from 'node:crypto'
import type {CreativeProject} from '../../src/creative/types'
import {createFree} from '../../src/creative/free/game'
import {MAX_REPLAY_KIB} from '../../src/creative/tape'
import {validWorldTape,verifyWorld,type VerifiedWorld} from '../../src/game2d/resume'
import type {WorldSpec} from '../../src/game2d/rules'

// One store answers every request in turn, usually in about a millisecond. A
// password check or a finished round takes a hundred times longer, and
// everybody would wait for it. The store therefore stops, takes back what it
// has written so far and names the work. The site Worker, of which there can
// be many, does it and asks again with the result.
//
// The answer of the store never depends on where the work was done. Without a
// Worker that offers to do it, the store does it itself.

type Previous=Parameters<typeof verifyWorld>[3]
export type Job=
  |{kind:'hash';password:string;salt:string}
  |{kind:'world';config:WorldSpec;checkpoint:unknown;compatibility:string;previous?:Previous}
  |{kind:'round';project:CreativeProject;tape:string}
export type RunResult={tick:number;score:number;status:string}
type Results={hash:string;world:VerifiedWorld|null;round:RunResult|null}
/** Work that was done, by its key. The salt of a new password stays the same when the store is asked again. */
export type Done={results:Record<string,unknown>;salt?:string}
type Needed={key:string;job:Job;salt?:string}

const passwordHash=(password:string,salt:string)=>
  scryptSync(password,salt,32,{N:16384,r:8,p:5,maxmem:32*1024*1024}).toString('hex')
const short=({tick,score,status}:RunResult):RunResult=>({tick,score,status})
export function doJob(job:Job):unknown{
  if(job.kind==='hash')return passwordHash(job.password,job.salt)
  if(job.kind==='world')return verifyWorld(job.config,job.checkpoint,job.compatibility,job.previous)
  try{return short(createFree(job.project,job.tape).state)}catch{return null}
}

class Wanted extends Error{constructor(readonly needed:Needed){super('This work belongs in a Worker.')}}
// Set only while the store runs one request, which never waits for anything.
let offer:Done|undefined
/** Runs one request in the store. With an offer, heavy work ends it with the name of the work. */
export function withOffer<T>(done:Done|undefined,run:()=>T):T|Needed{
  offer=done
  try{return run()}
  catch(error){if(error instanceof Wanted)return error.needed;throw error}
  finally{offer=undefined}
}
export const isNeeded=(value:unknown):value is Needed=>!!value&&typeof value==='object'&&!(value instanceof Response)&&'key' in value&&'job' in value

/** Does the work here, or stops the request until a Worker did it. The parts name exactly this work. */
function work<K extends Job['kind']>(job:Extract<Job,{kind:K}>,...parts:(string|number)[]):Results[K]{
  if(!offer)return doJob(job) as Results[K]
  const key=createHash('sha256').update(JSON.stringify([job.kind,...parts])).digest('hex')
  if(Object.hasOwn(offer.results,key))return offer.results[key] as Results[K]
  throw new Wanted({key,job,salt:offer.salt})
}
/** A salt for a new password, or for a name that does not exist. */
export function freshSalt(){
  const salt=offer?.salt??randomBytes(16).toString('hex')
  if(offer)offer.salt=salt
  return salt
}
export const hashPassword=(password:string,salt:string)=>work<'hash'>({kind:'hash',password,salt},password,salt)

const tapeOf=(checkpoint:unknown)=>JSON.stringify(checkpoint)??''
/** The state that is only kept for the server to go on from, see verifyWorld. */
export const checkWorld=(config:WorldSpec,checkpoint:unknown,compatibility:string,previous?:Previous)=>
  // A recording that cannot be read needs no replay.
  !validWorldTape(checkpoint,compatibility,config)?null:work<'world'>({kind:'world',config,checkpoint,compatibility,previous},compatibility,JSON.stringify(config),tapeOf(checkpoint),
    previous?JSON.stringify(previous.checkpoint):'')
export const checkRound=(project:CreativeProject,tape:string)=>work<'round'>({kind:'round',project,tape},JSON.stringify(project),tape)

/** Requests that may need such work. All others go straight to the store. */
export const mayBeHeavy=(path:string)=>/^\/api\/(?:(?:player\/)?(?:signup|login|account\/delete)|auth\/(?:signup|attach|reset|verify)|reviews\/[a-z0-9-]{1,64}\/finish|player\/progress\/(?:[a-z0-9-]{1,64}|u\/[a-f0-9]{32})|c\/[a-z0-9-]{1,64})$/.test(path)
const largest=(MAX_REPLAY_KIB+16)*1024
/** The whole body as text, or nothing when it is larger than any of these requests may be. */
async function wholeBody(req:Request){
  const reader=req.body?.getReader(),parts:Uint8Array[]=[]
  if(!reader)return ''
  for(let size=0;;){
    const {done,value}=await reader.read()
    if(done)break
    if((size+=value.length)>largest){await reader.cancel();return}
    parts.push(value)
  }
  return new TextDecoder().decode(await new Blob(parts as BlobPart[]).arrayBuffer())
}
/** Asks the store and does the work it names. `ask` sends one request with these extra headers and body. */
export async function askStore(req:Request,ask:(headers:Record<string,string>,body:string)=>Promise<Response>):Promise<Response>{
  const text=await wholeBody(req)
  if(text===undefined)return Response.json({error:'Send a smaller request.'},{status:413})
  let done:Done={results:{}}
  // A request can need two: the present password and a new one.
  for(let round=0;round<4;round++){
    const later=round>0
    const answer=await ask({'X-Work':later?'done':'ask'},later?JSON.stringify({body:text,done}):text)
    if(answer.headers.get('X-Work')!=='needed')return answer
    const {key,job,salt}=await answer.json() as Needed
    done={results:{...done.results,[key]:doJob(job)??null},...(salt?{salt}:{})}
  }
  return Response.json({error:'This took too long. Please try again.'},{status:503})
}
/** The request as the visitor sent it, and the work that was done for it. */
export function unpack(value:Record<string,unknown>|null):{body:string;done:Done}|null{
  const done=value?.done as Done|undefined
  return typeof value?.body==='string'&&!!done&&typeof done==='object'&&!!done.results&&typeof done.results==='object'?{body:value.body,done}:null
}
/** Snapshots of a paused game come back with the result. */
export const resultKB=2048
