import type {SqlStorage} from '@cloudflare/workers-types'
import {worldGame} from '../../src/catalog'
import type {Revision} from '../../src/projects'
import {readKit} from '../../src/kits'
import {isGroup,marketGroups,type MarketDetail,type MarketItem,type MarketPage} from '../../src/market/catalog'
import type {Product} from '../../src/MarketTools'
import {listed,offerContents,type Offer} from './exchange'
import {summaryFor} from './reviews'

// Public, read-only view of the creator marketplace. It never needs a session,
// records no visitor and returns nothing that is not already public in the game.
const error=(message:string,status=400)=>Response.json({error:message},{status})
const pageSize=24
const open=' AND h.id IS NULL'
const soldCount=`(SELECT count(*) FROM lab_order t WHERE t.offer=o.id AND NOT EXISTS(SELECT 1 FROM lab_claim c
  WHERE c.offer=t.offer AND c.buyer=t.buyer AND c.state='refunded'))`
const orders:Record<string,string>={new:'o.created DESC,o.id DESC',popular:soldCount+' DESC,o.created DESC,o.id DESC',
  low:'o.price,o.created DESC,o.id DESC',high:'o.price DESC,o.created DESC,o.id DESC'}

function item(db:SqlStorage,row:Offer):MarketItem{
  const revision=JSON.parse(row.contents) as Revision
  const edition=row.kind==='premium'?db.exec<{title:string;description:string}>(`SELECT json_extract(playable,'$.title') title,
    json_extract(playable,'$.description') description FROM lab_edition WHERE offer=?`,row.id).toArray()[0]:undefined
  const pack=['prefab','material','scene'].includes(row.kind)?db.exec<{name:string}>('SELECT name FROM lab_studio WHERE offer=?',row.id).toArray()[0]?.name:undefined
  const kit=worldGame(revision.config)?readKit(revision.config.creative):undefined
  const game=db.exec<{game_id:string}>('SELECT game_id FROM game_identities WHERE project=?',row.project).toArray()[0]
  return {id:row.id,kind:row.kind as Product,title:edition?.title??(pack?pack+' · '+revision.title:revision.title),description:edition?.description??revision.description,
    creator:row.owner,slug:row.slug,version:row.version,price:row.price,created:row.created,...(kit&&{cover:'/art/kit-'+kit.kit+'.webp'}),
    sold:db.exec<{n:number}>('SELECT '+soldCount+' n FROM lab_offer o WHERE o.id=?',row.id).one().n,
    rating:game?summaryFor(db,game.game_id):{count:0,average:null,written:0}}
}
export function storefront(db:SqlStorage,method:string,id:string|undefined,body:Record<string,unknown>):Response{
  if(id){
    if(method!=='GET')return error('Method not allowed.',405)
    const row=db.exec<Offer>(listed+open+' AND o.id=?',id).toArray()[0]
    if(!row)return error('This product is no longer on sale.',404)
    const revision=JSON.parse(row.contents) as Revision
    const more=db.exec<Offer>(listed+open+' AND p.owner=? AND o.id<>? ORDER BY o.created DESC,o.id DESC LIMIT 4',row.owner,id).toArray()
    return Response.json({item:{...item(db,row),includes:offerContents(db,row,revision),
      ...(worldGame(revision.config)&&revision.config.creative?{objective:revision.config.creative.objective}:{})},more:more.map(r=>item(db,r))} satisfies MarketDetail)
  }
  if(method!=='POST')return error('Method not allowed.',405)
  const {query='',group,sort='new',free=false,seller,from=0}=body
  if(typeof query!=='string'||query.trim().length>60||group!==undefined&&!isGroup(group)||typeof sort!=='string'||!Object.hasOwn(orders,sort)||
    typeof free!=='boolean'||seller!==undefined&&(typeof seller!=='string'||!/^[a-z0-9_]{1,40}$/.test(seller))||
    typeof from!=='number'||!Number.isInteger(from)||from<0||from>5000)return error('Check your search and try again.')
  let where=open
  const values:(string|number)[]=[]
  if(query.trim()){
    where+=` AND instr(lower(json_extract(r.contents,'$.title')||' '||coalesce(json_extract(r.contents,'$.description'),'')||' @'||p.owner||' '||coalesce(
      (SELECT json_extract(e.playable,'$.title') FROM lab_edition e WHERE e.offer=o.id),(SELECT s.name FROM lab_studio s WHERE s.offer=o.id),'')),lower(?))>0`
    values.push(query.trim())
  }
  if(group!==undefined&&isGroup(group)){
    const {kinds}=marketGroups[group]
    where+=` AND o.kind IN (${kinds.map(()=>'?').join(',')})`;values.push(...kinds)
  }
  if(free)where+=' AND o.price=0'
  if(typeof seller==='string'){where+=' AND p.owner=?';values.push(seller)}
  const total=db.exec<{n:number}>('SELECT count(*) n FROM ('+listed+where+')',...values).one().n
  const rows=db.exec<Offer>(listed+where+` ORDER BY ${orders[sort]} LIMIT ? OFFSET ?`,...values,pageSize,from).toArray()
  const shop=typeof seller==='string'?{name:seller,...db.exec<{listings:number;sold:number}>(
    `SELECT count(*) listings,coalesce(sum(${soldCount}),0) sold FROM lab_offer o WHERE o.id IN (SELECT id FROM (${listed+open} AND p.owner=?))`,seller).one()}:undefined
  return Response.json({items:rows.map(r=>item(db,r)),next:from+rows.length<total?from+rows.length:null,total,...(shop&&{seller:shop})} satisfies MarketPage)
}
