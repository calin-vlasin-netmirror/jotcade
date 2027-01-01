import {contestOpen} from './campaigns'
import type { SqlStorage, R2Bucket, DurableObjectState } from '@cloudflare/workers-types'
import { artSlots,faceSize,figureFits,isGeometry,isModelSlot,pictureSize,shelf,type ArtAsset,type ArtSlot,type Artwork } from '../../src/artwork'
import {castCeiling} from '../../src/coins'
import {usualFace,validFace,type Face,type HeroAsset} from '../../src/arena/paint/orders'
import {isModelSpec,modelByteLimit,importByteLimit} from '../../src/modelSpec'
import {isRecipe} from '../../src/figures/recipe'
import {modelOperation} from './modelGeneration'
import {figureOperation,parseFigureRequest} from './figures'
import {heroOperations,paintNote,paintStyle,parseCastOrder,parsePaintOrder} from './heroOrders'
import type { GameConfig } from '../../src/catalog'
import type { StudioUsage } from '../../src/admin-types'
import { parseArtRequest, maxArtBytes } from './artGeneration'
import { expire, policy, reserve, settle } from './usage'
import { userLimit } from './admin'
import { liveCondition } from './releases'
import {isSingleImage,validPack,type ArtPack} from '../../src/artPack'
import {markAi} from './aiMark'

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const fail=(error:string,status:number)=>Response.json({error},{status})
const missing=()=>fail('Artwork not found.',404)
const key=(id:string,model:boolean)=>'art/'+id+(model?'.json':'.webp')
const mimeType=(model:boolean)=>model?'application/json':'image/webp'

export function initArtwork(db:SqlStorage) {
  db.exec(`CREATE TABLE IF NOT EXISTS studio_art_packs(
    project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL, direction TEXT NOT NULL, artwork TEXT NOT NULL, revision INTEGER NOT NULL)`)
  db.exec(`CREATE TABLE IF NOT EXISTS art_assets(
    id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
    slot TEXT NOT NULL, prompt TEXT NOT NULL, style TEXT NOT NULL, created INTEGER NOT NULL, remote INTEGER NOT NULL)`)
  db.exec('CREATE INDEX IF NOT EXISTS creator_art ON art_assets(owner,created DESC)')
  db.exec(`CREATE TABLE IF NOT EXISTS art_chunks(
    asset TEXT NOT NULL REFERENCES art_assets(id) ON DELETE CASCADE, part INTEGER NOT NULL, bytes BLOB NOT NULL,
    PRIMARY KEY(asset,part))`)
  // Which hero of which game a picture was made for, and where the face is in it.
  // `parent`: the painting that it came from. No link to the game, which can go first.
  db.exec(`CREATE TABLE IF NOT EXISTS art_heroes(
    asset TEXT PRIMARY KEY REFERENCES art_assets(id) ON DELETE CASCADE,
    hero TEXT NOT NULL, game TEXT, face TEXT, parent TEXT)`)
  db.exec('CREATE INDEX IF NOT EXISTS painting_faces ON art_heroes(parent)')
  // What an order for heroes brought, for a page that never heard the answer.
  db.exec(`CREATE TABLE IF NOT EXISTS art_orders(
    id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE, at INTEGER NOT NULL,
    asset TEXT REFERENCES art_assets(id) ON DELETE CASCADE, texts TEXT)`)
  db.exec(`CREATE TABLE IF NOT EXISTS art_refs(
    asset TEXT NOT NULL REFERENCES art_assets(id) ON DELETE CASCADE, project TEXT NOT NULL, version INTEGER NOT NULL,
    FOREIGN KEY(project,version) REFERENCES revisions(project,version) ON DELETE CASCADE, PRIMARY KEY(asset,project,version))`)
  db.exec('CREATE INDEX IF NOT EXISTS revision_art ON art_refs(project,version)')
  db.exec('CREATE TABLE IF NOT EXISTS art_cleanup(id TEXT PRIMARY KEY,after_time INTEGER NOT NULL DEFAULT 0)')
  db.exec(`CREATE TRIGGER IF NOT EXISTS remove_remote_art AFTER DELETE ON art_assets WHEN OLD.remote=1
    BEGIN INSERT OR IGNORE INTO art_cleanup(id) VALUES(OLD.id); END`)
}

