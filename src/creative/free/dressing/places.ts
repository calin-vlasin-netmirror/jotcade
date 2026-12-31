import {isLibraryKind} from '../../../models3d/names'
import type {SceneCommand} from '../api'
import type {Kit,Pick} from './kits'
import {bright,hex,mix,rgb} from './paint'
import {around,even,facing,fence,scatter,type Area,type Detail} from './plan'
import {boxOf,girth,random,type Chunk,type Note,type Random,type Thing} from './stage'

// How each kind of game shows its place. A reader finds the ground in the
// commands of a frame, plans what stands around it, and says which commands
// the furnished place takes over.
export type Seen={
  /** Changes when the place does. */
  key:string
  build:()=>Chunk[]
  /** Its parts keep their names while the camera moves on. */
  steady?:boolean
  /** How far a way has come towards the camera. */
  move?:number
  /** The kit of a place that differs from the first one. */
  kit?:Kit
  /** The colour of its ground as it is now. */
  ground?:string
  filter:(c:SceneCommand)=>SceneCommand|SceneCommand[]|undefined}
export type Reader=(commands:readonly SceneCommand[],detail:Detail)=>Seen|undefined

export const num=(v:unknown)=>typeof v==='number'?v:0
export const near=(a:unknown,b:number,by=.002)=>Math.abs(num(a)-b)<by
type Skin=SceneCommand['material']
/** The ground of a floor, drawn for a wide view. */
export const skins:Record<string,Skin>={tufts:'turf',grass:'turf',snow:'drift',soil:'earth',dots:'earth',sand:'sand'}
/** Floors that plants grow on, and the colour that these have there. */
export const soft=new Set<Skin>(['turf','drift','earth','sand'])
export const grassOn=(ground:string,kit:Kit)=>{
  const own=rgb(ground),leaf=rgb(kit.leaf),share=Math.min(1.6,bright(own)/Math.max(.05,bright(leaf)))
  return hex(mix(own,[leaf[0]*share,leaf[1]*share,leaf[2]*share],.4).map(v=>v*.9) as typeof own)
}
/** Simple shapes that the library draws better. */
const finer:Record<string,(kit:Kit)=>string>={tree:kit=>kit.rows?'planter':kit.tall[0][0],rock:kit=>kit.pillar==='haybale'?'boulder':kit.pillar??'boulder',mushroom:()=>'toadstools',
  sprout:()=>'fern',crate:()=>'woodcrate',chest:()=>'treasure',tower:()=>'keep',lantern:kit=>kit.post?.[0]??'lamppost'}
export const finerOf=(name:string,kit:Kit)=>isLibraryKind(name)?name:finer[name]?.(kit)
/** A decoration of the game itself, as the library shows it. The first sizes are those of the simple shapes. */
export function ownThing(c:SceneCommand,kit:Kit):Thing|undefined{
  const from=String(c.args[0]),kind=finerOf(from,kit),size=num(c.args[4])
  if(!kind)return
  const tall=isLibraryKind(from)?1:from==='tree'?1.4:from==='lantern'?1.2:.8
  const thing=even(kind,size*tall,{x:num(c.args[1]),y:num(c.args[2])-size/2,z:num(c.args[3]),yaw:num(c.args[6])})
  // A colour that the creator chose for it stays visible.
  return {...thing,leaf:isLibraryKind(from)?undefined:String(c.args[5])}
}
/** What stands in front of a place must not hide it. */
const lower=(t:Thing,most:number):Thing=>{const f=Math.min(1,most/(boxOf(t.kind)[1]*t.sy));return {...t,sx:t.sx*f,sy:t.sy*f,sz:t.sz*f}}
const list=(things:(Thing|undefined)[])=>things.filter((t):t is Thing=>!!t)
export const chunk=(key:string,things:Thing[],shadow:boolean):Chunk=>{
  const x=things.reduce((n,t)=>n+t.x,0)/(things.length||1),z=things.reduce((n,t)=>n+t.z,0)/(things.length||1)
  return {key,things,x,z,reach:Math.max(1,...things.map(t=>Math.hypot(t.x-x,t.z-z)+Math.max(t.sx,t.sy,t.sz))),shadow}
}
const spotsOf=(commands:readonly SceneCommand[])=>commands.map(c=>[c.args[0],num(c.args[1]).toFixed(1),num(c.args[2]).toFixed(1),num(c.args[3]).toFixed(1)].join(' ')).join()

