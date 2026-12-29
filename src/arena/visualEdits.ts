import type {ArenaSpec} from './types'
type Style=NonNullable<ArenaSpec['visualEdits']>[string]
export const natural:Style={r:[0,0,0],s:[1,1,1],height:0,color:'#ffffff'}
const rigid=/^(core-[01]|tower-[01]-[012](-[12])?)$/
const terrain=/^(shop|camp|rock|tree)-\d{1,4}(?:\.\d+)?-\d{1,4}(?:\.\d+)?$/
const between=(n:unknown,max:number,min=-max)=>typeof n==='number'&&n>=min&&n<=max
const vec=(v:unknown,max:number,min=-max)=>Array.isArray(v)&&v.length===3&&v.every(n=>between(n,max,min))
function record(o:unknown,n:number):o is Record<string,unknown>{
  return !!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length<=n
}
export function validVisuals(v:Record<string,unknown>){
  if('visualEdits' in v){
    if(!record(v.visualEdits,140))return false
    for(const [id,style] of Object.entries(v.visualEdits)){
      if(!(rigid.test(id)||terrain.test(id))||!record(style,4)||!vec(style.r,6.284)||!vec(style.s,4,.1)
        ||!between(style.height,5)||typeof style.color!=='string'||!/^#[a-fA-F0-9]{6}$/.test(style.color))return false
    }
  }
  if('sculpt' in v){
    if(!Array.isArray(v.sculpt)||v.sculpt.length>1400||!v.sculpt.every(row=>vec(row,1025,-25)&&between(row[2],24)))return false
    const places=new Set(v.sculpt.map(([x,z])=>Math.round(x/5)+','+Math.round(z/5)))
    if(places.size!==v.sculpt.length)return false
  }
  if('meshEdits' in v){
    if(!record(v.meshEdits,8))return false
    let count=0
    for(const [id,data] of Object.entries(v.meshEdits)){
      if(!rigid.test(id)||!record(data,2))return false
      for(const [key,values] of Object.entries(data)){
        if(!['bastion','keystone'].includes(key)||!Array.isArray(values)||(count+=values.length)>1400)return false
        const seen=new Set<number>()
        for(const row of values){
          if(!Array.isArray(row)||row.length!==4||!Number.isInteger(row[0])||!between(row[0],100000,0)
            ||seen.has(row[0])||!row.slice(1).every(n=>between(n,90)))return false
          seen.add(row[0])
        }
      }
    }
  }
  return true
}
