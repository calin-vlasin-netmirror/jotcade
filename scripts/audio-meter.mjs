// Tap the final output in parallel. Real Web Audio sources, envelopes, clocks
// and the path to the browser's destination are all left intact.
export function monitorOutput(){
  const taps=[]
  const connect=AudioNode.prototype.connect
  AudioNode.prototype.connect=function(...args){
    const result=connect.apply(this,args)
    if(args[0]===this.context.destination){
      const meter=this.context.createAnalyser()
      meter.fftSize=4096
      connect.call(this,meter)
      taps.push({meter,samples:new Float32Array(meter.fftSize)})
    }
    return result
  }
  window.audible=()=>taps.some(({meter,samples})=>{
    if(meter.context.state!=='running')return false
    meter.getFloatTimeDomainData(samples)
    return samples.some(n=>Math.abs(n)>0.00001)
  })
}
export const sound=page=>page.waitForFunction(()=>window.audible(),null,{timeout:6000})
export async function silence(page){
  // Allow fades and the sample window to drain. Require a sustained quiet
  // interval so a single zero crossing cannot be mistaken for a successful mute.
  await page.evaluate(()=>{window.quietSince=0})
  await page.waitForFunction(()=>{
    if(window.audible())window.quietSince=0
    else if(!window.quietSince)window.quietSince=performance.now()
    return window.quietSince && performance.now()-window.quietSince>350
  },null,{timeout:4000})
}