export function validArtwork(value:unknown,config:GameConfig):value is Artwork|undefined {
  if (value===undefined) return true
  if (!value || typeof value!=='object' || Array.isArray(value)) return false
  const slots:string[]=artSlots(config)
  return Object.entries(value).every(([slot,id])=>(slots.includes(slot)||figureFits(slot,config)) && typeof id==='string' && uuid.test(id))
}

export function ownsArtwork(db:SqlStorage,username:string,artwork?:Artwork) {
  return Object.entries(artwork??{}).every(([slot,id])=>db.exec(
    `SELECT 1 FROM art_assets WHERE id=? AND owner=? AND slot IN (?,?)
      AND NOT EXISTS(SELECT 1 FROM lab_art_license l WHERE l.asset=art_assets.id AND l.ended=1)`,id,username,shelf(slot as ArtSlot),
      isModelSlot(slot)?'figure':shelf(slot as ArtSlot)).toArray().length===1)
}

/** Pictures and models that somebody added. A face that was cut from a painting counts with its painting. */
export const importedCount=(db:SqlStorage,owner:string)=>db.exec<{n:number}>(`SELECT count(*) n FROM art_assets a WHERE owner=? AND remote=0
  AND NOT EXISTS(SELECT 1 FROM art_heroes h WHERE h.asset=a.id)`,owner).one().n

type HeroRow=ArtAsset&{hero:string|null;game:string|null;face:string|null;parent:string|null}
const heroColumns='a.id,a.slot,a.prompt,a.style,a.created,h.hero,h.game,h.face,h.parent'
const heroAsset=({hero,game,face,parent,...asset}:HeroRow):HeroAsset=>!hero?asset:
  {...asset,hero,...(game?{game}:{}),...(face?{face:JSON.parse(face) as Face}:{}),...(parent?{parent}:{})}

