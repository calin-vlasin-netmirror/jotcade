/// <reference types="@webgpu/types" />

// The custom Three.js terrain shaders remain on WebGL2. Ultra resolves fine
// silhouettes using a separate WebGPU presentation surface. Keep the primary
// surface intact so switching adapters or losing the device cannot hide play.
export const resolveShader=`
@group(0) @binding(0) var frame:texture_2d<f32>;
@group(0) @binding(1) var smoothSampler:sampler;
@vertex fn vertex(@builtin(vertex_index) id:u32)->@builtin(position) vec4f {
  let q=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
  return vec4f(q[id],0,1);
}
fn rgb(uv:vec2f)->vec3f { return textureSampleLevel(frame,smoothSampler,uv,0.0).rgb; }
fn light(c:vec3f)->f32 { return dot(c,vec3f(.2126,.7152,.0722)); }
@fragment fn pixel(@builtin(position) p:vec4f)->@location(0) vec4f {
  let uv=p.xy/vec2f(textureDimensions(frame));
  let texel=1.0/vec2f(textureDimensions(frame));
  let c=rgb(uv);
  let n=rgb(uv-vec2f(0,texel.y)); let s=rgb(uv+vec2f(0,texel.y));
  let e=rgb(uv+vec2f(texel.x,0)); let w=rgb(uv-vec2f(texel.x,0));
  let edge=vec2f(light(s)-light(n), light(w)-light(e));
  let strength=length(edge);
  let tangent=texel*.74*edge/max(.001,strength);
  let aa=(rgb(uv-tangent)+rgb(uv+tangent))*.5;
  let detail=c+clamp((c-(n+s+e+w)*.25)*.36,vec3f(-.06),vec3f(.06));
  return vec4f(mix(detail,mix(c,aa,.60),smoothstep(.06,.23,strength)),1);
}`
export function gpuResolve(source:HTMLCanvasElement){
  const gpu=navigator.gpu
  if(!gpu)return
  const display=document.createElement('canvas')
  display.setAttribute('aria-hidden','true')
  display.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none'
  let device:GPUDevice|undefined,texture:GPUTexture|undefined,context:GPUCanvasContext|null=null
  let pipeline:GPURenderPipeline|undefined,sampler:GPUSampler|undefined,input:GPUBindGroup|undefined
  let disposed=false
  function dispose(){
    if(disposed)return
    disposed=true;display.remove()
    texture?.destroy();context?.unconfigure();device?.destroy()
  }
  async function init(){
    const adapter=await gpu.requestAdapter()
    // A second software rasterizer cannot improve throughput. In particular
    // a simultaneous SwiftShader WebGPU surface can lose the WebGL context.
    if(!adapter||adapter.info?.isFallbackAdapter||adapter.info?.architecture==='swiftshader'||disposed)return
    const ready=await adapter.requestDevice()
    if(disposed){ready.destroy();return}
    device=ready
    void device.lost.then(dispose)
    device.addEventListener('uncapturederror',dispose)
    context=display.getContext('webgpu')
    if(!context){dispose();return}
    const format=gpu.getPreferredCanvasFormat()
    context.configure({device,format,alphaMode:'opaque'})
    sampler=device.createSampler({minFilter:'linear',magFilter:'linear'})
    const module=device.createShaderModule({code:resolveShader})
    pipeline=await device.createRenderPipelineAsync({layout:'auto',
      vertex:{module,entryPoint:'vertex'},fragment:{module,entryPoint:'pixel',targets:[{format}]}})
  }
  void init().catch(dispose)
  return {
    present(active:boolean){
      if(disposed||!pipeline||!device||!sampler||!context)return false
      if(!active){display.remove();return false}
      try{
        const width=source.width,height=source.height
        if(!texture||display.width!==width||display.height!==height){
          if(!width||!height||Math.max(width,height)>device.limits.maxTextureDimension2D){dispose();return false}
          display.width=width;display.height=height
          texture?.destroy()
          texture=device.createTexture({size:[width,height],format:'rgba8unorm',
            usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_DST})
          input=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
            entries:[{binding:0,resource:texture.createView()},{binding:1,resource:sampler}]})
        }
        device.queue.copyExternalImageToTexture({source},{texture},[width,height])
        const commands=device.createCommandEncoder()
        const pass=commands.beginRenderPass({colorAttachments:[{
          view:context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]})
        pass.setPipeline(pipeline);pass.setBindGroup(0,input!);pass.draw(3);pass.end()
        device.queue.submit([commands.finish()])
        if(display.style.filter!==source.style.filter)display.style.filter=source.style.filter
        if(!display.isConnected)source.after(display)
        return true
      }catch{dispose();return false}
    },dispose
  }
}