/** A field between four fences. */
export function arena(note:Note,kit:Kit):Reader{
  const skin=skins[note.floor],decor=new Set(note.decor)
  return (commands,detail)=>{
    const base=commands.find(c=>c.op==='box'&&c.material&&near(c.args[0],0)&&near(c.args[1],-.25)&&near(c.args[2],0)&&near(c.args[4],.5))
    if(!base)return
    const w=num(base.args[3])-13,h=num(base.args[5])-13
    if(w<8||h<8||w>80||h>80)return
    // A hard floor ends at the fence, and the land of the theme begins there.
    const mine=skin??base.material!,grows=soft.has(mine),apart=!grows&&mine!=='glass',x=w/2,z=h/2
    const isDecor=(c:SceneCommand)=>c.op==='model'&&decor.has(String(c.args[0]))&&(Math.abs(num(c.args[1]))>x||Math.abs(num(c.args[3]))>z)
    const isPillar=(c:SceneCommand)=>c.op==='cylinder'&&!c.material&&near(c.args[1],.9)&&near(c.args[4],1.8)&&num(c.args[3])>.6
    const ground=String(base.args[6]),own=commands.filter(isDecor),pillars=kit.pillar?commands.filter(isPillar):[]
    const rail=(c:SceneCommand)=>c.op==='box'&&!c.material&&(near(c.args[1],.25)&&near(c.args[4],.5)||near(c.args[1],.12)&&near(c.args[4],.24))
      &&(near(c.args[3],w)&&near(c.args[5],.3)&&near(Math.abs(num(c.args[2])),z)||near(c.args[5],h)&&near(c.args[3],.3)&&near(Math.abs(num(c.args[0])),x))
    return {
      key:['arena',w,h,spotsOf(own),spotsOf(pillars)].join(),ground,
      build(){
        const next=random(note.title+'place'),lane=note.floor==='tufts'
        const posts=pillars.map((c):Thing=>{
          const kind=kit.pillar!,box=boxOf(kind),r=num(c.args[3]),tall=box[1]>.9?2.3:Math.min(2,box[1]*2*r/Math.max(box[0],box[2])*1.25)
          return {kind,x:num(c.args[0]),y:0,z:num(c.args[2]),sx:2*r/box[0],sy:tall/box[1],sz:2*r/box[2],yaw:0}
        })
        return around({x0:-x,x1:x,z0:-z,z1:z},kit,next,detail,{own:[...list(own.map(c=>ownThing(c,kit))).map(t=>t.z>z?lower(t,1.5):t),...posts],grass:grows?grassOn(ground,kit):undefined,
          inside:(u,v)=>(!lane||Math.abs(u)>1.6&&Math.abs(v)>1.6&&u*u+v*v>12)&&!posts.some(t=>(t.x-u)**2+(t.z-v)**2<(t.sx/2+.3)**2)&&Math.abs(u)<x-.4&&Math.abs(v)<z-.4})
      },
      filter(c){
        if(c===base)return apart?[{...c,args:[0,-.25,0,w+.5,.5,h+.5,c.args[6]]},{op:'box',material:kit.soil[0],args:[0,-.33,-6,w+100,.5,h+90,kit.soil[1]]}]:
          {...c,material:mine,args:[0,-.25,-6,w+100,.5,h+90,c.args[6]]}
        if(isDecor(c)&&finerOf(String(c.args[0]),kit)||kit.pillar&&isPillar(c))return
        if(kit.pillar&&c.op==='cylinder'&&near(c.args[1],1.84)&&near(c.args[4],.12))return
        if(rail(c))return kit.fence?undefined:{...c,args:[c.args[0],num(c.args[1])*.5,c.args[2],c.args[3],num(c.args[4])*.5,c.args[5],c.args[6]]}
        if(note.floor==='tufts'){
          if(c.op==='cone'&&num(c.args[3])<=.0701&&num(c.args[4])<=.3401)return
          if(c.op==='box'&&near(c.args[4],.03)&&num(c.args[1])<.03)return {...c,material:'earth'}
        }
        return c
      },
    }
  }
}

