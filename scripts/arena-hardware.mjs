// Use installed Chrome + native ANGLE. The canvas itself must identify a physical GPU.
export const hardwareLaunch={
  channel:process.env.JOTCADE_BROWSER||'chrome',headless:true,
  args:['--enable-gpu','--force_high_performance_gpu','--disable-background-timer-throttling',
    '--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows',
    ...(process.platform==='win32'?['--use-angle=d3d11']:[])]
}

export function physicalGPU(canvas){
  const gl=canvas.getContext('webgl2')
  const dbg=gl?.getExtension('WEBGL_debug_renderer_info')
  const renderer=dbg&&gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)
  if(!renderer||/swiftshader|llvmpipe|software|basic render|warp|virtualbox|vmware/i.test(renderer)||
    !/NVIDIA|GeForce|Radeon|AMD|Intel|Apple M|Adreno|Mali/i.test(renderer))throw Error('Hardware GPU unverified '+renderer)
  return renderer
}

export function stats(values){
  if(!values.length)throw Error('No timing samples')
  const sorted=values.slice().sort((a,b)=>a-b)
  const p=q=>+sorted[Math.ceil(sorted.length*q)-1].toFixed(2)
  return {n:values.length,avg:+(values.reduce((a,b)=>a+b,0)/values.length).toFixed(2),p50:p(.5),p95:p(.95),p99:p(.99)}
}
