import {Color,Matrix4,type PerspectiveCamera,type Scene,Vector3} from 'three'
import {crowd,type Crowd,type Member} from '../../models3d/crowd'
import type {Clip,ModelData} from '../../models3d/format'
import {readyModel} from '../../models3d/library'
import type {DrawArg} from './api'
import {bounded as n} from './drawing'
import {feet} from './modelSwaps'

type Actor={x:number;y:number;z:number;size:number;speed:number;lift:number;clip:string;phase:number;frame:number;old:number;blend:number;claimed:boolean}
// What to show when a model has no clip of the asked name.
const instead:Record<string,string[]>={walk:['run'],run:['walk'],attack:['cast'],cast:['attack'],block:[],hit:[],die:[],cheer:['jump'],jump:[],open:[]}
const oneShot=new Set(['hit','die','open','cheer'])
const nominal:Record<string,number>={walk:.9,run:2.4}

// Draw commands carry no identity. A body near the place where one of its kind
// stood a moment ago is taken for the same one. That only chooses its motion.
export function libraryActors(world:Scene,camera:PerspectiveCamera){
  const crowds=new Map<string,{crowd:Crowd;actors:Actor[];next:Actor[];turn:number;idle:number}>()
  const at=new Matrix4(),place=new Vector3(),tint=new Color(),turned=new Matrix4()
  let seconds=0,step=-1,detail=1,lines=720,own:ReadonlyMap<string,ModelData>|undefined
  function pick(clips:Map<string,Clip>,name:string){
    if(clips.has(name))return name
    return instead[name]?.find(other=>clips.has(other))??'idle'
  }
  function follow(actors:Actor[],order:number,x:number,y:number,z:number,size:number){
    if(step<0)return
    const reach=(size*.6+step*size*12)**2
    const near=(a:Actor|undefined)=>a&&!a.claimed?(a.x-x)**2+(a.y-y)**2+(a.z-z)**2:Infinity
    let best=actors[order],gap=near(best)
    if(gap>reach||gap>size*size*.02)for(const a of actors){const d=near(a);if(d<gap){best=a;gap=d}}
    if(gap>reach)return
    best.claimed=true
    return best
  }
  return {
    ready:(kind:string)=>!!own?.has(kind)||!!readyModel(kind),
    /** `figures`: models that were made for this game. They come before the library. */
    start(time:number,level:string,height:number,figures?:ReadonlyMap<string,ModelData>){
      if(figures!==own){
        for(const {crowd} of crowds.values())crowd.dispose()
        crowds.clear();own=figures
      }
      const gap=time-seconds
      step=gap>=0&&gap<.5?gap:-1
      seconds=time;lines=height
      detail=level==='Low'?.45:level==='Medium'?.8:1.25
      for(const item of crowds.values()){item.crowd.start();item.next=[];item.turn=0;for(const a of item.actors)a.claimed=false}
    },
    put(a:readonly DrawArg[],color:string){
      const kind=String(a[0]),made=own?.get(kind),data=made??readyModel(kind),size=n(a[4],10000)
      if(!data||size<=0)return
      let item=crowds.get(kind)
      if(!item){item={crowd:crowd(world,data),actors:[],next:[],turn:0,idle:0};item.crowd.start();crowds.set(kind,item)}
      // Every figure made to order stands at half its size below its middle.
      const low=made?feet[kind]??.5:.5
      const x=n(a[1]),y=n(a[2])+size*(.5-low),z=n(a[3]),order=item.turn++
      at.makeScale(size,size,size).premultiply(turned.makeRotationY(n(a[6]))).setPosition(x,y,z)
      tint.setStyle(color)
      const strength=tint.r>.985&&tint.g>.985&&tint.b>.985?0:1
      const away=place.set(x,y,z).distanceTo(camera.position)
      const tall=size/Math.max(.01,away*Math.tan(camera.fov*Math.PI/360)*2)*lines
      const member:Member={from:0,to:0,mix:0,flash:0,tint,strength,far:tall*detail<(order>40?170:80)}
      if(data.bones){
        const before=follow(item.actors,order,x,y,z,size)
        const actor:Actor=before??{x,y,z,size,speed:0,lift:0,clip:'',phase:0,frame:0,old:0,blend:1,claimed:true}
        if(before&&step>0){
          const move=Math.hypot(x-before.x,z-before.z)/size/step,rise=Math.abs(y-before.y)/size/step
          actor.speed+=(move-actor.speed)*.35
          actor.lift+=(rise-actor.lift)*.5
        }
        const asked=typeof a[7]==='string'?a[7]:''
        const own=asked||(actor.lift>.9&&data.clips.has('jump')?'jump':actor.speed>1.7?'run':actor.speed>.16?'walk':'idle')
        const name=pick(data.clips,own),clip=data.clips.get(name)!
        if(name!==actor.clip){
          // Loops of a crowd start at different moments, single moves at once.
          actor.phase=clip.loop?Math.abs(Math.sin(x*12.9898+z*78.233))*clip.seconds:0
          actor.old=actor.frame
          actor.blend=actor.clip?0:1
          actor.clip=name
        }else if(step>0){
          const pace=nominal[name],rate=pace&&!asked?Math.min(1.7,Math.max(.6,actor.speed/pace)):1
          actor.phase+=step*rate
          actor.blend=Math.min(1,actor.blend+step/(clip.loop?.16:.08))
        }
        const span=clip.seconds||1,repeat=clip.loop||!oneShot.has(name)
        const share=repeat?actor.phase/span%1:Math.min(1,actor.phase/span)
        const frame=clip.start+share*(clip.frames-1)
        actor.frame=Math.round(frame)
        if(actor.blend<1){member.from=actor.old;member.to=actor.frame;member.mix=actor.blend}
        else{member.from=Math.floor(frame);member.to=Math.min(clip.start+clip.frames-1,member.from+1);member.mix=frame-member.from}
        if(name==='hit')member.flash=Math.max(0,1-actor.phase/.16)
        Object.assign(actor,{x,y,z,size})
        item.next.push(actor)
      }
      item.crowd.add(at,member)
    },
    finish(){
      for(const [kind,item] of crowds){
        item.crowd.finish()
        item.actors=item.next
        // Let go of a model that the scene has not shown for a while.
        item.idle=item.turn?0:item.idle+1
        if(item.idle>900){item.crowd.dispose();crowds.delete(kind)}
      }
    },
    clear(){for(const {crowd} of crowds.values())crowd.dispose();crowds.clear();own=undefined;step=-1},
    dispose(){this.clear()},
  }
}
