import type {ArenaSpec} from './types'

// Keep the last frame local to its draft, including when several editors are open.
type Check={image:string;summary:string;fps:number;correction:number;measuredAt:number}
const sources=new WeakMap<ArenaSpec,ArenaSpec>()
const checks=new WeakMap<ArenaSpec,Check>()
export const connectCheck=(runtime:ArenaSpec,original:ArenaSpec)=>sources.set(runtime,original)
export const lastCheck=(spec:ArenaSpec)=>checks.get(sources.get(spec)??spec)
export function exposure(pixels:Uint8ClampedArray){
  let sum=0,total=0,sq=0
  for(let i=0;i<pixels.length;i+=4){
    if(pixels[i+3]<32)continue
    const l=(pixels[i]*.2126+pixels[i+1]*.7152+pixels[i+2]*.0722)/255
    sum+=l;sq+=l*l;total++
  }
  const mean=total?sum/total:0,deviation=total?Math.sqrt(Math.max(0,sq/total-mean*mean)):0
  const blank=total<16||deviation<.008
  const correction=blank?1:mean<.115?Math.min(1.38,.14/mean):mean>.77?.82:1
  return {blank,correction,mean,deviation}
}
export function inspectArena(spec:ArenaSpec,canvas:HTMLCanvasElement,labels:HTMLCanvasElement,tick:number,stacked:number){
  try{
    const sample=document.createElement('canvas'),ctx=sample.getContext('2d')!
    const scale=Math.min(1,640/canvas.width,400/canvas.height)
    sample.width=Math.max(1,Math.round(canvas.width*scale))
    sample.height=Math.max(1,Math.round(canvas.height*scale))
    const draw=()=>ctx.drawImage(canvas,0,0,sample.width,sample.height)
    draw()
    const metrics=exposure(ctx.getImageData(0,0,sample.width,sample.height).data)
    if(metrics.blank&&lastCheck(spec)?.image)return
    const {correction}=metrics
    canvas.style.filter=correction===1?'':'brightness('+correction+')'
    if(correction!==1){
      ctx.filter=canvas.style.filter
      draw()
      ctx.filter='none'
    }
    ctx.drawImage(labels,0,0,sample.width,sample.height)
    const fps=Number(canvas.dataset.fps)||0
    const summary=[
      canvas.dataset.backend??'webgl2',
      fps?Math.round(fps)+' FPS sampled':'Measuring FPS',
      metrics.blank?'No readable scene. Check graphics support.':Math.round(metrics.mean*100)+'% average light',
      correction!==1?'Exposure adjusted '+Math.round(correction*100)+'%':'',
      stacked?stacked+' labels repositioned':'',
      Number(canvas.dataset.scale)<.999?'Resolution adjusted for this device':'',
    ].filter(Boolean).join(' · ')
    let image=''
    if(!metrics.blank)for(const q of [.77,.51,.3]){
      const jpeg=sample.toDataURL('image/jpeg',q)
      if(jpeg.length<=128*1024&&jpeg.startsWith('data:image/jpeg;base64,')){image=jpeg;break}
    }
    checks.set(sources.get(spec)??spec,{summary,image,correction,fps,measuredAt:tick})
    canvas.dataset.visualCheck=metrics.blank?'blank':correction!==1?'adjusted':'sampled'
  }catch{canvas.dataset.visualCheck='unavailable'}
}