/** Islands and shores, where a place lies in the water. */
function shore(field:Area,kit:Kit,next:Random,detail:Detail,level:number,keep:{x:number;z:number;r:number}[]):Chunk[]{
  const {x0,x1,z0,z1}=field,out:Thing[]=[],far:Thing[]=[],taken=[...keep]
  const green=kit.tall.filter(p=>!/crag|monolith|column|flats|highrise|apartments|townhouse|residence|corner|bakery|shop/.test(p[0])),trees:readonly Pick[]=green.length?green:[['palmtree',3.4,5]]
  const outside=(x:number,z:number,r:number)=>x+r<x0-.3||x-r>x1+.3||z+r<z0-.3||z-r>z1+.3
  const island=(x:number,z:number,size:number)=>{
    const r=size/2
    if(!outside(x,z,r+1)||z>z1-2||taken.some(t=>(t.x-x)**2+(t.z-z)**2<(t.r+r)**2))return
    taken.push({x,z,r})
    const ground=even('sandbar',size,{x,z,y:level-.02,yaw:next()*6.283});ground.sy=size*1.4;far.push(ground)
    for(let k=0;k<2+size/3;k++){const p=k%3===2?kit.low[0]:trees[Math.floor(next()*trees.length)],a=next()*6.283,d=r*.5*Math.sqrt(next());far.push(even(p[0],(p[1]+(p[2]-p[1])*next())*.85,{x:x+Math.cos(a)*d,z:z+Math.sin(a)*d,y:level+.04*size,yaw:next()*6.283,far:true}))}
  }
  for(let k=0;k<Math.round(26*detail.many);k++)island(x0-22+next()*(x1-x0+44),z0-24+next()*(z1-z0+22),4+next()*5)
  const wet:readonly Pick[]=[['boulder',.8,1.9,4],['rocks',.9,1.5,2],['reeds',.7,1.1,3],['lilypad',.5,.9,3]]
  scatter(out,taken,next,wet,{area:{x0:x0-6,x1:x1+6,z0:z0-5,z1:z1+5},tries:Math.round(170*detail.many),room:outside,gap:.1})
  for(const t of out)t.y=t.kind==='lilypad'?level+.01:level-.12*t.sy
  return [...out.length?[chunk('near',out,true)]:[],...far.length?[chunk('wide',far,false)]:[]]
}

