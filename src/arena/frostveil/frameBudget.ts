import type {Quality} from './climate'

// Budget rendering, never the fixed-step simulation. Avoid oscillation around
// the threshold and ignore the first shader compilation and tab suspension.
export class FrameBudget {
  private started=0
  private previous=0
  private frames=0
  private slow=0
  private uneven=0
  private healthy=0
  private intervals:number[]=[]
  private pressure=0
  readonly target:number
  fps=0
  frameMs=0
  p95Ms=0
  get scale(){return [1,.86,.73,.63,.55][this.pressure]}
  get limited(){return this.pressure>=3}
  get shadowStride(){return 1+(this.pressure>>1)}
  constructor(quality:Quality,mobile:boolean){
    this.target=mobile||quality==='Low'?30:60
  }
  idle(){this.started=this.previous=this.frames=this.slow=this.uneven=this.healthy=0;this.intervals.length=0}
  sample(now:number){
    if(!this.previous||now-this.previous>2000){
      this.idle()
      this.started=this.previous=now
      return false
    }
    const delta=now-this.previous
    if(delta<=0)return false
    this.intervals.push(delta)
    this.frames++
    this.previous=now
    const span=now-this.started
    if(span<500)return false
    this.frameMs=span/this.frames
    this.p95Ms=this.intervals.sort((a,b)=>a-b)[Math.ceil(this.intervals.length*.95)-1]
    this.fps=1000/this.frameMs
    this.intervals.length=0;this.frames=0;this.started=now
    this.slow=this.fps<this.target*.79?this.slow+1:0
    // Averages hide alternating smooth frames and missed refreshes. Require
    // two seconds of long-tail pressure before reducing the rendering load.
    this.uneven=this.fps<this.target*.94&&this.p95Ms>1850/this.target?this.uneven+1:0
    this.healthy=this.fps>=this.target*.96&&this.p95Ms<=1450/this.target?this.healthy+1:0
    if((this.slow>=2||this.uneven>=4)&&this.pressure<4){this.pressure++;this.slow=this.uneven=0}
    if(this.healthy>=8&&this.pressure>0){this.pressure--;this.healthy=0}
    return true
  }
  // Hysteresis prevents repeated mesh rebuilds on the zoom boundary.
  distant(px:number,prior?:boolean){
    const cutoff=this.limited?62:36
    return px<(prior?cutoff+9:cutoff)
  }
}
