import type {Clip,ModelData} from '../models3d/format'
import {isModelSpec,type ModelPiece,type ModelSpec} from '../modelSpec'
import {buildFigure,type Figure,type Layer} from './build'
import {movesOf,type Turn} from './moves'
import type {Recipe,Vec} from './recipe'

const {sin,cos,max,min,abs,round}=Math
type Frame=number[]
const still:Frame=[1,0,0,0,0,1,0,0,0,0,1,0]
/** Three rows of a matrix. The second one happens first. */
const after=(a:Frame,b:Frame):Frame=>[0,4,8].flatMap(r=>[0,1,2,3].map(c=>a[r]*b[c]+a[r+1]*b[c+4]+a[r+2]*b[c+8]+(c===3?a[r+3]:0)))
/** Turns about X, then Y, then Z around a point, after growing it. */
function around(p:Vec,{turn=[0,0,0],slide=[0,0,0],grow=[1,1,1]}:Partial<Turn>):Frame{
  const [ca,cb,cc]=turn.map(cos),[sa,sb,sc]=turn.map(sin)
  const m=[cc*cb*grow[0],(cc*sb*sa-sc*ca)*grow[1],(cc*sb*ca+sc*sa)*grow[2],0,sc*cb*grow[0],(sc*sb*sa+cc*ca)*grow[1],(sc*sb*ca-cc*sa)*grow[2],0,-sb*grow[0],cb*sa*grow[1],cb*ca*grow[2],0]
  for(let r=0;r<3;r++)m[r*4+3]=p[r]+slide[r]-(m[r*4]*p[0]+m[r*4+1]*p[1]+m[r*4+2]*p[2])
  return m
}
/** How large a figure is drawn. A living one is as tall as the game asks, unless it is very long. */
function measure({box:{low,high},living}:Figure){
  const [w,h,d]=[0,1,2].map(k=>max(.01,high[k]-low[k]))
  return {scale:1/(living?max(h,w*.62,d*.68):max(w,h,d)),middle:living?0:(low[0]+high[0])/2,deep:(low[2]+high[2])/2,low:low[1]}
}
/** The figure in the same form as a model of the library. */
export function figureData(figure:Figure):ModelData{
  const {joints,near,far}=figure,{scale,middle,deep,low}=measure(figure)
  // Library models look along -Z and stand at -0.5.
  const place=([x,y,z]:number[]):Vec=>[-(x-middle)*scale,(y-low)*scale-.5,-(z-deep)*scale]
  const count=(near.at.length+far.at.length)/3,position=new Float32Array(count*3),normal=new Int8Array(count*3),coat=new Uint8Array(count*4)
  const moves=movesOf(figure),bones=moves.length?joints.length:0,pull=new Uint8Array(bones?count*3:0)
  let first=0
  const index=(layer:Layer)=>{
    const n=layer.at.length/3
    for(let i=0;i<n;i++){
      const k=first+i
      position.set(place(layer.at.slice(i*3,i*3+3)),k*3)
      const [x,y,z]=layer.up.slice(i*3,i*3+3)
      normal.set([-x,y,-z].map(v=>round(max(-1,min(1,v))*127)),k*3)
      coat.set([...layer.paint.slice(i*3,i*3+3),layer.glow[i]?128:0],k*4)
      if(bones)pull.set([layer.pull[i*3],layer.pull[i*3+1],round(layer.pull[i*3+2]*255)],k*3)
    }
    const list=Uint32Array.from(layer.tris,v=>v+first)
    first+=n
    return count<65536?Uint16Array.from(list):list
  }
  const nearList=index(near),farList=index(far),clips=new Map<string,Clip>(),rows:number[]=[]
  // The moves were made for a figure that looks along +Z at its own size.
  const inward:Frame=[-1/scale,0,0,middle,0,1/scale,0,.5/scale+low,0,0,-1/scale,deep],outward:Frame=[-scale,0,0,middle*scale,0,scale,0,-low*scale-.5,0,0,-scale,deep*scale]
  for(const {name,seconds,loop,frames,pose,falls} of moves){
    clips.set(name,{name,seconds,loop,frames,start:rows.length/12/Math.max(1,bones)})
    for(let f=0;f<frames;f++){
      const t=f/(frames-1),made:Frame[]=[]
      let slide:Frame=still
      for(const joint of joints){
        const own=pose(joint,loop&&f===frames-1?0:t),pivot=falls&&joint.parent<0?[joint.pivot[0],low,joint.pivot[2]] as Vec:joint.pivot
        const frame=own?around(pivot,own):still
        if(joint.parent<0){made.push(frame);slide=falls?frame:around(pivot,{slide:own?.slide})}
        // Legs stay under the body while it leans over them.
        else made.push(after(joint.kind==='leg'&&!joint.lower?slide:made[joint.parent],frame))
      }
      for(const frame of made)rows.push(...after(outward,after(frame,inward)))
    }
  }
  return {corners:count,near:nearList,far:farList,position,normal,coat,pull,bones,poses:Float32Array.from(rows),clips,paint:0}
}

