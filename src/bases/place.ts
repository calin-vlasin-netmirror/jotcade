import {isLibraryKind,libraryActor} from '../models3d/names'
import {record,type Raw} from './common'

// Maps that a person changed by hand. A base lays out every map by itself. The
// first change writes that map into the description of the game, and from then
// on it stays as the person left it, whatever else changes in the game.
export type Spot=[x:number,y:number]
export type Row=(number|string)[]
/** One map that was changed by hand: which one, and its lists of things. */
export type OwnMap={on:number
  /** The kind of map it was made on. On another kind nothing would stand where it was put, so the base lays the map out again. */
  of:string
  /** What the base took its dice from, where some of the map still comes from there. A new title then changes nothing. */
  named?:string;[list:string]:number|string|undefined|Row|Row[]}
export type WithMaps={maps?:OwnMap[]}
/** Figures that a 3D game draws with a model: the name of the figure and a kind of the library. */
export type WithModels={models?:Record<string,string>}
/** The body of a figure with a chosen model. 1 walks and turns, 2 stands. */
export const chosenBody=({models}:WithModels,figure:string)=>{
  const k=models&&Object.hasOwn(models,figure)?models[figure]:undefined
  return k?{k,lib:libraryActor(k)?1:2}:undefined
}
/** The player has a place of their own, also when somebody else looks the same. */
export const playerFigure='@hero'
export const figureFor=(spec:WithModels&{hero?:{figure:string}},flat:boolean)=>(item:{figure:string})=>
  !flat&&item===spec.hero&&chosenBody(spec,playerFigure)?playerFigure:item.figure
export function intakeModels(value:unknown):WithModels{
  if(value===undefined||value===null)return {}
  const list=Object.entries(record(value,'the models'))
  if(list.length>16||list.some(([figure,kind])=>!figure||figure.length>40||typeof kind!=='string'||!isLibraryKind(kind))||
    new Set(list.map(([,kind])=>kind)).size!==list.length)throw Error('Check the models of the figures')
  return list.length?{models:Object.fromEntries(list) as Record<string,string>}:{}
}

/** The four sides of a thing around its place, in the units of the map. */
export type Box=[left:number,top:number,right:number,bottom:number]
export type Wide={now:number;from:number;to:number;by:number}
export type Item={id:string;kind:string;label:string;x:number;y:number;box:Box
  /** A game cannot do without this one: it moves, but it cannot be taken away. */
  fixed:boolean
  /** How large it is, when that can be changed. */
  wide?:Wide
  /** Where a moving thing goes, from its place. */
  path?:Spot}
/** What may be added to a map. */
export type Choice={kind:string;label:string
  /** Scenery that the game does not have yet. */
  more?:boolean}
export type Sheet={x0:number;y0:number;x1:number;y1:number;items:Item[]
  /** How far an arrow key moves a thing. */
  step:number
  /** What to show first. */
  first?:Spot
  /** The picture always shows all of it. */
  whole?:true
  /** Roads, for the small map. */
  ways?:{points:Spot[];wide:number;closed?:boolean}[]}
/** From places on the map to the picture of 960 by 540, and back. */
export type Lens={see:(x:number,y:number)=>Spot;find:(u:number,v:number)=>Spot
  /** Pixels for one unit at a place. */
  scale:(x:number,y:number)=>number}
export type Done<S>={spec:S;id?:string}

/** How a base lets a person change its maps. A text says why something cannot be done. */
export interface MapDesk<S extends WithMaps>{
  /** The names of all maps of the game. */
  names:(spec:S)=>string[]
  sheet:(spec:S,on:number)=>Sheet
  choices:(spec:S,on:number)=>Choice[]
  move:(spec:S,on:number,id:string,x:number,y:number)=>Done<S>|string
  add:(spec:S,on:number,kind:string,x:number,y:number)=>Done<S>|string
  /** One more of the same, near a place. */
  copy:(spec:S,on:number,id:string,x:number,y:number)=>Done<S>|string
  remove:(spec:S,on:number,id:string)=>Done<S>|string
  /** Makes a thing as wide as this. */
  stretch?:(spec:S,on:number,id:string,wide:number)=>Done<S>|string
  /** Why the game could not be finished on this map, as far as one can tell without playing. */
  flaw?:(spec:S,on:number)=>string|undefined
  /** Statements that open one map for the picture of the editor, without a player in the way. */
  still:(spec:S,on:number)=>string
  /** The game as the editor shows it, when it is easier to see from another side. */
  seen?:(spec:S)=>S
  /** Changes the code of that picture, where the state alone cannot point the camera. */
  shape?:(source:string)=>string
  /** Points the camera of that picture at a place. `state` goes into the state of the game. */
  look:(spec:S,on:number,x:number,y:number)=>{lens:Lens;state:Raw}
}

