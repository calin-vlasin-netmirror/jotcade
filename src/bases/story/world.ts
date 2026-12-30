import {blend} from '../common'
import {decorAt,round,seeded} from '../kit'
import {sceneryRole} from '../action/figures'
import {ownMap} from '../place'
import {ownSite} from './map'
import type {StorySpec} from './types'

// Lays out every place of a story. Solid things always keep a gap that is
// wider than the hero, so no person, thing or gate can be shut in.
export const step=1.05
export const body=.38
/** [x, y, place behind it, main quests done before it opens, gate there, side]: 0 right, 1 up, 2 left, 3 down. */
export type Gate=[number,number,number,number,number,number]
export type Site={
  name:string;w:number;h:number;kind:string;gates:Gate[]
  /** [figure, x, y, radius of its foot, size, colour, turn]. A foot of 0 can be walked over. */
  props:(string|number)[][]
  folk:[number,number,number][]
  /** [item, x, y] on the ground, and [item, x, y] of what gives it when it is worked. */
  things:[number,number,number][];wells:[number,number,number][]
  /** [enemy or -1 for the boss, x, y] */
  dens:[number,number,number][]
}
export const sizes={wild:[34,24],town:[32,22],hall:[23,13.4],road:[42,9]} as const
export const mainQuests=(spec:Pick<StorySpec,'quests'>)=>spec.quests.flatMap((quest,k)=>quest.main?[k]:[])
export const outer=[[1,0],[0,-1],[-1,0],[0,1]] as const

/** The places that an item comes from. Things made of others need every one of theirs. */
export function placesOf(spec:StorySpec,item:number,seen:number[]=[]):number[]{
  const one=spec.items[item]
  if(one.from==='ground'||one.from==='work')return [one.place]
  if(one.from==='foe')return [spec.foes[Number(one.source)].place]
  if(one.from==='gift'||seen.includes(item))return []
  return spec.recipes.filter(recipe=>recipe.makes===item).flatMap(recipe=>recipe.needs.flatMap(need=>placesOf(spec,need.item,[...seen,item])))
}
export function needsOf(spec:StorySpec,quest:number):number[]{
  const {task,target,who}=spec.quests[quest],home=spec.people[who].place
  return [home,...task==='bring'?placesOf(spec,target):task==='meet'?[spec.people[target].place]:task==='beat'?[target<0?spec.boss!.place:spec.foes[target].place]:[]]
}
/** Which place leads where, and after how many main quests every gate opens. */
export function plan(spec:StorySpec){
  const {places}=spec,chain=places.some(place=>place.kind==='road'),parent=places.map((_,k)=>k?chain?k-1:Math.floor((k-1)/2):-1)
  const opens=places.map((_,k)=>k?Infinity:0)
  mainQuests(spec).forEach((quest,n)=>{for(const place of needsOf(spec,quest))opens[place]=Math.min(opens[place],n)})
  for(let k=places.length-1;k>0;k--)opens[parent[k]]=Math.min(opens[parent[k]],opens[k])
  // A place that only side quests use is open together with the place before it.
  for(let k=1;k<places.length;k++)if(!Number.isFinite(opens[k]))opens[k]=opens[parent[k]]
  const used=places.map(()=>[] as number[]),links:{a:number;b:number;side:number}[]=[]
  for(let b=1;b<places.length;b++){
    const a=parent[b],wide=chain?[0]:b%2?[0,1,3,2]:[1,3,0,2],side=wide.find(way=>!used[a].includes(way))!
    used[a].push(side);used[b].push((side+2)%4);links.push({a,b,side})
  }
  /** The next place on the way from one place to another. */
  const toward=(from:number,to:number)=>{
    const line=(k:number)=>{const list=[k];while(parent[list[0]]>=0)list.unshift(parent[list[0]]);return list}
    const way=line(to),at=way.indexOf(from)
    return from===to?from:at>=0?way[at+1]:parent[from]
  }
  return {opens,links,toward}
}
const asked=(spec:StorySpec,item:number)=>spec.quests.reduce((n,quest)=>n+(quest.task==='bring'&&quest.target===item?quest.count:0),0)
/** How often a thing is needed in the whole story. */
export const demand=(spec:StorySpec,item:number)=>asked(spec,item)+
  spec.recipes.reduce((n,recipe)=>n+(recipe.needs.find(need=>need.item===item)?.count??0)*Math.max(1,asked(spec,recipe.makes)),0)