const known=new WeakMap<object,ModelData>()
export function recipeModel(recipe:Recipe):ModelData{
  let made=known.get(recipe)
  if(!made)known.set(recipe,made=figureData(buildFigure(recipe)))
  return made
}

/** The same figure for the parts of the site that know six joints and flat colors. */
export function recipeSpec(recipe:Recipe):ModelSpec|undefined{
  const {joints,near,far,box,living}=buildFigure(recipe),count=(layer:Layer)=>layer.tris.length*3
  const layer=count(near)<=52_000?near:far
  if(count(layer)>54_000)return
  const tall=box.high[1]-box.low[1],wide=max(box.high[0],-box.low[0],box.high[2],-box.low[2]),scale=min(105/max(.01,tall),62/max(.01,wide))
  const fours=joints.some(j=>j.kind==='leg'&&j.pair>=2)
  const jointOf=(k:number):ModelPiece['joint']=>{
    const {kind,side,pair}=joints[k],left=side>0
    if(!living||pair>2)return 'body'
    if(kind==='head')return 'head'
    if(kind==='leg')return fours&&pair<2?left?'leftArm':'rightArm':left?'leftLeg':'rightLeg'
    if(kind==='arm'&&!fours)return left?'leftArm':'rightArm'
    return 'body'
  }
  type Bin={joint:ModelPiece['joint'];glow:boolean;color:Vec;n:number;points:number[]}
  const bins=new Map<string,Bin>()
  for(let k=0;k<layer.tris.length;k+=3){
    const three=layer.tris.slice(k,k+3),joint=jointOf(joints[layer.pull[three[0]*3]].parent>0?joints[layer.pull[three[0]*3]].parent:layer.pull[three[0]*3]),glow=!!layer.glow[three[0]]
    const color=[0,1,2].map(c=>round(three.reduce((sum,i)=>sum+layer.paint[i*3+c],0)/3)) as Vec,key=joint+glow+color.map(v=>v>>4)
    const bin=bins.get(key)??{joint,glow,color:[0,0,0],n:0,points:[]}
    bin.color=bin.color.map((v,c)=>v+color[c]) as Vec;bin.n++
    for(const i of three)bin.points.push(...[layer.at[i*3]*scale,(layer.at[i*3+1]-box.low[1])*scale-60,layer.at[i*3+2]*scale].map(v=>round(max(-64,min(64,v))*10)/10))
    bins.set(key,bin)
  }
  const list=[...bins.values()].map(b=>({...b,color:b.color.map(v=>v/b.n) as Vec}))
  // Forty parts are the limit, so the most alike colors of one joint become one.
  while(list.length>40){
    let best={a:0,b:1,d:Infinity}
    for(let a=0;a<list.length;a++)for(let b=a+1;b<list.length;b++)if(list[a].joint===list[b].joint){
      const d=list[a].color.reduce((sum,v,c)=>sum+abs(v-list[b].color[c]),0)*min(list[a].n,list[b].n)+(list[a].glow===list[b].glow?0:1e5)
      if(d<best.d)best={a,b,d}
    }
    const [other]=list.splice(best.b,1),mine=list[best.a],n=mine.n+other.n
    mine.color=mine.color.map((v,c)=>(v*mine.n+other.color[c]*other.n)/n) as Vec;mine.n=n
    for(const v of other.points)mine.points.push(v)
  }
  const parts=list.filter(b=>b.points.some(v=>v!==b.points[0])).map(({joint,glow,color,points}):ModelPiece=>({shape:'box',joint,glow,color:'#'+color.map(v=>round(v).toString(16).padStart(2,'0')).join(''),
    x:0,y:60,z:0,w:1,h:1,d:1,rx:0,ry:0,rz:0,vertices:points}))
  const spec:ModelSpec={version:2,parts}
  return isModelSpec(spec)?spec:undefined
}