export const tidy=(v:number)=>Math.round(v*100)/100
export const between=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v))

/** A list of a map from untrusted JSON. `row` turns one entry into a clean one, or nothing when it does not fit the game any more. */
export function intakeRows(value:unknown,most:number,row:(item:Row)=>Row|undefined):Row[]{
  if(value===undefined)return []
  if(!Array.isArray(value)||value.length>most)throw Error('A map keeps up to '+most+' things of one kind')
  return value.flatMap(item=>{
    if(!Array.isArray(item)||item.length>12||item.some(v=>typeof v==='number'?!Number.isFinite(v)||Math.abs(v)>9999:typeof v!=='string'||v.length>40))throw Error('Check the things on the map')
    const kept=row(item)
    return kept?[kept.map(v=>typeof v==='number'?Math.round(v*1e5)/1e5:v)]:[]
  })
}
/** Whether a row has this many numbers from the given place on. */
export const numbers=(row:Row,from:number,to:number)=>row.length===to&&row.slice(from).every(v=>typeof v==='number')
/** The dice of a map from untrusted JSON. */
export const namedIn=({named}:Raw)=>{if(typeof named!=='string'||!named||named.length>140)throw Error('Check the name of a map');return named}
/** Hand-made maps from untrusted JSON. A map that the game no longer has is left out. */
export function intakeMaps<M extends OwnMap>(value:unknown,count:number,clean:(raw:Raw,on:number)=>M|undefined):{maps?:M[]}{
  if(value===undefined||value===null)return {}
  if(!Array.isArray(value)||value.length>12)throw Error('Check the maps')
  const maps=value.flatMap((item):M[]=>{
    const raw=record(item,'a map'),on=raw.on
    if(typeof on!=='number'||!Number.isInteger(on)||on<0)throw Error('Check the number of a map')
    const made=on<count?clean(raw,on):undefined
    return made?[made]:[]
  }).sort((a,b)=>a.on-b.on)
  if(maps.some((map,k)=>k>0&&maps[k-1].on===map.on))throw Error('Describe every map once')
  return maps.length?{maps}:{}
}
export const ownMap=<M extends OwnMap>(spec:{maps?:M[]},on:number)=>spec.maps?.find(map=>map.on===on)
export const withMap=<S extends {maps?:M[]},M extends OwnMap>(spec:S,map:M):S=>({...spec,maps:[...(spec.maps??[]).filter(item=>item.on!==map.on),map].sort((a,b)=>a.on-b.on)})
/** Back to the map that the base laid out. */
export function withoutMap<S extends WithMaps>(spec:S,on:number):S{
  const {maps,...rest}=spec,left=(maps??[]).filter(item=>item.on!==on)
  return (left.length?{...rest,maps:left}:rest) as S
}

/** One list of a map. */
export type Shelf={
  /** Its name in the map and the start of its ids. */
  key:string
  kind:(row:Row)=>string
  at:(row:Row)=>Spot
  put:(row:Row,x:number,y:number)=>Row
  box:(row:Row)=>Box
  fixed?:(row:Row)=>boolean
  /** Not for people, such as the walls at the end of a level. */
  hidden?:(row:Row)=>boolean
  path?:(row:Row)=>Spot|undefined
  wide?:(row:Row)=>Wide|undefined
  most:number
}
const rowsOf=(map:OwnMap,{key}:Shelf)=>map[key] as Row[]
export const idOf=(key:string,k:number)=>key+':'+k
export function pick(shelves:Shelf[],map:OwnMap,id:string){
  const [key,k]=id.split(':'),shelf=shelves.find(item=>item.key===key),row=shelf&&rowsOf(map,shelf)[Number(k)]
  return shelf&&row?{shelf,row,k:Number(k)}:undefined
}
export const itemsOf=(shelves:Shelf[],map:OwnMap,label:(kind:string,row:Row)=>string):Item[]=>shelves.flatMap(shelf=>rowsOf(map,shelf).flatMap((row,k):Item[]=>{
  if(shelf.hidden?.(row))return []
  const [x,y]=shelf.at(row),kind=shelf.kind(row),path=shelf.path?.(row),wide=shelf.wide?.(row)
  return [{id:idOf(shelf.key,k),kind,label:label(kind,row),x,y,box:shelf.box(row),fixed:!!shelf.fixed?.(row),...(path?{path}:{}),...(wide?{wide}:{})}]
}))
export const swapRow=<M extends OwnMap>(map:M,key:string,k:number,row?:Row):M=>({...map,[key]:(map[key] as Row[]).flatMap((item,j)=>j===k?row?[row]:[]:[item])})
export const addRow=<M extends OwnMap>(map:M,key:string,row:Row):M=>({...map,[key]:[...map[key] as Row[],row]})

