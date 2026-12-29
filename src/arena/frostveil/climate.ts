import {HZ,type ArenaSpec} from '../types'
import {biomes} from './biomes'
import {startLevel} from '../../graphics/preferences'
export const qualityLevels=['Low','Medium','High','Ultra'] as const
export type Quality=typeof qualityLevels[number]
export const presets={
  Low:    {pixels:850000,dpr:1,shadow:0,post:0,flakes:48},
  Medium: {pixels:1550000,dpr:1.3,shadow:1024,post:0,flakes:108},
  High:   {pixels:2550000,dpr:1.6,shadow:2048,post:6,flakes:186},
  Ultra:  {pixels:4800000,dpr:2,shadow:4096,post:12,flakes:310},
}
const setting='jotcade.frostveil.quality'
export function graphics():Quality{
  try{
    const chosen=localStorage.getItem(setting) as Quality
    if(qualityLevels.includes(chosen))return chosen
    return startLevel(matchMedia('(pointer:coarse)').matches)
  }catch{/* No storage in some embedded previews. */}
  return 'High'
}
export function remember(level:Quality){
  try{localStorage.setItem(setting,level)}catch{/* keep for this match */}
}
const smooth=(x:number)=>{
  const u=Math.min(1,Math.max(0,x))
  return u*u*(3-2*u)
}
// Maps are immutable. Index a brush into the nine neighbouring 6-unit cells
// once, so unit picking and terrain sampling don't scan every edited vertex.
type Sculpt=NonNullable<ArenaSpec['sculpt']>
const brushes=new WeakMap<Sculpt,Map<number,Sculpt>>()
export function relief(x:number,z:number,points:Sculpt){
  let index=brushes.get(points)
  if(!index){
    index=new Map()
    for(const point of points){
      const at=Math.floor(point[0]/6)+Math.floor(point[1]/6)*512
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
        const key=at+i+j*512
        const cell=index.get(key)
        if(cell)cell.push(point)
        else index.set(key,[point])
      }
    }
    brushes.set(points,index)
  }
  const nearby=index.get(Math.floor(x/6)+Math.floor(z/6)*512)
  if(!nearby)return 0
  let delta=0,weight=0
  for(const [px,pz,dy] of nearby){
    const d=Math.sqrt((x-px)**2+(z-pz)**2)
    if(d>=6)continue
    // The 192-cell grid is 5 1/3 units apart. Force the kernel to zero at
    // that distance to avoid drift on untouched neighbours after re-export.
    const f=smooth(1-d*192/1024)
    delta+=dy*f
    weight+=f
  }
  return Math.max(-24,Math.min(24,delta/Math.max(1,weight)))
}
// Static, symmetric height field. The river bed, ramps and plateaux are sampled
// by terrain vertices, foliage, units, spell anchors and screen-space picking.
export function elevation(x:number,z:number,spec?:ArenaSpec){
  const d=Math.abs(x-z)
  const shore=smooth((d-29)/63)
  const keep=smooth((d-602)/144)
  const ledges=5*Math.cos((x+z-1000)*.018)*Math.sin(d*.015)
    +2.4*Math.cos((x+z-1000)*.042)*Math.sin(d*.028)
  const land=spec?.art?.landscape
  // Mirror around the river and maintain the original ground at both keeps.
  const shoulder=land==='valley'?smooth((d-55)/78):shore
  const rise=land==='highlands'?ledges*1.55+5*smooth((d-130)/210):
    land==='delta'?ledges*.34-3.2:land==='valley'?ledges*.68+4.3:ledges
  return -5+shoulder*(10+(1-keep)*rise+keep*17)+(spec?.sculpt?relief(x,z,spec.sculpt):0)
}
const fixedPhase={dawn:.97-Math.PI/2,day:.97,dusk:.97+Math.PI/2,night:.97+Math.PI}
export function climate(tick:number,seed:number,spec:Pick<ArenaSpec,'theme'|'timeOfDay'|'weather'>={theme:'ice'}){
  const time=tick/HZ
  const phase=spec.timeOfDay&&spec.timeOfDay!=='dynamic'?fixedPhase[spec.timeOfDay]:time*(Math.PI*2/168)
  const day=.5+.5*Math.cos(phase-.97)
  const front=time*.102+(seed%129)*.039
  const pressure=smooth((Math.sin(front)+.32*Math.sin(front*2.3)-.04)*1.42)
  const dynamic=!spec.weather||spec.weather==='dynamic'
  const weather=spec.weather&&spec.weather!=='dynamic'?spec.weather:biomes[spec.theme].weather
  const storm=weather==='clear'?0:dynamic?pressure:.58+.42*pressure
  return {day,storm,wind:(.4+storm*1.2)*(.85+.15*Math.sin(time*3)),phase,weather}
}
