import type {CreativeProject} from '../../src/creative/types'
import {projectDirection,directionToken} from '../../src/graphicsDirector'
import {inputs} from '../../src/creative/interactions'
import {checkProject} from '../../src/creative/project'
import {createFree} from '../../src/creative/free/game'
import {modelKinds,type FreeFrame} from '../../src/creative/free/api'
import {readComposition} from '../creativeComposition'
import renderer from './renderer.json'

export type VisualBrowser={
  quickAction:(action:'screenshot',options:ReturnType<typeof screenshotRequest>)=>Promise<Response>
}

const maxBytes=512*1024
const maxWork=2_000_000

// Use the same sandbox, release semantics and action parser as the playtest.
// Keep no mutable simulation state in the document. Voice, chat, artwork URLs,
// the authoring prompt and scripts never leave the Worker for the browser.
export function replay(project:CreativeProject,actions?:string){
  if(!project.format||project.studio||checkProject(project).length)throw Error('Unsupported project')
  if(!actions){
    const tests=readComposition(project)?.tests
    // A creator may test an invalid action first. Prefer a win, then a
    // positive score, then the route with the most meaningful interactions.
    const rank=(test:NonNullable<typeof tests>[number])=>
      (test.field==='won'&&test.value===1?20000:test.field==='score'&&test.value>0?10000:0)+
      (inputs(test.actions)??[]).reduce((n,step)=>n+(step.bits?100+Math.min(step.duration,30):0),0)
    actions=tests?.slice().sort((a,b)=>rank(b)-rank(a))[0]?.actions??'right 18;a;right 18'
  }
  const steps=actions.length<=200&&inputs(actions)
  if(!steps||!steps.length)throw Error('Unsupported input')
  const halfway=Math.max(1,Math.floor(steps.reduce((sum,part)=>sum+part.duration,0)/2))
  const sim=createFree(project)
  const frames:FreeFrame[]=[]
  let work=0
  function sample(){
    const {tick,score,status,commands}=sim.frame()
    work+=sim.drawCost()
    if(work>maxWork)throw Error('Render budget')
    frames.push({tick,score,status,commands})
  }
  sample()
  for(const {duration,bits} of steps){
    if(sim.state.status!=='running')break
    for(let i=0;i<duration;i++){
      work+=sim.step(bits)
      if(work>maxWork)throw Error('Simulation budget')
      if(sim.state.tick===halfway)sample()
      if(sim.state.status!=='running')break
    }
  }
  if(frames.at(-1)?.tick!==sim.state.tick)sample()
  if(frames.length<2)throw Error('No replay')
  const json=JSON.stringify({format:project.format,frames,environments:project.environments,lighting:directionToken(projectDirection(project))})
    .replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026')
  if(new TextEncoder().encode(json).length>maxBytes)throw Error('Display list budget')
  // Expose only canonical built-in names, never arbitrary script strings.
  // This is evidence from a separate replay, not a claim of camera visibility.
  const models=new Set<string>()
  if(project.format==='3d')for(const frame of frames)for(const {op,args} of frame.commands){
    if(op==='model'&&typeof args[0]==='string'&&modelKinds.includes(args[0]))models.add(args[0])
  }
  return {...(models.size?{sampledModels:[...models]}:{}),json,actions,frames:frames.map(({tick,score,status})=>({tick,score,status}))}
}

export function screenshotRequest({json,frames}:ReturnType<typeof replay>,timeout:number){
  const nonce=crypto.randomUUID().replaceAll('-','')
  // Decompress only the fixed first-party renderer created by vision-build.
  // The JSON data is inert even for a text label containing </script>.
  const html=`<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'">
<style nonce="${nonce}">body{margin:0;background:#111}canvas{display:block}</style></head>
<body><script id="frames" type="application/json">${json}</script>
<script nonce="${nonce}">
(async()=>{
  const bytes=Uint8Array.from(atob('${renderer.gzip}'),c=>c.charCodeAt(0));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const script=document.createElement('script');
  script.nonce='${nonce}';
  script.textContent=await new Response(stream).text();
  document.body.appendChild(script);
})();
</script></body></html>`
  return {
    html,cacheTTL:0,viewport:{width:640,height:360*frames.length,deviceScaleFactor:1},
    rejectRequestPattern:['^https?://','^wss?://'],
    screenshotOptions:{type:'jpeg' as const,quality:85},
    waitForSelector:{selector:'body#rendered',timeout},
  }
}

// The browser returns a binary JPEG. Validate its actual frame dimensions
// before sending any pixels to a second provider, including on generic MIME.
function checkSize(data:Uint8Array,height:number){
  if(data[0]!==255||data[1]!==216||data.at(-2)!==255||data.at(-1)!==217)return false
  const word=(at:number)=>data[at]*256+data[at+1]
  for(let p=2;p+8<data.length;){
    if(data[p++]!==255)return false
    while(data[p]===255)p++
    const marker=data[p++],size=word(p)
    if(size<2||p+size>data.length||marker===218)return false
    // Baseline, extended sequential or progressive start of frame.
    if(marker===192||marker===193||marker===194)return size>=8&&word(p+3)===height&&word(p+5)===640
    p+=size
  }
  return false
}

export class CaptureError extends Error{}

async function image(response:Response,height:number){
  const mime=response.headers.get('Content-Type')?.split(';')[0].toLowerCase()
  if(!response.ok){
    await response.body?.cancel()
    throw new CaptureError(response.status===429?'The browser service reached its request limit. Retry later.':
      'The browser service could not render this scene (HTTP '+response.status+').')
  }
  if(!response.body||(mime&&mime!=='image/jpeg'&&mime!=='application/octet-stream')||
      Number(response.headers.get('Content-Length'))>maxBytes){
    await response.body?.cancel()
    throw new CaptureError('The browser returned an unsupported or oversized image.')
  }
  const reader=response.body.getReader()
  const bytes=new Uint8Array(maxBytes)
  let offset=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    if(offset+value.length>maxBytes){
      await reader.cancel()
      throw new CaptureError('The browser screenshot exceeded the review size limit.')
    }
    bytes.set(value,offset)
    offset+=value.length
  }
  if(!checkSize(bytes.subarray(0,offset),height))throw new CaptureError('The browser returned an incomplete screenshot or incorrect frame dimensions.')
  let binary=''
  for(let i=0;i<offset;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(offset,i+8192)))
  const browserMs=Number(response.headers.get('X-Browser-Ms-Used'))
  return {url:'data:image/jpeg;base64,'+btoa(binary),
    ...(Number.isSafeInteger(browserMs)&&browserMs>0?{browserMs}:{})}
}

export async function capture(browser:VisualBrowser,scene:ReturnType<typeof replay>,timeout:number){
  let timer:ReturnType<typeof setTimeout>|undefined
  try{
    const request=screenshotRequest(scene,timeout)
    return await Promise.race([
      browser.quickAction('screenshot',request).then(response=>image(response,request.viewport.height)),
      new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('Capture timed out')),timeout)}),
    ])
  }finally{
    clearTimeout(timer)
  }
}
