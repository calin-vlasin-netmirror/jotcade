import type {WebGLRenderer} from 'three'

/** Some browsers hand out a renderer that draws with the processor, which would keep it busy all the time. */
export function drawsInSoftware(engine:WebGLRenderer){
  const gl=engine.getContext(),names=gl.getExtension('WEBGL_debug_renderer_info')
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(gl.getParameter(names?names.UNMASKED_RENDERER_WEBGL:gl.RENDERER)))
}
