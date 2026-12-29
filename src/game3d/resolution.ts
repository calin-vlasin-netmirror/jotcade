// Shared display preference. No changes to simulation steps, inputs or replay.
const key='jotcade.adaptiveResolution'
let enabled=true,revision=0
try{enabled=localStorage.getItem(key)!=='off'}catch{/* optional storage */}
export const adaptiveEnabled=()=>enabled
const listeners=new Set<()=>void>()
export function observeResolution(fn:()=>void){
  listeners.add(fn)
  return ()=>{listeners.delete(fn)}
}
export function setAdaptiveResolution(value:boolean){
  enabled=value
  revision++
  try{localStorage.setItem(key,value?'auto':'off')}catch{/* keep this session's preference */}
  for(const notify of listeners)notify()
}

// Free 3D draws at the worker's 30 Hz cadence. Measure the mean interval over
// a half second so normal 16/50 ms alternation doesn't mimic a GPU stall.
// Interpolated renderers can additionally draw at the display refresh rate.
export function resolutionControl(ceiling:number,floor:number,allowShadowDrop=false,stuck?:()=>void){
  let widths:number[]=[],step=0,seen=revision
  let previous:number|undefined,elapsed=0,frames=0,slow=0,fast=0
  let lastRaise=-Infinity,recovery=4000
  function clear(){
    previous=undefined
    elapsed=frames=slow=fast=0
  }
  function reset(max:number){
    widths=[max]
    while(widths.at(-1)!>floor)widths.push(Math.max(floor,Math.round(widths.at(-1)!*.75)))
    step=0
    seen=revision
    lastRaise=-Infinity
    recovery=4000
    clear()
  }
  reset(ceiling)
  const api={
    get width(){return widths[step]??widths.at(-1)!},
    get shadows(){return step<widths.length},
    resize(max:number){
      if(max!==widths[0])reset(max)
    },
    sample(now:number){
      if(seen!==revision){
        const changed=step>0
        reset(widths[0])
        return changed
      }
      if(!enabled)return false
      const dt=previous===undefined?0:now-previous
      if(dt<0||dt>=250){clear();lastRaise=-Infinity}
      previous=now
      if(dt<2||dt>=250)return false
      elapsed+=dt
      frames++
      if(elapsed<500)return false
      const mean=elapsed/frames
      slow=mean>=42?slow+elapsed:0
      fast=mean<=35?fast+elapsed:0
      frames=elapsed=0
      if(slow>=1000&&step<widths.length-1+Number(allowShadowDrop)){
        // Back off repeated failed attempts to increase resolution.
        if(now-lastRaise<3000)recovery=Math.min(32000,recovery*2)
        lastRaise=-Infinity
        step++
      }else if(slow>=3000&&stuck){
        // The smallest picture is still too much. Ask for simpler graphics.
        stuck()
        clear()
        return false
      }else if(fast>=recovery&&step>0){
        lastRaise=now
        step--
      }else return false
      clear()
      return true
    },
  }
  return api
}