/** A place of a story: open country, a town, a room or a deck above nothing. */
export function story(note:Note,kits:(ground:string)=>Kit):Reader{
  return (commands,detail)=>{
    const base=commands.find(c=>c.op==='box'&&c.material&&near(c.args[1],-.25)&&near(c.args[4],.5)&&near(num(c.args[0])*2,num(c.args[3]))&&near(num(c.args[2])*2,num(c.args[5])))
    if(!base)return
    const w=num(base.args[3]),h=num(base.args[5]),ground=String(base.args[6]),place=note.places.find(p=>p.ground?.toLowerCase()===ground.toLowerCase())
    if(!place||w<5||h<5)return
    const kit=kits(ground),mine=skins[place.floor??'']??base.material!,grows=soft.has(mine)&&place.floor!=='carpet',{edge}=place
    // The thin boxes along the sides leave a gap at every gate.
    const sideOf=(c:SceneCommand)=>c.op!=='box'||c.material||c.args.length>7?'':near(c.args[2],-.15)&&near(c.args[5],.3)?'n':near(c.args[2],h+.15)&&near(c.args[5],.3)?'s':near(c.args[0],-.15)&&near(c.args[3],.3)?'w':near(c.args[0],w+.15)&&near(c.args[3],.3)?'e':''
    const out=(c:SceneCommand,at:number)=>num(c.args[at])<-.5||num(c.args[at])>w+.5||num(c.args[at+2])<-.5||num(c.args[at+2])>h+.5
    const walls=commands.filter(sideOf),open=edge==='trees'||edge==='rocks',border=mix(rgb(place.border??ground),rgb(ground),.45)
    const land=hex(mix(rgb(ground),rgb(place.border??ground),.22)),outer:Skin=grows?mine:kit.soil[0],outerColor=grows?land:kit.soil[1]
    // A long wall in the back only comes in parts when the camera moves on.
    return {
      key:['story',w,h,ground,edge].join(),kit,ground,
      build(){
        const next=random(note.title+ground),field={x0:0,x1:w,z0:0,z1:h},things:Thing[]=[],gates:{x:number;z:number;r:number}[]=[]
        const posts=commands.filter(c=>c.op==='cylinder'&&near(c.args[1],.9)&&near(c.args[3],.16)&&near(c.args[4],1.9))
        for(let k=0;k+1<posts.length;k+=2){
          const x=(num(posts[k].args[0])+num(posts[k+1].args[0]))/2,z=(num(posts[k].args[2])+num(posts[k+1].args[2]))/2,dx=x<.5?-1:x>w-.5?1:0,dz=dx?0:z<h/2?-1:1
          for(let n=0;n<7;n++)gates.push({x:x+dx*n*1.6,z:z+dz*n*1.6,r:1.5})
        }
        const inside=(x:number,z:number)=>x>.5&&x<w-.5&&z>.5&&z<h-.5&&!gates.some(g=>(g.x-x)**2+(g.z-z)**2<2.4)&&Math.hypot(x-w/2,z-h/2)>2
        const grass=grows?grassOn(ground,kit):undefined
        if(edge==='wall'){
          // Things on the back wall. They never stand where people walk.
          const hung:readonly Pick[]=place.floor==='metal'?[['bars',1.2,1.3],['solarpanel',1.4,1.6]]:place.floor==='stone'?[['banner',1.5,1.7,3],['emblem',1,1.2],['torch',.9,1,2]]:[['window',1.3,1.4,3],['shelf',1.2,1.3,2],['emblem',.9,1.1],['banner',1.4,1.6]]
          for(const c of walls.filter(c=>sideOf(c)==='n')){
            const long=num(c.args[3]),from=num(c.args[0])-long/2
            for(let x=from+1.4;x<from+long-1.2;x+=2.6+next()*1.4){const p=hung[Math.floor(next()*hung.length)],size=p[1]+(p[2]-p[1])*next();things.push(even(p[0],size,{x,z:.04,y:p[0]==='shelf'||p[0]==='window'?.75:.7,yaw:p[0]==='window'?0:Math.PI}))}
          }
          return things.length?[chunk('near',things,true)]:[]
        }
        if(edge==='void')return grass?around(field,kit,next,detail,{fenced:false,inside,grass}).filter(c=>c.key==='cover'):[]
        const bar:NonNullable<Kit['fence']>=edge==='trees'&&place.kind!=='town'?['boulder','x',.8]:edge==='rocks'?['boulder','x',1.05]:edge==='water'?['boulder','x',.7]:kit.fence??['hedge','z',1.6]
        for(const c of walls){
          const x=num(c.args[0]),z=num(c.args[2]),along=num(c.args[3])>num(c.args[5]),long=along?num(c.args[3]):num(c.args[5]),low=sideOf(c)==='s'?.7:1
          if(along)fence(things,bar,x-long/2,z,x+long/2,z,1,low);else fence(things,bar,x,z-long/2,x,z+long/2,1,low)
        }
        if(edge==='water')return [...shore(field,kit,next,detail,-.45,gates),...grass?around(field,kit,next,detail,{fenced:false,inside,grass}).filter(c=>c.key==='cover'):[],chunk('rim',things,true)]
        return [...around(field,kit,next,detail,{fenced:false,keep:gates,inside,grass}),chunk('rim',things,true)]
      },
      filter(c){
        if(c===base)return {...c,material:mine,args:[c.args[0],-.25,c.args[2],w,.5,h,c.args[6]]}
        if(c.op==='box'&&near(c.args[1],-.72)&&num(c.args[3])>w+60)return open||edge==='trees'?{...c,material:outer,args:[c.args[0],-.36,num(c.args[2])-6,num(c.args[3]),.6,num(c.args[5])+20,outerColor]}:c
        const side=sideOf(c)
        if(side){
          if(edge!=='wall')return edge==='void'?c:undefined
          const tone=hex(border.map(v=>v*(side==='n'?.95:.8)) as typeof border)
          return [{...c,material:place.floor==='metal'?'metal':place.floor==='stone'?'stone':'wood',args:[...c.args.slice(0,6),tone]},
            {op:'box',args:[c.args[0],num(c.args[1])+num(c.args[4])/2+.04,c.args[2],num(c.args[3])+.12,.1,num(c.args[5])+.12,hex(border.map(v=>v*.55) as typeof border)]}]
        }
        if(open&&(c.op==='model'&&isLibraryKind(String(c.args[0]))||c.op==='model'&&!!finerOf(String(c.args[0]),kit))&&out(c,1))return
        if(open&&c.op==='cylinder'&&near(c.args[4],.02)&&out(c,0))return
        if(mine==='turf'){
          if(c.op==='cone'&&num(c.args[3])<=.0801&&num(c.args[4])<=.3601)return
          if(c.op==='box'&&c.material==='moss'&&num(c.args[1])<.03)return {...c,material:'earth',args:[...c.args.slice(0,6),hex(mix(rgb(String(c.args[6])),[.55,.44,.3],.5)),c.args[7]??0]}
        }else if(c.op==='box'&&c.material==='ice'&&num(c.args[1])<.03&&mine==='drift')return {...c,material:'drift',args:[...c.args.slice(0,6),hex(mix(rgb(String(c.args[6])),[.62,.7,.8],.35)),c.args[7]??0]}
        return c
      },
    }
  }
}