export function artLibrary(db:SqlStorage,username:string,req:Request,body:unknown,now:number,unlimited:boolean) {
  const user=userLimit(db,username)
  if (user.suspended) return fail('This account is suspended.',403)
  if (req.method==='GET') {
    const assets=db.exec<HeroRow>(`SELECT ${heroColumns} FROM art_assets a LEFT JOIN art_heroes h ON h.asset=a.id
      WHERE a.owner=? AND NOT EXISTS(SELECT 1 FROM lab_art_license l WHERE l.asset=a.id AND l.ended=1)
      ORDER BY a.created DESC`,username).toArray().map(heroAsset)
    const available=new Set(assets.map(a=>a.id))
    const packs=db.exec<Omit<ArtPack,'artwork'>&{artwork:string}>(`SELECT a.* FROM studio_art_packs a
      JOIN projects p ON p.id=a.project LEFT JOIN project_lifecycle l ON l.project=p.id
      WHERE p.owner=? AND l.trashed_at IS NULL ORDER BY p.updated DESC`,username).toArray()
      .map(p=>({...p,artwork:Object.fromEntries(Object.entries(JSON.parse(p.artwork) as Artwork).filter(([,id])=>!!id&&available.has(id)))}))
    return Response.json({packs,assets})
  }
  if(body&&typeof body==='object'&&'savePack' in body){
    const p=body.savePack
    if(Object.keys(body).length!==1||!validPack(p))return fail('Check the visual brief and collection name.',422)
    const row=db.exec<{revision:number}>(`SELECT coalesce(a.revision,0) revision FROM projects p
      LEFT JOIN project_lifecycle l ON l.project=p.id LEFT JOIN studio_art_packs a ON a.project=p.id
      WHERE p.id=? AND p.owner=? AND l.trashed_at IS NULL AND l.archived_at IS NULL`,p.project,username).toArray()[0]
    if(!row||!ownsArtwork(db,username,p.artwork))return missing()
    if(row.revision!==p.revision)return fail('Your collection changed. Reopen Art Studio to see it.',409)
    const pack={...p,revision:p.revision+1}
    db.exec(`INSERT INTO studio_art_packs VALUES(?,?,?,?,?) ON CONFLICT(project) DO UPDATE SET
      name=excluded.name,direction=excluded.direction,artwork=excluded.artwork,revision=excluded.revision`,
      p.project,p.name,p.direction,JSON.stringify(p.artwork),pack.revision)
    return Response.json({pack})
  }
  if(body&&typeof body==='object'&&'importImage' in body){
    if(!('slot' in body)||!isSingleImage(body.slot)||Object.keys(body).length!==2)return fail('Choose an image slot.',422)
    const bytes=decodeHeroSheet(body.importImage,pictureSize(body.slot))
    if(!bytes)return fail('Choose a supported still image.',422)
    if(importedCount(db,username)>=150)
      return fail('Your local asset storage is full.',409)
    const asset:ArtAsset={id:crypto.randomUUID(),slot:body.slot,prompt:'Imported '+body.slot,style:body.slot==='texture'?'Realistic materials':'Storybook',created:now}
    db.exec('INSERT INTO art_assets VALUES(?,?,?,?,?,?,0)',asset.id,username,asset.slot,asset.prompt,asset.style,now)
    db.exec('INSERT INTO art_chunks VALUES(?,?,?)',asset.id,0,bytes)
    return Response.json({asset})
  }
  if(body&&typeof body==='object'&&'importSheet' in body){
    const bytes=decodeHeroSheet(body.importSheet)
    if(!bytes || !('slot' in body) || body.slot!=='hero'||Object.keys(body).length!==2)
      return fail('Choose a valid four-pose hero atlas.',422)
    const count=importedCount(db,username)
    if(count>=150)return fail('Your local asset storage is full.',409)
    const asset:ArtAsset={id:crypto.randomUUID(),slot:'hero',prompt:'Imported hero · Four poses',style:'Pixel art',created:now}
    db.exec('INSERT INTO art_assets VALUES(?,?,?,?,?,?,0)',asset.id,username,asset.slot,asset.prompt,asset.style,now)
    db.exec('INSERT INTO art_chunks VALUES(?,?,?)',asset.id,0,bytes)
    return Response.json({asset})
  }
  if(body&&typeof body==='object'&&'importMesh' in body){
    const mesh=body.importMesh
    if(!isModelSpec(mesh)||mesh.version!==2||!('slot' in body)||typeof body.slot!=='string'||!isModelSlot(body.slot))
      return fail('Choose a valid local 3D model.',422)
    const bytes=Buffer.from(JSON.stringify(mesh))
    if(bytes.length>importByteLimit)return fail('Reduce mesh detail before import.',413)
    const count=importedCount(db,username)
    if(count>=150)return fail('Your local asset storage is full.',409)
    const asset:ArtAsset={id:crypto.randomUUID(),slot:body.slot,prompt:'Imported model · '+mesh.parts.reduce((n,p)=>n+p.vertices!.length/9,0)+' triangles',style:'Low poly',created:now}
    db.exec('INSERT INTO art_assets VALUES(?,?,?,?,?,?,0)',asset.id,username,asset.slot,asset.prompt,asset.style,now)
    db.exec('INSERT INTO art_chunks VALUES(?,?,?)',asset.id,0,bytes)
    return Response.json({asset})
  }
  const id=req.headers.get('Idempotency-Key')
  if(body&&typeof body==='object'&&'slot' in body&&body.slot==='figure'){
    const figure=parseFigureRequest(body)
    if(!figure||!id)return fail('Describe the model in up to 800 characters or add a picture.',400)
    const check=reserve(db,username,id,user.allowance??policy(db).defaultAllowance,now,'figure',unlimited,false,{tier:figure.tier,background:false})
    return check.ok?Response.json({id,request:figure},{status:202}):fail(check.error,check.status)
  }
  if(body&&typeof body==='object'&&'slot' in body&&'from' in body)return keepFace(db,username,body,now)
  if(body&&typeof body==='object'&&'slot' in body&&(body.slot==='splash'||body.slot==='skills'||body.slot==='cast')){
    const order=body.slot==='cast'?parseCastOrder(body):parsePaintOrder(body)
    if(!order||!id)return fail('This order is not complete. Reload the page and try again.',400)
    if(order.slot!=='cast'){
      if(order.game&&!db.exec('SELECT 1 FROM projects WHERE id=? AND owner=?',order.game,username).toArray().length)return fail('Game not found.',404)
      const shown=order.base??order.like
      // Icons may follow the painting of their hero. A change starts from the same kind of picture.
      if(shown&&!db.exec(`SELECT 1 FROM art_assets a JOIN art_heroes h ON h.asset=a.id WHERE a.id=? AND a.owner=? AND a.slot=?`,shown,username,
        order.base?order.slot:'splash').toArray().length)return missing()
    }
    const check=reserve(db,username,id,user.allowance??policy(db).defaultAllowance,now,order.slot,unlimited,false,undefined,order.slot==='cast'?castCeiling(order.heroes.length):undefined)
    return check.ok?Response.json({id,request:order},{status:202}):fail(check.error,check.status)
  }
  const request=parseArtRequest(body)
  if (!request || !id) return fail('Select an art type and style and describe your idea in up to 800 characters.',400)
  const check=reserve(db,username,id,user.allowance??policy(db).defaultAllowance,now,isModelSlot(request.slot)?'model3d':'art',unlimited)
  return check.ok ? Response.json({id,request},{status:202}) : fail(check.error,check.status)
}

