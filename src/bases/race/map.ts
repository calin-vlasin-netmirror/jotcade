import {blend,type Raw} from '../common'
import {decorAt,decorFigures,hasFront,round,sceneryChoices} from '../kit'
import {addRow,between,crowded,deepLens,flatLens,idOf,intakeRows,itemsOf,namedIn,numbers,ownMap,pick,plainName,swapRow,tidy,withMap,type Choice,type Done,type MapDesk,type OwnMap,type Row,type Shelf,type Spot} from '../place'
import {onRound} from './cup'
import {layout} from './layout'
import {closeTo,spot,trackOf,type Track} from './tracks'
import {flatCamera,type RaceSpec} from './types'

// What a person can move, add and take away beside and on a track. The road
// itself stays: its shape is chosen in the quick edits and in the chat.
export type TrackMap=OwnMap&{
  /** [kind, distance along the track, distance to its right, which obstacle] */
  things:Row[]
  /** [figure, x, y, size, color, turn] */
  decor:Row[]}
/** The most that a person can add. A long track may come with a little more. */
const most={things:60,decor:66}
const lying=['ramp','boost','slick','box','prize','block'] as const
/** What this game has on its road. The rest would do nothing there. */
const may=(spec:RaceSpec,kind:string)=>kind==='box'?spec.fuel==='box':kind==='prize'?!!spec.prize&&spec.goal!=='deliver':kind==='block'?spec.blocks.length>0:true
const kindOf=({track,camera}:RaceSpec)=>[track.shape,track.length,flatCamera(camera)?'2d':'3d'].join(' ')
export function cleanTrackMap(spec:RaceSpec,raw:Raw,on:number):TrackMap|undefined{
  const now=raceOn(spec,on),of=kindOf(now)
  if(raw.of!==of)return
  const known=[...spec.figures.map(item=>item.id),...decorFigures],named=namedIn(raw),road=trackOf(now,named),side=road.width*.42
  // The road may have become wider or narrower since then.
  return {on,of,named,
    things:intakeRows(raw.things,100,b=>lying.some(kind=>kind===b[0])&&numbers(b,1,4)&&may(spec,String(b[0]))&&(b[0]!=='block'||Number.isInteger(b[3])&&+b[3]>=0&&+b[3]<spec.blocks.length)?[b[0],b[1],Math.abs(+b[2])>side?round(between(+b[2],-side,side)):b[2],b[3]]:undefined),
    decor:intakeRows(raw.decor,80,d=>d.length===6&&known.includes(String(d[0]))&&[1,2,3,5].every(k=>typeof d[k]==='number')&&+d[3]>=1&&+d[3]<=120&&/^#[0-9a-f]{6}$/.test(String(d[4]))?closeTo(road,+d[1],+d[2]).far<road.width/2+2?[d[0],...aside(road,+d[1],+d[2]),...d.slice(3)]:d:undefined)}
}
export const raceOn=(spec:RaceSpec,on:number)=>on?onRound(spec,spec.cup!.rounds[on-1],on+1):spec
const roadOf=(spec:RaceSpec,on:number)=>trackOf(raceOn(spec,on),ownMap(spec,on)?.named)
export function openTrack(spec:RaceSpec,on:number,road:Track):TrackMap{
  const own=ownMap(spec,on)
  if(own)return own
  const {things,decor}=layout(raceOn(spec,on),road,on)
  return {on,of:kindOf(raceOn(spec,on)),named:raceOn(spec,on).title,things:things.map(({k,d,o,n})=>[k,d,o,n]),decor:decor.map(({k,x,y,z,c,r})=>[k,x,y,z,c,r])}
}
const names:Record<string,string>={ramp:'Ramp',boost:'Boost',slick:'Slippery spot',box:'Surprise box'}
const boxes:Record<string,number>={ramp:1.9,boost:1.4,slick:1.8,box:1.2,prize:1.1,block:1.3}
/** The part of a track where things may lie: not on the grid, where everybody starts. */
const free=(road:Track,d:number)=>between(d,road.gap*4,road.length-road.gap*6)
function shelvesOf(spec:RaceSpec,road:Track):Shelf[]{
  const flat=flatCamera(spec.camera)
  return [
    {key:'decor',kind:()=>'decor',at:d=>[+d[1],+d[2]],put:(d,x,y)=>[d[0],x,y,...d.slice(3)],box:d=>{const z=flat?+d[3]/27:+d[3]*.5;return flat?[-z,-z,z,z]:[-z,-z*1.5,z,z*.4]},most:most.decor},
    {key:'things',kind:b=>b[0]==='block'?'block'+b[3]:String(b[0]),at:b=>{const {x,y}=spot(road,+b[1],+b[2]);return [tidy(x),tidy(y)]},
      put:(b,x,y)=>{const {d,o}=closeTo(road,x,y),side=road.width*.42;return [b[0],round(free(road,d)),round(between(o,-side,side)),b[3]]},
      box:b=>{const r=boxes[String(b[0])];return [-r,-r,r,r]},most:most.things},
  ]
}
/** Scenery stands beside the road, never on it. */
function aside(road:Track,x:number,y:number):Spot{
  const room=road.width/2+3.5
  for(let k=0;k<6;k++){
    const {d,o,far}=closeTo(road,x,y)
    if(far>=room)return [tidy(x),tidy(y)]
    const at=spot(road,d,(o<0?-1:1)*(room+.3+k*2.5))
    x=at.x;y=at.y
  }
  return [tidy(x),tidy(y)]
}
const edges=({rows}:Track)=>{const xs=rows.map(p=>p[0]),ys=rows.map(p=>p[1]);return {x0:Math.min(...xs)-42,y0:Math.min(...ys)-42,x1:Math.max(...xs)+42,y1:Math.max(...ys)+42}}
function fit(spec:RaceSpec,road:Track,map:TrackMap,key:string,row:Row,x:number,y:number,k=-1):Row|string{
  const shelves=shelvesOf(spec,road),shelf=shelves.find(item=>item.key===key)!,{x0,y0,x1,y1}=edges(road)
  const next=shelf.put(row,...(key==='decor'?aside(road,between(x,x0+4,x1-4),between(y,y0+4,y1-4)):[x,y] as Spot)),[u,v]=shelf.at(next)
  return crowded(shelves,map,key,k,[u,v],30,34)?'There is too much here already.':next
}
const scenery=(spec:RaceSpec,on:number)=>sceneryChoices(raceOn(spec,on).track.decor,flatCamera(spec.camera))
const label=(spec:RaceSpec,kind:string,row?:Row)=>names[kind]??(kind==='prize'?spec.prize!.name:kind.startsWith('block')?spec.blocks[+kind.slice(5)].name:plainName(String(row?.[0]??kind)))
function lay(spec:RaceSpec,road:Track,map:TrackMap,key:'things'|'decor',row:Row,x:number,y:number):Done<RaceSpec>|string{
  if(map[key].length>=most[key])return 'There is no room for more of these on the track.'
  const next=fit(spec,road,map,key,row,x,y)
  return typeof next==='string'?next:{spec:withMap(spec,addRow(map,key,next)),id:idOf(key,map[key].length)}
}
const gone='This is no longer on the map.'
/** Something is left to collect, or the game could not be won. */
const last=(spec:RaceSpec,map:TrackMap,row:Row)=>spec.goal==='collect'&&row[0]==='prize'&&map.things.filter(b=>b[0]==='prize').length<2
export const raceDesk:MapDesk<RaceSpec>={
  names:({cup})=>cup?[cup.name,...cup.rounds.map(item=>item.name)]:['The track'],
  sheet(spec,on){
    const road=roadOf(spec,on),map=openTrack(spec,on,road)
    const {x,y}=spot(road,8,0)
    return {...edges(road),first:[x,y],step:.5,ways:[{points:road.rows.map(([x,y]):Spot=>[x,y]),wide:road.width,closed:true}],
      items:itemsOf(shelvesOf(spec,road),map,(kind,row)=>label(spec,kind,row)).map(item=>{
        const [key,k]=item.id.split(':')
        return key==='things'&&last(spec,map,map.things[+k])?{...item,fixed:true}:item
      })}
  },
  choices(spec,on){
    return [...lying.filter(kind=>kind!=='block'&&may(spec,kind)).map((kind):Choice=>({kind,label:label(spec,kind)})),...spec.blocks.map(({name},k):Choice=>({kind:'block'+k,label:name})),
      ...scenery(spec,on).map(({kind,more},k):Choice=>({kind:'decor'+k,label:plainName(kind),more}))]
  },
  move(spec,on,id,x,y){
    const road=roadOf(spec,on),map=openTrack(spec,on,road),found=pick(shelvesOf(spec,road),map,id)
    if(!found)return gone
    const next=fit(spec,road,map,found.shelf.key,found.row,x,y,found.k)
    return typeof next==='string'?next:{spec:withMap(spec,swapRow(map,found.shelf.key,found.k,next)),id}
  },
  add(spec,on,kind,x,y){
    const now=raceOn(spec,on),road=roadOf(spec,on),map=openTrack(spec,on,road),n=+kind.slice(5),flat=flatCamera(spec.camera)
    if(kind.startsWith('decor')){
      const figure=scenery(spec,on)[n]?.kind
      if(!figure)return 'This game has no such thing.'
      const [k,turn]=decorAt(figure,flat,2)
      return lay(spec,road,map,'decor',[k,0,0,flat?58:hasFront(figure)?6.4:4.6,blend(now.track.pattern,[spec.look.good,spec.look.accent,now.track.kerb][n%3],.5),turn],x,y)
    }
    const block=kind.startsWith('block'),what=block?'block':kind
    if(!lying.some(one=>one===what)||!may(spec,what)||block&&!spec.blocks[n])return 'This game has no such thing.'
    return lay(spec,road,map,'things',[what,0,0,block?n:0],x,y)
  },
  copy(spec,on,id,x,y){
    const road=roadOf(spec,on),map=openTrack(spec,on,road),found=pick(shelvesOf(spec,road),map,id)
    return found?lay(spec,road,map,found.shelf.key as 'things',found.row,x,y):gone
  },
  remove(spec,on,id){
    const road=roadOf(spec,on),map=openTrack(spec,on,road),found=pick(shelvesOf(spec,road),map,id)
    return !found?gone:found.shelf.key==='things'&&last(spec,map,found.row)?'Something must be left to collect. You can move it.':{spec:withMap(spec,swapRow(map,found.shelf.key,found.k))}
  },
  // The picture looks from above, also when the game follows the car.
  seen:spec=>({...spec,camera:flatCamera(spec.camera)?'top2d':'high3d'}),
  still:(spec,on)=>(on?`let q9=round_${on+1}();s.look=q9.look;s.track=q9.track;s.gap=q9.gap;s.long=q9.long;s.things=q9.things;s.decor=q9.decor;s.signs=q9.signs;${new Set([spec.track.floor,...spec.cup!.rounds.map(item=>item.floor)]).size>1?'s.floor=q9.floor;':''}`:'')+
    's.phase=1;s.mid=270;s.p.fall=5;s.rivals=[];s.cars=[];s.stop=null;',
  // A sign stays at its box, also when that lies outside of the picture.
  shape:source=>source.replace("tag('?',b.x,b.y,26,l.onAccent)","text('?',seenX(b.x,b.y),seenY(b.x,b.y),26,l.onAccent)"),
  look(spec,_,x,y){
    return flatCamera(spec.camera)?{state:{cx:x,cy:y},lens:flatLens(x,y,13.5)}:{state:{cx:x,cy:y},lens:deepLens([x,25,y+19,x,0,y-1.5,44],'floor')}
  },
}