/**
 * Every picture has to be drawn in time, so not everything can stand in one place. Whether so many
 * things are around a spot that one more is too much. A thing may leave a place that is even fuller.
 */
export function crowded(shelves:Shelf[],map:OwnMap,key:string,k:number,spot:Spot,far:number,most:number){
  const all=shelves.flatMap(shelf=>rowsOf(map,shelf).flatMap((row,n)=>shelf.key===key&&n===k?[]:[shelf.at(row)]))
  const near=([x,y]:Spot)=>all.filter(([u,v])=>Math.hypot(u-x,v-y)<far).length,count=near(spot),old=k<0?undefined:pick(shelves,map,idOf(key,k))
  return count>=most&&!(old&&count<=near(old.shelf.at(old.row)))
}
const spelled:Record<string,string>={palmtree:'Palm tree',deadtree:'Dead tree',haybale:'Hay bale',lamppost:'Lamp post'}
/** What people read for a kind of scenery. */
export const plainName=(kind:string)=>spelled[kind]??kind.charAt(0).toUpperCase()+kind.slice(1)
/** A flat picture: `zoom` pixels for one unit, with the place (cx, cy) at (u, v). */
export const flatLens=(cx:number,cy:number,zoom:number,u=480,v=270):Lens=>({
  see:(x,y)=>[u+(x-cx)*zoom,v+(y-cy)*zoom],find:(a,b)=>[cx+(a-u)/zoom,cy+(b-v)/zoom],scale:()=>zoom,
})
export type Eye=[x:number,y:number,z:number,tx:number,ty:number,tz:number,fov:number]
/**
 * A picture with depth, with the numbers of `camera(...)`. `plane` says where the things of the
 * map are: on the floor (y=0) or on a wall (z=0). One unit of the map is `unit` in the world,
 * and the place (x0, y0) of the map is its middle.
 */
export function deepLens([ex,ey,ez,tx,ty,tz,fov]:Eye,plane:'floor'|'wall',unit=1,x0=0,y0=0):Lens{
  const cross=(a:number[],b:number[])=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
  const norm=(a:number[])=>{const n=Math.hypot(...a);return a.map(v=>v/n)},dot=(a:number[],b:number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
  const ahead=norm([tx-ex,ty-ey,tz-ez]),right=norm(cross(ahead,[0,1,0])),up=cross(right,ahead),f=270/Math.tan(fov*Math.PI/360)
  const from=(x:number,y:number)=>plane==='floor'?[(x-x0)*unit-ex,-ey,(y-y0)*unit-ez]:[(x-x0)*unit-ex,-(y-y0)*unit-ey,-ez]
  return {
    see(x,y){const d=from(x,y),far=Math.max(.1,dot(d,ahead));return [480+dot(d,right)*f/far,270-dot(d,up)*f/far]},
    find(u,v){
      const ray=ahead.map((n,k)=>n+right[k]*(u-480)/f-up[k]*(v-270)/f),axis=plane==='floor'?1:2,way=-[ex,ey,ez][axis]/(ray[axis]||-1e-6),t=way>0?Math.min(way,400):400
      return [(ex+ray[0]*t)/unit+x0,(plane==='floor'?ez+ray[2]*t:-(ey+ray[1]*t))/unit+y0]
    },
    scale(x,y){return unit*f/Math.max(.1,dot(from(x,y),ahead))},
  }
}