// A page that was closed asks at its next visit. Texts are kept for a month, paintings as long as they are in the library.
const textsKept=30*86400000
function keepAnswer(db:SqlStorage,id:string,owner:string,{asset,texts}:{asset?:string;texts?:unknown}){
  const now=Date.now()
  db.exec('DELETE FROM art_orders WHERE asset IS NULL AND at<?',now-textsKept)
  db.exec('INSERT INTO art_orders VALUES(?,?,?,?,?)',id.toLowerCase(),owner,now,asset??null,texts?JSON.stringify(texts):null)
}
/** What became of an order for heroes. It is paid only when it is done, so its page may have missed the answer but not lost it. */
export function orderOutcome(db:SqlStorage,username:string,id:string,now:number){
  expire(db,now)
  const [order]=db.exec<{finished:number|null;success:number|null;cost:number;coins:number|null}>(
    'SELECT finished,success,cost,coins FROM ai_usage WHERE id=? AND username=?',id,username).toArray()
  if(!order)return fail('Order not found.',404)
  if(order.finished===null)return Response.json({state:'open'})
  if(!order.success)return Response.json({state:'failed'})
  const [kept]=db.exec<{asset:string|null;texts:string|null}>('SELECT asset,texts FROM art_orders WHERE id=? AND owner=?',id,username).toArray()
  const [asset]=kept?.asset?db.exec<HeroRow>(`SELECT ${heroColumns} FROM art_assets a LEFT JOIN art_heroes h ON h.asset=a.id WHERE a.id=?`,kept.asset).toArray().map(heroAsset):[]
  return Response.json({state:'done',...(asset?{asset}:{}),...(kept?.texts?{cast:JSON.parse(kept.texts)}:{}),costMicros:order.cost,...(order.coins===null?{}:{coins:order.coins})})
}

/** The face from a wide painting, cut out in the browser. The tiles show it. Free, so only a few are kept. */
const facesKept=8
function keepFace(db:SqlStorage,username:string,body:object,now:number){
  const {slot,from,face,image,...rest}=body as {slot?:unknown;from?:unknown;face?:unknown;image?:unknown}
  const bytes=slot==='portrait'&&validFace(face)&&!Object.keys(rest).length?decodeHeroSheet(image,faceSize):undefined
  if(!bytes||typeof from!=='string')return fail('This part of the painting could not be read.',422)
  const [painting]=db.exec<{prompt:string;style:string;hero:string;game:string|null}>(`SELECT a.prompt,a.style,h.hero,h.game FROM art_assets a
    JOIN art_heroes h ON h.asset=a.id WHERE a.id=? AND a.owner=? AND a.slot='splash'`,from,username).toArray()
  if(!painting)return missing()
  const cuts=db.exec<{id:string;used:number}>(`SELECT a.id,EXISTS(SELECT 1 FROM art_refs r WHERE r.asset=a.id) used FROM art_heroes h
    JOIN art_assets a ON a.id=h.asset WHERE h.parent=? AND a.slot='portrait' ORDER BY a.created`,from).toArray()
  if(cuts.length>=facesKept){
    const old=cuts.find(c=>!c.used)
    if(!old)return fail('Saved versions use many cuts of this painting. Paint it again to change the face.',409)
    db.exec('DELETE FROM art_assets WHERE id=?',old.id)
  }
  const asset:HeroAsset={id:crypto.randomUUID(),slot:'portrait',prompt:painting.prompt,style:painting.style,created:now,hero:painting.hero,
    ...(painting.game?{game:painting.game}:{}),face:face as Face,parent:from}
  db.exec('INSERT INTO art_assets VALUES(?,?,?,?,?,?,0)',asset.id,username,asset.slot,asset.prompt,asset.style,now)
  db.exec('INSERT INTO art_chunks VALUES(?,?,?)',asset.id,0,bytes)
  db.exec('INSERT INTO art_heroes VALUES(?,?,?,?,?)',asset.id,painting.hero,painting.game,JSON.stringify(face),from)
  return Response.json({asset})
}