/** The shape of a place and the sides on which its gates are. */
export const kindOf=(spec:StorySpec,on:number)=>[spec.places[on].kind,...plan(spec).links.flatMap(({a,b,side})=>[...a===on?[side]:[],...b===on?[(side+2)%4]:[]])].join(' ')
/** How large a decoration is, and how much room it takes from the hero. */
export function roleOf(spec:StorySpec,kind:string){
  const role=sceneryRole(kind),mine=spec.figures.some(item=>item.id===kind),big=!mine&&(role.building||role.bulky)
  return {kind,big,once:role.once,own:mine,foot:big?(role.building?1.35:1.2):role.green||role.own?.42:.45,size:big?(role.building?1.75:1.6):kind==='tree'||role.green?1.15:role.own?.95:spec.view==='2d'?.54:.72}
}
const tints=['#4f9d4a','#d8c07a','#7fb7d6']
export function sites(spec:StorySpec):Site[]{
  const {places,people,items,foes,boss}=spec,{opens,links}=plan(spec),flat=spec.view==='2d'
  const random=seeded(spec.title+places.length),between=(a:number,b:number)=>a+random()*(b-a)
  const made=places.map((place,k):Site=>{const [w,h]=sizes[place.kind];return {name:place.name,w,h,kind:place.kind,gates:[],props:[],folk:[],things:[],wells:[],dens:[]}})
  for(const {a,b,side} of links){
    const from=made[a],to=made[b],share=places[a].kind==='road'||places[b].kind==='road'?.5:between(.36,.64),back=(side+2)%4
    const spot=(site:Site,way:number):[number,number]=>way===0?[site.w,round(site.h*share,1)]:way===2?[0,round(site.h*share,1)]:way===1?[round(site.w*share,1),0]:[round(site.w*share,1),site.h]
    from.gates.push([...spot(from,side),b,opens[b],to.gates.length,side])
    to.gates.push([...spot(to,back),a,0,from.gates.length-1,back])
  }
  made.forEach((site,k)=>{
    const {w,h}=site,place=places[k],narrow=place.kind==='road'||place.kind==='hall',middle:[number,number]=[w/2,h/2]
    /** Solid or not, everything with its own room around it. */
    const taken:{x:number;y:number;r:number;soft?:boolean}[]=[],doors=site.gates.map(([x,y,,,,side]):[number,number]=>[x-outer[side][0]*1.6,y-outer[side][1]*1.6])
    const lanes=[...doors,middle].flatMap(([x,y])=>{const n=Math.ceil(Math.hypot(x-middle[0],y-middle[1]));return Array.from({length:n+1},(_,j)=>[x+(middle[0]-x)*j/Math.max(1,n),y+(middle[1]-y)*j/Math.max(1,n)])})
    const inside=(x:number,y:number,r:number)=>x-r>=step&&x+r<=w-step&&y-r>=step&&y+r<=h-step
    const clear=(x:number,y:number,r:number,gap=step)=>taken.every(q=>Math.hypot(q.x-x,q.y-y)>=q.r+r+gap)
    const nearest=(x:number,y:number,list:number[][])=>list.reduce((best,q)=>Math.min(best,Math.hypot(q[0]-x,q[1]-y)),99)
    /** A place for something important. It asks for less room the longer it looks. */
    const find=(r:number,apart:number,gate:number,ok:(x:number,y:number,ease:number)=>boolean=()=>true):[number,number]=>{
      for(let tries=0;tries<900;tries++){
        const ease=Math.max(.15,1-tries/500),x=round(between(r+step,w-r-step),1),y=round(between(r+step,h-r-step),1)
        if(clear(x,y,r)&&nearest(x,y,doors)>=Math.max(1.6,gate*ease)&&ok(x,y,ease)&&taken.every(q=>Math.hypot(q.x-x,q.y-y)>=apart*ease)){taken.push({x,y,r});return [x,y]}
      }
      return [round(middle[0]+taken.length*.01),round(middle[1])]
    }
    // Houses first, so that people can stand in front of them.
    const roles=place.decor.map(kind=>roleOf(spec,kind))
    const prop=(role:typeof roles[number],x:number,y:number,scale=1)=>{
      const [kind,turn]=role.own?[role.kind,0]:decorAt(role.kind,flat&&!['house'].includes(role.kind),round(random()*6.2,1))
      site.props.push([flat&&role.big?'house':kind,x,y,round(role.foot*scale),round(role.size*scale),role.big||flat?blend(place.pattern,tints[site.props.length%3],role.big?.25:.3+random()*.4):role.own?place.border:'#ffffff',turn])
    }
    const homes=roles.filter(role=>role.big),count=place.kind==='town'?5:place.kind==='wild'?1:0,seen=new Set<string>()
    for(let n=0,tries=0;n<count&&homes.length&&tries<400;tries++){
      const role=homes[n%homes.length]
      if(role.once&&seen.has(role.kind)&&homes.some(item=>!item.once))  {n++;continue}
      const x=round(between(3,w-3),1),y=round(n%5<3?between(3,h*.36):between(h*.68,h-3),1)
      if(!inside(x,y,role.foot)||!clear(x,y,role.foot,1.4)||nearest(x,y,lanes)<role.foot+1.3)continue
      taken.push({x,y,r:role.foot});prop(role,x,y);seen.add(role.kind);n++
    }
    people.forEach((person,who)=>{if(person.place===k){const [x,y]=find(.45,3.4,2.6,(x,y)=>y>2.2);site.folk.push([who,x,y])}})
    items.forEach((item,id)=>{
      if(item.place!==k)return
      if(item.from==='work'){const n=Math.min(4,1+Math.ceil(Math.max(1,demand(spec,id))/2));for(let j=0;j<n;j++){const [x,y]=find(.5,2.4,3);site.wells.push([id,x,y])}}
      if(item.from==='ground'){const need=demand(spec,id),n=need>1?Math.min(8,need+1):1;for(let j=0;j<n;j++){const [x,y]=find(0,2,narrow?3:5);site.things.push([id,x,y])}}
    })
    const calm=site.folk.map(([,x,y])=>[x,y])
    foes.forEach((foe,id)=>{if(foe.place===k)for(let j=0;j<(narrow?2:3);j++){const [x,y]=find(0,3,narrow?6:8,(x,y,ease)=>nearest(x,y,calm)>=5*ease);site.dens.push([id,x,y])}})
    if(boss?.place===k){const [x,y]=find(0,3,narrow?8:11,(x,y,ease)=>nearest(x,y,calm)>=5*ease);site.dens.push([-1,x,y])}
    // Scenery fills what is left. Most of it is solid, some lies flat on the ground.
    const rest=roles.filter(role=>!role.big),most=place.kind==='wild'?19:place.kind==='town'?10:place.kind==='road'?9:6
    for(let n=0,tries=0;n<most&&tries<500&&rest.length;tries++){
      const role=rest[n%rest.length],scale=round(.85+random()*.35),r=role.foot*scale
      const x=round(between(1.2,w-1.2),1),y=round(narrow?(n%2?r+.12:h-r-.12):between(1.4,h-1.4),1)
      const wall=narrow?x-r>=step&&x+r<=w-step:inside(x,y,r)
      if(!wall||!clear(x,y,r)||nearest(x,y,lanes)<r+.95)continue
      taken.push({x,y,r});prop(role,x,y,scale);n++
    }
    // Drawn from back to front.
    site.props.sort((p,q)=>+p[2]-+q[2])
  })
  return made.map((site,k)=>{const map=ownMap(spec,k);return map?ownSite(site,map):site})
}
