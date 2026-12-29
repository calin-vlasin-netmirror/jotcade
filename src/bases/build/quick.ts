import type {CreativeProject} from '../../creative/types'
import type {Dial} from '../../creative/free/tuning'
import {changeBuild,fights,readBuild,tuneKeys,type BuildSpec} from './index'

// Numbers of a building game that anyone can change with the Balance sliders,
// without an AI request.
type Key=typeof tuneKeys[number]|'waves'|'minutes'
const names:Record<Key,string>={income:'Income',damage:'Tower damage',foeHealth:'Enemy health',foeCount:'Number of enemies',foeSpeed:'Enemy speed',core:'Core health',waves:'Waves',target:'Goal',minutes:'Minutes',time:'Time'}
const ranges:Record<Key,[number,number,string]>={income:[25,400,'%'],damage:[25,400,'%'],foeHealth:[25,400,'%'],foeCount:[25,300,'%'],foeSpeed:[40,250,'%'],core:[25,500,'%'],
  waves:[1,15,''],target:[20,400,'%'],minutes:[2,12,''],time:[40,400,'%']}
const offered=(spec:BuildSpec,key:Key)=>key==='income'?true:key==='target'||key==='minutes'?spec.goal!=='waves':key==='time'?false:fights(spec)
const keys=(spec:BuildSpec)=>(Object.keys(names) as Key[]).filter(key=>offered(spec,key))
const read=(spec:BuildSpec,key:Key)=>key==='waves'||key==='minutes'?spec[key]:spec.tune[key]
const write=(spec:BuildSpec,key:Key,value:number):BuildSpec=>key==='waves'||key==='minutes'?{...spec,[key]:value}:{...spec,tune:{...spec.tune,[key]:value}}

export function buildDials(project:CreativeProject):Dial[]|undefined{
  const spec=readBuild(project)
  return spec&&keys(spec).map(key=>{
    const [min,max,unit]=ranges[key]
    return {key,label:names[key],value:read(spec,key),min,max,step:1,unit}
  })
}
export function applyBuildDials(project:CreativeProject,edits:ReadonlyMap<string,number>):CreativeProject{
  const before=readBuild(project)
  if(!before)throw Error('The available settings changed. Reopen the balance panel.')
  let spec=before
  for(const [name,value] of edits){
    const key=keys(before).find(id=>id===name)
    if(!key)throw Error('The available settings changed. Reopen the balance panel.')
    const [min,max]=ranges[key]
    if(!Number.isInteger(value)||value<min||value>max)throw Error(names[key]+' must be between '+min+' and '+max+' in steps of 1.')
    spec=write(spec,key,value)
  }
  if(JSON.stringify(spec)===JSON.stringify(before))throw Error('Change a setting before previewing.')
  return changeBuild(project,spec)
}
