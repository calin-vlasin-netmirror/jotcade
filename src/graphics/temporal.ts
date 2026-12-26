import * as T from 'three'

// Subpixel positions are centred exactly over the eight-frame cycle. The
// camera used for input, culling and HUD projection is restored after draw.
export const offsets=[
  [-.3125,-.0625],[.0625,.3125],[.3125,-.1875],[-.0625,-.4375],
  [-.4375,.1875],[.1875,.0625],[-.1875,-.3125],[.4375,.4375]
] as const
type Lens=T.PerspectiveCamera|T.OrthographicCamera
export function shiftLens(camera:Lens,i:number,width:number,height:number){
  const [x,y]=offsets[i%offsets.length]
  const proj=camera.projectionMatrix
  const ortho=camera instanceof T.OrthographicCamera
  const sign=ortho?2:-2
  const n=ortho?12:8
  proj.elements[n]+=sign*x/width
  proj.elements[n+1]+=sign*y/height
  camera.projectionMatrixInverse.copy(proj).invert()
}

const fragmentShader=`
varying vec2 v;
uniform highp sampler2D currentFrame,previousFrame,currentZ;
uniform mat4 toPrevious;
uniform vec2 texel;
uniform float reuse;
uniform vec3 cameraInfo;
float eyeDistance(float z){
  float n=cameraInfo.x, f=cameraInfo.y;
  if(cameraInfo.z>.5)return mix(n,f,z);
  return n*f/max(f-z*(f-n),.000001);
}
// Clamp history in luminance/chroma space to reject departed heroes and
// projectiles. A depth rejection alone would miss motion on the same plane.
vec3 packColor(vec3 c){
  return vec3(dot(c,vec3(.25,.5,.25)),.5*(c.r-c.b),c.g*.5-.25*(c.r+c.b));
}
vec3 unpackColor(vec3 c){
  return vec3(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z);
}
void main(){
  float z=texture2D(currentZ,v).x;
  vec3 c=texture2D(currentFrame,v).rgb;
  float d=eyeDistance(z);
  gl_FragColor=vec4(c,min(65000.,d));
  if(reuse<.01||z>=.999999)return;
  vec4 clip=toPrevious*vec4(v*2.-1.,z*2.-1.,1.);
  if(clip.w<.00001)return;
  vec3 ndc=clip.xyz/clip.w;
  if(any(greaterThan(abs(ndc),vec3(.99999))))return;
  vec2 uv=ndc.xy*.5+.5;
  vec4 hist=texture2D(previousFrame,uv);
  float projected=eyeDistance(ndc.z*.5+.5);
  float threshold=cameraInfo.z>.5?1.65:max(.003,.016*d);
  float confidence=1.-smoothstep(threshold*.26,threshold,abs(hist.a-projected));
  if(confidence<=.0)return;
  vec2 dx=vec2(texel.x,0.),dy=vec2(0.,texel.y);
  vec3 a=packColor(texture2D(currentFrame,v+dx).rgb);
  vec3 b=packColor(texture2D(currentFrame,v-dx).rgb);
  vec3 e=packColor(texture2D(currentFrame,v+dy).rgb);
  vec3 f=packColor(texture2D(currentFrame,v-dy).rgb);
  vec3 now=packColor(c);
  vec3 lo=min(now,min(min(a,b),min(e,f)));
  vec3 hi=max(now,max(max(a,b),max(e,f)));
  vec3 old=packColor(hist.rgb);
  vec3 prev=clamp(old,lo,hi);
  float discrepancy=abs(now.x-old.x)/(.09+max(now.x,old.x));
  float stability=1.-.84*smoothstep(.14,.65,discrepancy);
  float motion=length((uv-v)/texel);
  float blend=.78*confidence*stability*(1.-smoothstep(13.,90.,motion));
  gl_FragColor.rgb=max(vec3(0.),mix(c,unpackColor(prev),blend));
}`

export function temporal(source:T.WebGLRenderTarget){
  const make=()=>new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false})
  let last=make(),next=make()
  const prev=new T.Matrix4(),view=new T.Matrix4(),lens=new T.Matrix4(),savedInverse=new T.Matrix4()
  const u={
    reuse:{value:0},texel:{value:new T.Vector2()},toPrevious:{value:new T.Matrix4()},
    previousFrame:{value:last.texture},currentFrame:{value:source.texture},currentZ:{value:source.depthTexture},
    cameraInfo:{value:new T.Vector3()}
  }
  const material=new T.ShaderMaterial({uniforms:u,depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader})
  let count=0,priorCamera:Lens|undefined,previousScene:T.Scene|undefined,previousTime=0
  return {
    render(renderer:T.WebGLRenderer,scene:T.Scene,camera:Lens,pass:(m:T.ShaderMaterial,to:T.WebGLRenderTarget)=>void){
      const {width,height}=source
      const time=performance.now()
      const reallocate=last.width!==width||last.height!==height
      if(reallocate){
        last.setSize(width,height);next.setSize(width,height)
        u.texel.value.set(1/width,1/height)
      }
      if(reallocate||camera!==priorCamera||scene!==previousScene||time-previousTime>160||!lens.equals(camera.projectionMatrix))count=0
      priorCamera=camera;previousScene=scene;previousTime=time
      lens.copy(camera.projectionMatrix);savedInverse.copy(camera.projectionMatrixInverse)
      try{
        if(count)shiftLens(camera,count-1,width,height)
        renderer.render(scene,camera)
        view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
        u.toPrevious.value.copy(view).invert().premultiply(prev)
        u.cameraInfo.value.set(camera.near,camera.far,Number(camera instanceof T.OrthographicCamera))
        u.reuse.value=count?1:0
        u.previousFrame.value=last.texture
        pass(material,next)
        prev.copy(view)
        const swap=last;last=next;next=swap
        count++
        return last.texture
      }finally{
        camera.projectionMatrix.copy(lens);camera.projectionMatrixInverse.copy(savedInverse)
      }
    },
    invalidate(){count=0},
    dispose(){last.dispose();next.dispose();material.dispose()}
  }
}
