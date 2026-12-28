import {createHash} from 'node:crypto'
import type {SqlStorage} from '@cloudflare/workers-types'
import {worldGame} from '../../src/catalog'
import type {Revision} from '../../src/projects'
import {readScene,validStudioScene} from '../../src/studio3d/scene'
import {licensed,packFromScene,withLicense,type StudioProduct,type StudioPack} from '../../src/studio3d/marketPacks'

export function initStudioMarket(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS lab_studio(
    offer TEXT PRIMARY KEY REFERENCES lab_offer(id) ON DELETE CASCADE,
    name TEXT NOT NULL,pack TEXT NOT NULL,digest TEXT NOT NULL)`)
  // An independent copy survives seller delisting or removal, just like art assets.
  db.exec(`CREATE TABLE IF NOT EXISTS lab_studio_grant(
    buyer TEXT REFERENCES accounts(username) ON DELETE CASCADE,offer TEXT,
    title TEXT,name TEXT,kind TEXT,version INTEGER,created INTEGER,pack TEXT,ended INTEGER DEFAULT 0,
    PRIMARY KEY(buyer,offer))`)
}

const fail=(error:string,status=409)=>Response.json({error},{status})
const studio=(r:Pick<Revision,'config'>)=>worldGame(r.config)?readScene(r.config):undefined

// Derive the pack from the immutable public revision. Never trust a client
// payload, linked project, private draft, seller name, price or license field.
export function studioListing(db:SqlStorage,user:string,project:string,revision:Revision,kind:StudioProduct,node:unknown){
  const scene=studio(revision)
  const source=scene&&packFromScene(scene,kind,typeof node==='string'?node:undefined)
  if(!source||!validStudioScene(source.scene))return fail('Select an original item from a published 3D scene.')
  if(source.scene.nodes.some(licensed))return fail('You cannot resell items from your purchases.')
  if(!validStudioScene(withLicense(source,'11111111-2222-4333-8444-555555555555').scene))
    return fail('Reduce the pack size to leave room for its license.')
  const pack=JSON.stringify(source)
  const previous=db.exec<{pack:string}>(`SELECT a.pack FROM lab_studio a JOIN lab_offer o ON o.id=a.offer
    WHERE o.project=? AND o.version=? AND o.kind=?`,project,revision.version,kind).toArray().at(0)
  if(previous&&previous.pack!==pack)return fail('This release already has a fixed pack. Publish a new version to change the item.')
  const digest=signature(source)
  if(db.exec('SELECT 1 FROM lab_license WHERE buyer=? AND digest=?',user,digest).toArray().length)
    return fail('Purchased content cannot be listed for resale.')
  const name=kind==='scene'?source.scene.nodes.length+' objects':source.scene.nodes[0].name
  return {pack,digest,name}
}

function signature({kind,scene}:StudioPack){
  // Ignore display names, regenerated IDs, license markers and key order.
  const nodes=scene.nodes.map(n=>{
    const {id,name,parent,license,materialLicense,...data}=n
    return [scene.nodes.findIndex(p=>p.id===parent),Object.keys(data).sort().map(k=>[k,data[k as keyof typeof data]])]
  })
  return createHash('sha256').update(JSON.stringify([kind,nodes])).digest('hex')
}

export function grantStudioPack(db:SqlStorage,user:string,id:string,version:number,title:string,now:number,checkOnly:boolean){
  const item=db.exec<{name:string;pack:string;digest:string}>('SELECT * FROM lab_studio WHERE offer=?',id).toArray()[0]
  if(!item)return fail('This 3D pack is unavailable.')
  const copy=withLicense(JSON.parse(item.pack) as StudioPack,id)
  if(!validStudioScene(copy.scene))return fail('The pack is incompatible with this editor.')
  if(checkOnly)return
  db.exec(`INSERT INTO lab_studio_grant(buyer,offer,title,name,kind,version,created,pack) VALUES(?,?,?,?,?,?,?,?)`,
    user,id,title,item.name,copy.kind,version,now,JSON.stringify(copy))
  db.exec('INSERT OR IGNORE INTO lab_license VALUES(?,?)',user,item.digest)
}

export function studioLibrary(db:SqlStorage,user:string){
  return db.exec(`SELECT offer,title,name,kind,version FROM lab_studio_grant WHERE buyer=? AND ended=0
    ORDER BY created DESC LIMIT 100`,user).toArray()
}
export function downloadStudioPack(db:SqlStorage,user:string,id:string){
  const record=db.exec<{pack:string}>('SELECT pack FROM lab_studio_grant WHERE buyer=? AND offer=? AND ended=0',user,id).toArray()[0]
  if(!record)return fail('An active 3D pack license is required.',404)
  return Response.json(JSON.parse(record.pack),{headers:{'Cache-Control':'private, no-store'}})
}

export function usesLicensedObjects(r:Pick<Revision,'config'>){
  return studio(r)?.nodes.some(licensed)
}

export function missingStudioLicense(db:SqlStorage,id:string,version:number){
  const row=db.exec<{owner:string;contents:string}>(`SELECT p.owner,r.contents FROM revisions r
    JOIN projects p ON p.id=r.project WHERE r.project=? AND r.version=?`,id,version).toArray()[0]
  return !!row&&lacksStudioLicense(db,row.owner,JSON.parse(row.contents))
}
export function lacksStudioLicense(db:SqlStorage,owner:string,r:Pick<Revision,'config'>){
  const scene=studio(r)
  if(!scene)return false
  const required=new Set(scene.nodes.flatMap(n=>[n.license,n.materialLicense]).filter(Boolean))
  if(!required.size)return false
  const grants=db.exec<{offer:string;kind:string}>(`SELECT offer,kind FROM lab_studio_grant WHERE buyer=? AND ended=0
    AND offer IN (SELECT value FROM json_each(?))`,owner,JSON.stringify([...required])).toArray()
  const allowed=new Map(grants.map(g=>[g.offer,g.kind]))
  return required.size!==grants.length||scene.nodes.some(n=>
    (n.materialLicense&&allowed.get(n.materialLicense)!=='material')||(n.license&&allowed.get(n.license)==='material'))
}