/** A board seen from above. It lies in a landscape instead of in the air. */
export function board(note:Note,kit:Kit):Reader{
  const skin=skins[note.floor],decor=new Set(note.decor)
  return (commands,detail)=>{
    const base=commands.find(c=>c.op==='box'&&c.material&&near(c.args[1],-.26)&&near(c.args[3],15.3)&&near(c.args[5],9.3))
    if(!base)return
    const mine=skin??base.material!,isDecor=(c:SceneCommand)=>c.op==='model'&&decor.has(String(c.args[0]))&&near(c.args[6],Math.PI)&&near(num(c.args[2])*2,num(c.args[4]))
    const ground=String(base.args[6]),own=commands.filter(isDecor),grows=soft.has(mine),wet=mine==='water',skinOut:Skin=grows?mine:kit.soil[0]
    const outside=grows?hex(mix(rgb(ground),rgb(kit.soil[1]),.35)):kit.soil[1]
    return {
      key:'board,'+spotsOf(own),ground,
      build(){
        const next=random(note.title+'place'),things=list(own.map(c=>ownThing(c,kit))),field={x0:-7.85,x1:7.85,z0:-4.85,z1:4.85}
        const all=around(field,kit,next,detail,{scale:.72,back:14,side:16,front:5,fenced:false,y:-.24,grass:grows&&!wet?grassOn(ground,kit):undefined,inside:()=>false})
        return things.length?[...all,chunk('own',things,true)]:all
      },
      filter(c){
        if(c===base)return [{...c,material:mine},{op:'box',material:skinOut,args:[0,-.49,-4,110,.5,80,outside]}]
        if(isDecor(c)&&finerOf(String(c.args[0]),kit))return
        if(grows&&c.op==='box'&&!c.material&&near(c.args[1],.025)&&near(c.args[4],.06))return {...c,material:'earth'}
        return c
      },
    }
  }
}

