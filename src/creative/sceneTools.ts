import type {CreativeProject,Entity,EntityKind,SceneFile} from './types'

export type Position={x:number;z:number}
export type SceneEffect='pulse'|'embers'|'push'|'intro'
export function effectsOf(project:CreativeProject){
  const effects:Record<SceneEffect,Set<string>>={pulse:new Set(),embers:new Set(),push:new Set(),intro:new Set()}
  for(const script of project.scripts)for(const row of script.source.split('\n')){
    const m=/^\/\/ @scene (pulse|embers|push|intro) ([a-zA-Z][a-zA-Z0-9_]{0,31})$/.exec(row.trim())
    if(m)effects[m[1] as SceneEffect].add(m[2])
  }
  return effects
}
export function tag(effect:SceneEffect,id:string){return '// @scene '+effect+' '+id}
export const breakable=(id:string)=>'on shoot '+id+' -> damage '+id+' 1'
export const isFloor=(s:SceneFile,p:Position)=>s.map[Math.floor(p.z)]?.[Math.floor(p.x)]==='.'
export const roundTo=(n:number)=>Math.round(n*100)/100
export function replaceScene(p:CreativeProject,next:SceneFile):CreativeProject{
  return {...p,scenes:p.scenes.map(s=>s.id===next.id?next:s)}
}
export function rulesFor(p:CreativeProject,id:string){
  return p.scripts.flatMap(s=>s.source.split('\n').filter(r=>new RegExp('\\b'+id+'\\b').test(r)&&!r.startsWith('//')))
}
export function hasRule(p:CreativeProject,line:string){
  return p.scripts.some(script=>script.source.split('\n').some(row=>row.trim()===line))
}
export function addRules(p:CreativeProject,rules:string[]){
  if(!rules.length)return p
  const scripts=p.scripts.slice()
  const rows=rules.join('\n')
  let index=scripts.findIndex(s=>s.id==='sceneTools')
  if(index<0&&scripts.length<16)scripts.push({id:'sceneTools',source:rows})
  else{
    if(index<0)index=scripts.findIndex(s=>s.source.length+rows.length<8000)
    if(index<0)throw Error('Free some script space before adding a new behavior.')
    scripts[index]={...scripts[index],source:scripts[index].source+'\n'+rows}
  }
  return {...p,scripts}
}
export function removeRules(p:CreativeProject,lines:string[]){
  return {...p,scripts:p.scripts.flatMap(s=>{
    const source=s.source.split('\n').filter(r=>!lines.includes(r.trim())).join('\n')
    return source.trim()?[{...s,source}]:[]
  })}
}
export const switchRule=(p:CreativeProject,line:string)=>hasRule(p,line)?removeRules(p,[line]):addRules(p,[line])
export function removeObject(p:CreativeProject,s:SceneFile,id:string){
  const rules=[tag('pulse',id),tag('embers',id),tag('push',id),breakable(id)]
  return removeRules(replaceScene(p,{...s,entities:s.entities.filter(e=>e.id!==id)}),rules)
}
export function turn(e:Entity){
  if(e.kind==='guard'||e.kind==='npc')return {...e,yaw:(e.yaw+90)%360}
  return {...e,width:e.depth,depth:e.width}
}
export function paint(s:SceneFile,x:number,z:number,texture:'#'|'.'){
  const r=Math.floor(z),col=Math.floor(x)
  if(r<1||col<1||r>=s.map.length-1||col>=s.map[0].length-1)throw Error('The outer wall must stay closed.')
  if(texture==='#'&&[s.spawn,...s.entities].some(p=>Math.floor(p.x)===col&&Math.floor(p.z)===r))
    throw Error('Move the object or spawn first.')
  return {...s,map:s.map.map((row,i)=>i===r?row.slice(0,col)+texture+row.slice(col+1):row)}
}
const defaults:Record<EntityKind,Partial<Entity>>={
  crate:{width:.78,depth:.78,height:.8,hp:3,color:'#eead51'},
  glass:{width:1,depth:.12,height:2,color:'#8eedfa'},
  guard:{height:1.32,speed:1,color:'#ff506d',hp:3},npc:{height:1.34,color:'#ffba7a'},
  pillar:{height:2.7,width:.7,depth:.7,color:'#8c94bf'},
  platform:{width:1,depth:1,height:.36,color:'#b5f78a'},
  light:{width:.25,depth:.25,height:.25,y:1.9,color:'#5deaff'},
  orb:{y:.25,height:.42,color:'#a3ff76'},
  switch:{height:1.1,radius:1,color:'#b0f469'},
  door:{height:2.9,depth:.24,width:1,color:'#fd6278'},
  item:{height:.42,y:.15,color:'#e6e660'},
  exit:{height:2,width:.85,color:'#62f4ac'},hazard:{width:.85,depth:.85,height:.15,color:'#ff714a'}
}
export const prefabNames={outpost:'Sentry post',lock:'Switch gate',supply:'Recovery station'}
type Prefab=keyof typeof prefabNames
export type Stamp=Prefab|EntityKind|'copy'
export const kinds=Object.keys(defaults) as EntityKind[]
const colors=['#ff9966','#5ff6d2','#59d2ff']
export function stamp(p:CreativeProject,s:SceneFile,kind:Stamp,pos:Position,source?:Entity){
  const added:Entity[]=[],rules:string[]=[]
  const ids=new Set(p.scenes.flatMap(a=>a.entities.map(e=>e.id)))
  function put(kind:EntityKind,dx=0,dz=0,custom:Partial<Entity>={}){
    let n=1
    while(ids.has(kind+n))n++
    const id=kind+n
    ids.add(id)
    const next:Entity={kind,width:.42,depth:.42,height:.72,color:'#aaeeff',label:kind,
      y:0,yaw:0,hp:2,speed:0,radius:.55,...defaults[kind],...custom,id,x:roundTo(pos.x+dx),z:roundTo(pos.z+dz)}
    if(!isFloor(s,next))throw Error('Choose a clear floor cell with room for all parts.')
    if(kind!=='light'&&Math.hypot(s.spawn.x-next.x,s.spawn.z-next.z)<.45)throw Error('Keep the player spawn clear.')
    if(s.entities.some(e=>e.kind!=='light'&&next.kind!=='light'&&Math.hypot(e.x-next.x,e.z-next.z)<.18))
      throw Error('That spot is already occupied.')
    added.push(next)
    return id
  }
  if(kind==='copy'){
    if(!source)throw Error('Select an object to duplicate.')
    const id=put(source.kind,0,0,source)
    for(const effect of ['pulse','push','embers'] as const){
      if(hasRule(p,tag(effect,source.id)))rules.push(tag(effect,id))
    }
    if(hasRule(p,breakable(source.id)))rules.push(breakable(id))
  }else if(kind==='outpost'){
    const crate=put('crate',0,0,{label:'Cover',color:colors[0]})
    put('guard',0,-1,{label:'Sentry',yaw:180})
    const light=put('light',0,-1,{color:'#ff6a48'})
    rules.push(breakable(crate),tag('pulse',light))
  }else if(kind==='lock'){
    const door=put('door')
    const pad=put('switch',-1,1,{label:'Unlock gate'})
    const light=put('light',0,0,{color:'#ff5d72',y:2.4})
    rules.push('on use '+pad+' -> open '+door+'; color '+light+' #5ff6d2; sound power; message Gate unlocked')
  }else if(kind==='supply'){
    const item=put('item',0,0,{label:'Recovery kit',color:colors[1]})
    const light=put('light',0,0,{color:colors[2]})
    rules.push('on touch '+item+' -> heal 40; ammo 12; hide '+item+'; hide '+light+'; sound coin; message Supplies collected',tag('embers',light))
  }else put(kind)
  const next=addRules(replaceScene(p,{...s,entities:[...s.entities,...added]}),rules)
  if(added.length+s.entities.length>100||ids.size>200)throw Error('The scene or project object limit has been reached.')
  return {project:next,selected:added[0].id}
}