// Verify the RIFF container and dimensions before exposing any content on our origin.
type Size=[width:number,height:number]
export function decodeArtwork(encoded:unknown,[width,height]:Size=[1024,1024]) {
  if (typeof encoded!=='string' || encoded.length>maxArtBytes*4/3) return
  const data=Buffer.from(encoded,'base64')
  if (data.length<30 || data.toString('ascii',0,4)!=='RIFF' || data.readUInt32LE(4)+8!==data.length ||
    data.toString('ascii',8,12)!=='WEBP') return
  const format=data.toString('ascii',12,16)
  let w,h
  if (format==='VP8X') {
    if (data[20]&2) return // still images only
    w=data.readUIntLE(24,3)+1
    h=data.readUIntLE(27,3)+1
  } else if (format==='VP8L' && data[20]===0x2f) {
    const info=data.readUInt32LE(21)
    w=(info&16383)+1
    h=((info>>>14)&16383)+1
  } else if (format==='VP8 ' && data.readUIntLE(23,3)===0x2a019d) {
    w=data.readUInt16LE(26)&16383
    h=data.readUInt16LE(28)&16383
  }
  if (w===width && h===height) return data
}

// Canvas export only. Reject animations, extra payloads and metadata, and
// check the encoded frame dimensions independently of the outer envelope.
export function decodeHeroSheet(encoded:unknown,size:Size=[1024,1024]){
  if(typeof encoded!=='string'||encoded.length>680000)return
  const [width,height]=size
  let data=decodeArtwork(encoded,size)
  if(!data || data.toString('base64')!==encoded)return
  // Chromium embeds a color profile on canvas export. Drop that metadata
  // before storing the still image, then validate the remaining chunks.
  if(data.length>=38 && data.toString('latin1',12,16)==='VP8X' && data.readUInt32LE(16)===10 &&
    (data[20]===48||data[20]===32) && data.toString('latin1',30,34)==='ICCP'){
    const profile=data.readUInt32LE(34)
    const end=38+profile+(profile%2)
    if(profile>65536||end>=data.length)return
    const alpha=data[20]===48
    data=Buffer.concat([data.subarray(0,alpha?30:12),data.subarray(end)])
    data.writeUInt32LE(data.length-8,4)
    if(alpha)data[20]=16
  }
  const chunks:string[]=[]
  for(let offset=12;offset<data.length;){
    if(offset+8>data.length)return
    const type=data.toString('latin1',offset,offset+4),size=data.readUInt32LE(offset+4)
    chunks.push(type)
    offset+=8
    if(!size||offset+size+(size%2)>data.length||chunks.length>3)return
    if(type==='VP8X'){
      if(size!==10||data[offset]!==16)return
    }else if(type==='VP8 '){
      if(size<10||data.readUIntLE(offset+3,3)!==0x2a019d||data.readUInt16LE(offset+6)!==width||
        data.readUInt16LE(offset+8)!==height)return
    }else if(type==='VP8L'){
      if(size<5||data[offset]!==0x2f||(data.readUInt32LE(offset+1)&0xfffffff)!==(width-1)+((height-1)<<14))return
    }else if(type!=='ALPH')return
    offset+=size+(size%2)
  }
  if(['VP8 ','VP8L','VP8XALPHVP8 '].includes(chunks.join(''))&&decodeArtwork(data.toString('base64'),size))return data
}