const spot=(x:number,z:number)=>Math.round(x*20)+'/'+Math.round(z*20)
/** A road through open country. Only the parts near the camera are there. */
export function road(note:Note,kit:Kit):Reader{
  const high=note.view==='high3d',cell=high?26:40,skin=skins[note.floor],wide=note.wide/2,cells=new Map<string,Chunk>()
  const tracks=note.tracks.filter(rows=>rows.length>8&&rows.every(p=>p.length>=2))
  let grid='',last=-1
  /** Pieces of the road overlap in bends. A hair of height between them keeps both from flickering. */
  const lift=tracks.map(rows=>new Map(rows.map((p,k)=>{const q=rows[(k+1)%rows.length];return [spot((p[0]+q[0])/2,(p[1]+q[1])/2),(k%3)*.006]})))
  /** Lamps and houses follow the road, so they are planned for the whole of it. */
  const lined=new Map<number,Thing[]>()
  const off=(rows:number[][],x:number,z:number)=>rows.reduce((d,p,k)=>{
    const q=rows[(k+1)%rows.length],u=q[0]-p[0],v=q[1]-p[1],t=Math.max(0,Math.min(1,((x-p[0])*u+(z-p[1])*v)/(u*u+v*v||1)))
    return Math.min(d,Math.hypot(p[0]+u*t-x,p[1]+v*t-z))
  },Infinity)
  function along(rows:number[][],on:number){
    const known=lined.get(on)
    if(known)return known
    const things:Thing[]=[],next=random(note.title+'road'+on),taken:{x:number;z:number;r:number}[]=[]
    for(const s of [-1,1]){
      let wait=0
      rows.forEach((p,k)=>{
        const q=rows[(k+1)%rows.length],a=Math.atan2(q[1]-p[1],q[0]-p[0]),nx=-Math.sin(a)*s,nz=Math.cos(a)*s
        if(kit.post&&k%6===(s>0?0:3)){const d=wide+1.9,size=kit.post[2]*1.7;things.push(even(kit.post[0],size,{x:p[0]+nx*d,z:p[1]+nz*d,yaw:facing(nx,nz,0,0)}))}
        if(!kit.rows||(wait-=Math.hypot(q[0]-p[0],q[1]-p[1]))>0)return
        const pick=kit.tall[Math.floor(next()*kit.tall.length)],size=(pick[1]+(pick[2]-pick[1])*next())*1.5,r=girth(pick[0],size),d=wide+4.5+r,x=p[0]+nx*d,z=p[1]+nz*d
        // From above, a house on the near side would hide the road behind it.
        if(high&&nz>.2&&d-wide<size*.9||off(rows,x,z)<wide+3.2+r||taken.some(t=>(t.x-x)**2+(t.z-z)**2<(t.r+r)**2*.7))return
        taken.push({x,z,r});things.push(even(pick[0],size,{x,z,yaw:facing(nx,nz,0,0)}));wait=r*2+.5
      })
    }
    lined.set(on,things)
    return things
  }
  return (commands,detail)=>{
    const base=commands.find(c=>c.op==='box'&&c.material&&near(c.args[1],-.3)&&near(c.args[4],.5)&&num(c.args[3])>=150),cam=commands.findLast(c=>c.op==='camera')
    if(!base||!cam||!tracks.length)return
    const lane=commands.find(c=>c.op==='box'&&near(c.args[1],.05)&&near(c.args[4],.1)&&near(c.args[3],note.wide))
    const on=!lane||tracks.length<2?0:Math.max(0,tracks.findIndex(rows=>rows.some((p,k)=>{const q=rows[(k+1)%rows.length];return near((p[0]+q[0])/2,num(lane.args[0]),.02)&&near((p[1]+q[1])/2,num(lane.args[2]),.02)})))
    const ground=String(base.args[6]),rows=tracks[on],mine=skin??base.material!,grows=soft.has(mine),wet=mine==='water',reach=high?52:detail.fine?125:95,cx=num(cam.args[0]),cz=num(cam.args[2])-(high?26:0)
    const col=Math.floor(cx/cell),row=Math.floor(cz/cell),now=[on,col,row,detail.many].join('/')
    if(on!==last||detail.many!==+grid.split('/')[3]){cells.clear();last=on}
    grid=now
    const plant=(i:number,j:number):Chunk=>{
      const key=[on,i,j].join('/'),known=cells.get(key)
      if(known)return known
      const next=random(note.title+key),area={x0:i*cell,x1:(i+1)*cell,z0:j*cell,z1:(j+1)*cell},things:Thing[]=[],taken:{x:number;z:number;r:number}[]=[],{many}=detail,part=(cell/40)**2
      const lines=along(rows,on).filter(t=>t.x>=area.x0&&t.x<area.x1&&t.z>=area.z0&&t.z<area.z1)
      for(const t of lines){things.push(t);taken.push({x:t.x,z:t.z,r:girth(t.kind,t.sx)})}
      // From above, what stands south of the road must stay low enough to see over it.
      const clear=(margin:number,tall:number)=>(x:number,z:number,r:number)=>{
        const d=off(rows,x,z)
        return d>wide+margin+r&&(!high||d-wide>tall||off(rows,x,z-tall*.8)>wide+1)
      }
      if(wet){
        const wet9:readonly Pick[]=[['boulder',1.4,3,4],['crag',2,4,2],['reeds',1.2,1.8],['lilypad',1,1.6,2]]
        scatter(things,taken,next,wet9,{area,tries:Math.round(46*many*part),scale:1.4,room:clear(2.4,3)})
        for(const t of things)if(!lines.includes(t))t.y=t.kind==='lilypad'?-.03:-.1*t.sy
        for(let k=0;k<3*many;k++){const s=7+next()*7,x=area.x0+next()*cell,z=area.z0+next()*cell;if(!clear(3,5)(x,z,s/2)||taken.some(t=>(t.x-x)**2+(t.z-z)**2<(t.r+s/2)**2))continue
          taken.push({x,z,r:s/2});const g=even('sandbar',s,{x,z,y:-.08,yaw:next()*6.283});g.sy=s*1.4;things.push(g)
          for(let n=0;n<3;n++){const a=next()*6.283,d=s*.25*Math.sqrt(next());things.push(even(next()<.6?'palmtree':'shrub',next()<.6?6:1.6,{x:x+Math.cos(a)*d,z:z+Math.sin(a)*d,y:.05*s,yaw:next()*6.283,far:true}))}}
      }else{
        if(next()<.5&&!kit.rows)scatter(things,taken,next,kit.marks,{area,tries:7,most:1,scale:1.9,room:clear(5,9),turn:(x,z)=>{const p=rows.reduce((a,b)=>Math.hypot(b[0]-x,b[1]-z)<Math.hypot(a[0]-x,a[1]-z)?b:a);return facing(x,z,p[0],p[1])}})
        scatter(things,taken,next,kit.mid,{area,tries:Math.round(34*many*part),scale:1.5,room:(x,z,r)=>clear(2.6,2)(x,z,r)&&off(rows,x,z)<wide+15})
        scatter(things,taken,next,kit.rows?[['oak',5,7],['planter',1.4,1.8]]:kit.tall,{area,tries:Math.round((kit.rows?16:64)*many*part),scale:kit.rows?1:1.75,gap:-.3,far:!detail.fine,room:clear(3.4,7)})
        scatter(things,taken,next,kit.low,{area,tries:Math.round(46*many*part),scale:1.4,far:true,room:clear(1.7,1)})
        if(detail.cover&&grows){const from=things.length;scatter(things,[],next,kit.cover,{area,tries:Math.round(80*part),scale:1.7,free:true,far:true,room:(x,z)=>{const d=off(rows,x,z);return d>wide+1.4&&d<wide+13}});const grass=grassOn(ground,kit);for(const t of things.slice(from))if(t.kind==='tallgrass'||t.kind==='fern')t.leaf=grass}
      }
      const made={...chunk(key,things,detail.fine),x:(i+.5)*cell,z:(j+.5)*cell,reach:cell*.71+9}
      cells.set(key,made)
      return made
    }
    const drawn=new Set(note.decor)
    return {
      key:now,steady:true,ground,
      build(){
        const list:[number,Chunk][]=[],n=Math.ceil(reach/cell)
        for(let i=col-n;i<=col+n;i++)for(let j=row-n;j<=row+n;j++){
          const d=Math.hypot((i+.5)*cell-cx,(j+.5)*cell-cz)
          if(d<reach+cell*.5)list.push([d,plant(i,j)])
        }
        for(const [key,item] of cells)if(Math.hypot(item.x-cx,item.z-cz)>reach*2)cells.delete(key)
        return list.sort((a,b)=>a[0]-b[0]).map(e=>e[1]).filter(c=>c.things.length)
      },
      filter(c){
        if(c===base)return {...c,material:mine}
        if(c.op==='box'&&near(c.args[4],.1)&&num(c.args[1])<.06){
          const up=lift[on].get(spot(num(c.args[0]),num(c.args[2])))
          if(up)return {...c,args:[c.args[0],num(c.args[1])+up,...c.args.slice(2)]}
        }
        if(c.op==='model'&&drawn.has(String(c.args[0]))&&near(num(c.args[4])*.48,num(c.args[2]),.01)&&finer[String(c.args[0])])return
        return c
      },
    }
  }
}
