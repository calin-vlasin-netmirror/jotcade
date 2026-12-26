import {redrawForCapture} from './captureScene'

export const crew = [
  ['Game designer','Describe the core loop, pacing and exactly one high-impact change with a measurable objective.'],
  ['Game developer','Translate the goal into feasible rules, event triggers and state changes. Preserve unrelated systems.'],
  ['Level designer','Plan one memorable spatial or puzzle sequence. Include a fair route, difficulty ramp and recovery.'],
  ['Art director','Set the palette, readability, silhouettes and lighting. Use the supplied frame metrics if present.'],
  ['Animator','Define poses, anticipation, transition timing and hit reactions that fit this engine.'],
  ['Sound designer','Plan original ambient loops, impact and reward cues with clear trigger conditions.'],
  ['QA tester','Design a short playable test using exact controls and expected results. Identify a failure case.'],
  ['Performance engineer','Identify a likely bottleneck and propose a bounded alternative. Give a measurement plan.'],
  ['Balance designer','Propose numeric tuning and a controlled comparison to detect unfair advantages.'],
] as const

// Metrics are computed locally. Sending a JPEG is a separate explicit choice.
export function captureFrame(){
  try{
    const canvas=document.querySelector<HTMLCanvasElement>('#pane-preview canvas')
    if(!canvas||!canvas.width||!canvas.height)return ''
    redrawForCapture.get(canvas)?.()
    const scale=Math.min(1,640/canvas.width,400/canvas.height)
    const sample=document.createElement('canvas')
    sample.width=Math.round(canvas.width*scale)
    sample.height=Math.round(canvas.height*scale)
    const ctx=sample.getContext('2d')!
    ctx.drawImage(canvas,0,0,sample.width,sample.height)
    if(!sampleFrame(ctx.getImageData(0,0,sample.width,sample.height).data))return ''
    for(const quality of [.78,.5,.25]){
      const jpeg=sample.toDataURL('image/jpeg',quality)
      if(jpeg.startsWith('data:image/jpeg;base64,')&&jpeg.length<=128*1024)return jpeg
    }
  }catch{/* Some WebGL canvases cannot be read between frames. */}
  return ''
}
export function sampleFrame(rgba:Uint8ClampedArray){
  let dark=0,light=0,sum=0,squares=0,count=0
  for(let i=0;i<rgba.length;i+=4){
    if(rgba[i+3]<32)continue
    const l=(rgba[i]*.2126+rgba[i+1]*.7152+rgba[i+2]*.0722)/255
    dark+=Number(l<.11);light+=Number(l>.9);sum+=l;squares+=l*l;count++
  }
  if(count<16)return ''
  const avg=sum/count
  return 'Preview sample · '+Math.round(dark/count*100)+'% deep shadows, '+Math.round(light/count*100)+
    '% highlights, mean brightness '+avg.toFixed(2)+', deviation '+Math.sqrt(Math.max(0,squares/count-avg*avg)).toFixed(2)+'.'
}
export function captureMetrics(){
  try{
    const canvas=document.querySelector<HTMLCanvasElement>('#pane-preview canvas')
    if(!canvas||!canvas.width||!canvas.height)return ''
    redrawForCapture.get(canvas)?.()
    const sample=document.createElement('canvas')
    sample.width=64;sample.height=36
    const ctx=sample.getContext('2d')!
    ctx.drawImage(canvas,0,0,64,36)
    return sampleFrame(ctx.getImageData(0,0,64,36).data)
  }catch{return ''}
}
export function reviewTask(role:number,goal:string,previous:string,metrics:string,limit:number){
  const [name,task]=crew[role]
  const directive=name+' review. '+task+' Advisory only. Never claim tests or edits. Use the creator’s language.\n'
  const details=[role===3?metrics:'',previous?'Previous review: '+previous:''].filter(Boolean).join('\n')
  return (directive+goal.trim()+'\n'+details).trim().slice(0,limit)
}
export function productionBrief(goal:string,notes:string[],limit:number){
  const start='Build this change. Keep unrelated behavior. '+goal.trim()
  if(!notes.length)return start.slice(0,limit)
  const remaining=limit-start.length-notes.length
  if(remaining<notes.length*35)return start.slice(0,limit)
  return [start,...notes.map(n=>n.replace(/\s+/g,' ').slice(0,Math.floor(remaining/notes.length)))].join('\n')
}