export async function finishArtwork(state:DurableObjectState,bucket:R2Bucket|undefined,body:Record<string,unknown>) {
  const db=state.storage.sql
  const {id}=body
  if (typeof id!=='string') return fail('Invalid artwork receipt.',400)
  // Provider costs survive logout. Only a matching reservation can create a library entry.
  const ordered=(operation:string)=>db.exec<{username:string}>(`SELECT username FROM ai_usage JOIN accounts USING(username)
    WHERE id=? AND prompt_version=? AND finished IS NULL`,id,operation).toArray()[0]?.username
  const usage=(body.usage??null) as StudioUsage|null
  const paid=(cost:ReturnType<typeof settle>)=>({costMicros:cost?.costMicros,...(cost?.coins===undefined?{}:{coins:cost.coins})})
  // Titles and stories go into the game, not into the library.
  if ('cast' in body) return state.storage.transactionSync(()=>{
    const {cast}=body,owner=ordered(heroOperations.cast)
    if (!owner || !Array.isArray(cast) || userLimit(db,owner).suspended) {
      settle(db,id,false,usage,Date.now())
      return fail('The texts could not be saved. Try again.',502)
    }
    keepAnswer(db,id,owner,{texts:cast})
    return Response.json({cast,...paid(settle(db,id,true,usage,Date.now()))})
  })
  const figure=isRecipe(body.recipe)?body.recipe:undefined
  // The library lists a figure by the name that it got.
  const paint=parsePaintOrder(body.request)
  const request=figure?{slot:'figure' as const,prompt:figure.name,style:'Toy figurine'}:
    paint?{slot:paint.slot,prompt:paintNote(paint),style:paintStyle(paint)}:parseArtRequest(body.request)
  if (!request) return fail('Invalid artwork receipt.',400)
  const model=isGeometry(request.slot)
  const pending=()=>ordered(figure?figureOperation:paint?heroOperations[paint.slot]:model?modelOperation:'jotcade_art_v1')
  const owner=pending()
  const bytes=figure ? Buffer.from(JSON.stringify(figure)) : model ? (isModelSpec(body.model)?Buffer.from(JSON.stringify(body.model)):undefined) :
    decodeArtwork(body.image,pictureSize(request.slot))
  if (model && bytes && bytes.length>modelByteLimit) return fail('Model data is too large.',422)
  const face=paint?.slot==='splash'?validFace(body.face)?body.face:usualFace:undefined
  const asset:HeroAsset={...request,id:crypto.randomUUID(),created:Date.now(),
    ...(paint?{hero:paint.hero,...(paint.game?{game:paint.game}:{}),...(face?{face}:{}),...(paint.base?{parent:paint.base}:{})}:{})}
  if (owner && bytes && bucket) {
    // Stage the key before the asynchronous write. A failed commit must leave no accessible orphan.
    db.exec('INSERT INTO art_cleanup VALUES(?,?)',asset.id,Date.now()+300000)
    await bucket.put(key(asset.id,model),bytes,{httpMetadata:{contentType:mimeType(model)}})
  }
  return state.storage.transactionSync(()=>{
    if (!owner || !bytes || pending()!==owner || userLimit(db,owner).suspended) {
      settle(db,id,false,usage,Date.now())
      return fail('The generated artwork could not be saved. Check your library before trying again.',502)
    }
    db.exec('INSERT INTO art_assets VALUES(?,?,?,?,?,?,?)',asset.id,owner,asset.slot,asset.prompt,asset.style,asset.created,Number(!!bucket))
    if (bucket) db.exec('DELETE FROM art_cleanup WHERE id=?',asset.id)
    if (paint) {
      db.exec('INSERT INTO art_heroes VALUES(?,?,?,?,?)',asset.id,paint.hero,paint.game??null,face?JSON.stringify(face):null,paint.base??null)
      keepAnswer(db,id,owner,{asset:asset.id})
    }
    if (!bucket || model) {
      // Stay below SQLite's per-row limit, including for highly detailed backgrounds.
      const size=512*1024
      for (let start=0;start<bytes.length;start+=size) {
        db.exec('INSERT INTO art_chunks VALUES(?,?,?)',asset.id,start,bytes.subarray(start,start+size))
      }
    }
    return Response.json({asset,...(figure?{recipe:figure}:{}),...paid(settle(db,id,true,usage,Date.now()))})
  })
}

// A published contest keeps showing the pictures of the version it was made with.
// The same rule as the contest page: a block, a refund or a report hides them.
const contestArt=(db:SqlStorage,id:string)=>db.exec(`SELECT 1 FROM campaign_art a JOIN campaigns c ON c.id=a.campaign
  WHERE a.asset=? AND ${contestOpen} LIMIT 1`,id).toArray().length>0
