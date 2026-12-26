// Both backends consume a single, pre-painted sprite sheet. Its top row is
// the scenery, so a full frame (including parallax) costs one GPU draw call.
export type Region={x:number;y:number;w:number;h:number}
type Backend={
  draw:(region:Region,x:number,y:number,w:number,h:number,flip?:boolean)=>void
  flush:()=>void
  dispose:()=>void
}

function webgl(gl:WebGLRenderingContext,sheet:HTMLCanvasElement,scale:number):Backend|null {
  const program=gl.createProgram()
  if(!program)return null
  function attach(type:number,source:string) {
    const shader=gl.createShader(type)
    if(!shader)return
    gl.shaderSource(shader,source)
    gl.compileShader(shader)
    gl.attachShader(program!,shader)
    gl.deleteShader(shader)
  }
  attach(gl.VERTEX_SHADER,`
    attribute vec4 vertex;
    varying vec2 uv;
    void main(){
      gl_Position = vec4(vertex.x/400.-1., 1.-vertex.y/240., 0., 1.);
      uv = vertex.zw;
    }`)
  attach(gl.FRAGMENT_SHADER,`
    precision mediump float;
    varying vec2 uv;
    uniform sampler2D atlas;
    void main(){ gl_FragColor = texture2D(atlas,uv); }`)
  gl.bindAttribLocation(program,0,'vertex')
  gl.linkProgram(program)
  const texture=gl.createTexture()
  const buffer=gl.createBuffer()
  function dispose() {
    gl.deleteTexture(texture)
    gl.deleteBuffer(buffer)
    gl.useProgram(null)
    gl.deleteProgram(program)
  }
  if(!gl.getProgramParameter(program,gl.LINK_STATUS) || !texture || !buffer){
    dispose()
    return null
  }
  gl.useProgram(program)
  gl.bindTexture(gl.TEXTURE_2D,texture)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,1)
  for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE)
  for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,scale>1?gl.LINEAR:gl.NEAREST)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,sheet)
  if(gl.getError()!==gl.NO_ERROR){dispose();return null}
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0)
  const vertices=new Float32Array(256*6*4)
  gl.bufferData(gl.ARRAY_BUFFER,vertices.byteLength,gl.STREAM_DRAW)
  let count=0
  function vertex(x:number,y:number,u:number,v:number) {
    vertices[count++]=x
    vertices[count++]=y
    vertices[count++]=u
    vertices[count++]=v
  }
  function flush() {
    if(!count)return
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight)
    gl.bufferSubData(gl.ARRAY_BUFFER,0,vertices.subarray(0,count))
    gl.drawArrays(gl.TRIANGLES,0,count/4)
    count=0
  }
  const du=scale/sheet.width,dv=scale/sheet.height
  function draw(r:Region,x:number,y:number,w:number,h:number,flip=false) {
    if(count===vertices.length)flush()
    const u=(r.x+(flip?r.w:0))*du, right=(r.x+(flip?0:r.w))*du
    const v=r.y*dv,bottom=(r.y+r.h)*dv
    vertex(x,y,u,v)
    vertex(x+w,y,right,v)
    vertex(x,y+h,u,bottom)
    vertex(x,y+h,u,bottom)
    vertex(x+w,y,right,v)
    vertex(x+w,y+h,right,bottom)
  }
  return {draw,flush,dispose}
}

function canvas2d(canvas:HTMLCanvasElement,sheet:HTMLCanvasElement,scale:number):Backend {
  let target=canvas
  // A lost WebGL canvas cannot acquire a 2D context. Keep the original
  // element in the layout for React, input and accessibility until restart.
  if(!canvas.getContext('2d',{alpha:false})){
    target=document.createElement('canvas')
    target.setAttribute('aria-hidden','true')
    target.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none'
    target.style.imageRendering=canvas.style.imageRendering
    canvas.after(target)
  }
  const ctx=target.getContext('2d',{alpha:false})!
  return {
    draw(r,x,y,w,h,flip) {
      if(target.width!==canvas.width || target.height!==canvas.height){
        target.width=canvas.width
        target.height=canvas.height
      }
      const d=target.width/800
      ctx.setTransform(flip?-d:d,0,0,d,flip?(x+w)*d:0,0)
      ctx.imageSmoothingEnabled=scale>1
      ctx.drawImage(sheet,r.x*scale,r.y*scale,r.w*scale,r.h*scale,flip?0:x,y,w,h)
    },
    flush(){},
    dispose(){if(target!==canvas)target.remove()},
  }
}

export function spriteBatch(canvas:HTMLCanvasElement,sheet:HTMLCanvasElement,scale:number):Backend {
  let gpu:Backend|null=null
  try {
    const gl=canvas.getContext('webgl',{alpha:false,antialias:false,depth:false,stencil:false})
    if(gl && !gl.isContextLost())gpu=webgl(gl,sheet,scale)
  } catch {
    // Some browser privacy settings throw instead of returning null.
  }
  let backend=gpu??canvas2d(canvas,sheet,scale)
  canvas.dataset.renderer=gpu?'webgl':'canvas'
  function lost(event:Event) {
    event.preventDefault()
    if(!gpu)return
    gpu=null
    backend=canvas2d(canvas,sheet,scale)
    canvas.dataset.renderer='canvas'
  }
  canvas.addEventListener('webglcontextlost',lost)
  return {
    draw:(r,x,y,w,h,flip)=>backend.draw(r,x,y,w,h,flip),
    flush:()=>backend.flush(),
    dispose(){
      canvas.removeEventListener('webglcontextlost',lost)
      backend.dispose()
    },
  }
}