/** `known`: the tag of the copy that the browser has. It is asked about on every visit, so a picture that was taken down is gone at once. */
export function fetchArtwork(db:SqlStorage,username:string|null,id:string,bucket?:R2Bucket,known?:string|null):Response|Promise<Response> {
  if (!uuid.test(id)) return missing()
  const row=db.exec<{owner:string;remote:number;slot:string;imported:number}>(`SELECT owner,remote,slot,
      prompt LIKE 'Imported %' AND NOT EXISTS(SELECT 1 FROM art_heroes h WHERE h.asset=art_assets.id) imported FROM art_assets WHERE id=?
    AND NOT EXISTS(SELECT 1 FROM lab_art_license l WHERE l.asset=art_assets.id AND l.ended=1)`,id).toArray()[0]
  if (!row) return missing()
  // Resolve the currently playable version on every read. A draft change never
  // publishes its bytes. Unpublish, trash, block or rollback revoke access immediately.
  const owner=row.owner===username && !userLimit(db,username).suspended ||
    // The site owner reviews a version before it is live.
    !!username && db.exec(`SELECT 1 FROM owner_account o JOIN release_requests q ON q.declined IS NULL
      JOIN art_refs a ON a.project=q.project AND a.version=q.version WHERE o.username=? AND a.asset=? LIMIT 1`,username,id).toArray().length>0
  if (!owner && !db.exec(`SELECT 1 FROM art_refs a JOIN projects p ON p.id=a.project AND p.live_version=a.version
    JOIN game_releases g ON ${liveCondition}
    WHERE a.asset=? AND p.owner=? AND p.slug IS NOT NULL AND p.visibility IN ('public','unlisted')
    AND NOT EXISTS(SELECT 1 FROM blocked_games b WHERE b.project=p.id)
    AND NOT EXISTS(SELECT 1 FROM project_lifecycle l WHERE l.project=p.id AND l.trashed_at IS NOT NULL)
    LIMIT 1`,id,row.owner).toArray().length && !contestArt(db,id)) return missing()
  const model=isGeometry(row.slot)
  const headers={'Content-Type':mimeType(model),'Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'private, no-cache','ETag':'"1-'+id+'"'}
  if(known?.includes(headers.ETag))return new Response(null,{status:304,headers})
  // Every picture that a model made leaves with the mark, also in an export.
  const marked=(bytes:ArrayBuffer)=>model||row.imported?bytes:markAi(bytes)
  if (row.remote) {
    if (!bucket) return missing()
    return bucket.get(key(id,model)).then(async item=>item ? new Response(marked(await item.arrayBuffer()),{headers}) : missing())
  }
  const parts=db.exec<{bytes:ArrayBuffer}>('SELECT bytes FROM art_chunks WHERE asset=? ORDER BY part',id).toArray()
  return parts.length ? new Response(marked(new Uint8Array(Buffer.concat(parts.map(p=>Buffer.from(p.bytes)))).buffer),{headers}) : missing()
}

/** Server only. The caller decides who may see it. */
export async function readArtwork(db:SqlStorage,id:string,bucket?:R2Bucket):Promise<ArrayBuffer|null>{
  const row=db.exec<{remote:number;slot:string}>('SELECT remote,slot FROM art_assets WHERE id=?',id).toArray()[0]
  if(!row)return null
  if(row.remote)return (await bucket?.get(key(id,isGeometry(row.slot))))?.arrayBuffer()??null
  const parts=db.exec<{bytes:ArrayBuffer}>('SELECT bytes FROM art_chunks WHERE asset=? ORDER BY part',id).toArray()
  return parts.length?new Blob(parts.map(p=>p.bytes)).arrayBuffer():null
}

export async function cleanupArtwork(db:SqlStorage,bucket:R2Bucket) {
  const ids=db.exec<{id:string}>('SELECT id FROM art_cleanup WHERE after_time<=? LIMIT 100',Date.now()).toArray().map(r=>r.id)
  if (ids.length) {
    // Queue entries predate model support and have only an asset ID. Both keys
    // belong exclusively to that ID, only one exists, and R2 deletes are idempotent.
    await bucket.delete(ids.flatMap(id=>[key(id,false),key(id,true)]))
    for (const id of ids) db.exec('DELETE FROM art_cleanup WHERE id=?',id)
  }
}
