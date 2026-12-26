import * as T from 'three'
import {temporal} from './temporal'

// View-space lighting works with perspective and orthographic cameras. The
// half-size buffer stores a multiplier, two colour differences and eye depth.
// Nothing persists across frames, including during camera cuts and teleports.
export type FilmOptions={ultra:boolean,arena:boolean}
type Lens=T.PerspectiveCamera|T.OrthographicCamera
export function filmSizes(w:number,h:number,ultra:boolean){
  const pair=(d:number)=>[Math.max(1,Math.ceil(w/d)),Math.max(1,Math.ceil(h/d))] as const
  return {lighting:pair(2),near:pair(4),wide:pair(ultra?12:8)}
}
const vertexShader=`varying vec2 v;
void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`
const common=`
varying vec2 v;
uniform highp sampler2D imageMap, depthMap;
uniform vec2 pixel;
uniform vec4 lens; // near, far, 2 / projection scale (x,y)
float linearZ(vec2 uv){
  float z=texture2D(depthMap,uv).r;
  #ifdef ARENA
    return mix(lens.x,lens.y,z);
  #else
    return lens.x*lens.y/(lens.y-z*(lens.y-lens.x));
  #endif
}
// Depth uses nearest sampling. Reconstruct X/Y at that exact texel's
// centre as well, especially on grazing surfaces and half-resolution passes.
vec3 eye(vec2 at) {
  vec2 uv=clamp((floor(at/pixel)+.5)*pixel,.5*pixel,1.-.5*pixel);
  float z=linearZ(uv);
  vec2 xy=(uv-.5)*lens.zw;
  #ifndef ARENA
    xy*=z;
  #endif
  return vec3(xy,-z);
}
float peak(vec3 c){return max(c.r,max(c.g,c.b));}
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
`
const irradiance=common+`
uniform vec3 sunView;
vec3 slope(vec2 centerUV,vec3 p,vec2 stepUv){
  vec3 a=p-eye(centerUV-stepUv),b=eye(centerUV+stepUv)-p;
  return abs(a.z)<abs(b.z)?a:b;
}
void main(){
  vec2 centerUV=(floor(v/pixel-.25)+.5)*pixel;
  vec3 p=eye(centerUV);
  if(-p.z>=lens.y*.999){gl_FragColor=vec4(1.,0.,0.,-p.z);return;}
  // Shorter one-sided derivatives keep silhouettes from bleeding onto walls.
  vec3 axis=cross(slope(centerUV,p,vec2(pixel.x,0.)),slope(centerUV,p,vec2(0.,pixel.y)));
  vec3 normal=axis*inversesqrt(max(1.e-15,dot(axis,axis)));
  #ifdef ARENA
    float radius=clamp(lens.w*.046,6.,18.);
    vec2 stepUV=1./lens.zw;
  #else
    float radius=clamp(-p.z*.12,.09,1.35);
    vec2 stepUV=1./(-p.z*lens.zw);
  #endif
  float occ=0.;
  vec3 indirect=vec3(0.);
  vec2 dir=vec2(.925,.38);
  for(int i=0;i<TAPS;i++){
    float t=(float(i)+.5)/float(TAPS);
    vec2 delta=stepUV*dir*radius*(.095+t*t);
    // Opposite horizon samples cancel most noise without temporal ghosting.
    for(int k=0;k<2;k++){
      vec2 uv=centerUV+(k==0?delta:-delta);
      vec3 d=eye(uv)-p;
      float d2=max(.0000001,dot(d,d));
      float facing=max(0.,dot(normal,d)*inversesqrt(d2)-.115);
      float weight=facing*max(0.,1.-d2/(radius*radius));
      occ+=weight;
      #ifdef ULTRA
        vec3 radiance=texture2D(imageMap,uv).rgb;
        indirect+=weight*radiance/(.55+peak(radiance));
      #endif
    }
    dir=mat2(-.737369,.67549,-.67549,-.737369)*dir;
  }
  float inv=1./(2.*float(TAPS));
  float contact=0.;
  #if defined(ULTRA) && defined(ARENA)
    // Resolve small shadow casters that are thinner than a shadow texel.
    for(int j=1;j<=6;j++){
      float ds=float(j)*radius*.085;
      vec2 uv=centerUV+sunView.xy*ds*stepUV;
      float gap=-p.z-ds*sunView.z-linearZ(uv);
      contact=max(contact,smoothstep(.22,.85,gap)*(1.-smoothstep(1.8,4.,gap))*(1.-float(j)/9.));
    }
    contact*=smoothstep(.06,.44,dot(normal,sunView));
  #endif
  float visibility=1.-min(.64,occ*inv*2.05+contact*.24);
  vec3 bounce=indirect*inv;
  gl_FragColor=vec4(visibility+.28*luma(bounce),.7*(bounce.rg-bounce.bb),-p.z);
}`
const scatter=`
varying vec2 v;
uniform sampler2D feed;
uniform vec2 strideUV;
vec3 sampleLight(vec2 uv){
  vec3 c=max(vec3(0.),texture2D(feed,uv).rgb);
  #ifdef EXTRACT
    float brightness=max(c.r,max(c.g,c.b));
    // A soft knee avoids flashing when a glint just crosses the threshold.
    c*=smoothstep(.64,1.6,brightness)*min(1.,5./max(.001,brightness));
  #endif
  return c;
}
void main(){
  vec2 d=strideUV;
  vec3 result=sampleLight(v)*4.;
  result+=sampleLight(v+d)+sampleLight(v-d)+sampleLight(v+vec2(-d.x,d.y))+sampleLight(v+vec2(d.x,-d.y));
  result+=2.*(sampleLight(v+vec2(d.x,0.))+sampleLight(v-vec2(d.x,0.))+sampleLight(v+vec2(0.,d.y))+sampleLight(v-vec2(0.,d.y)));
  gl_FragColor=vec4(result*.0625,1.);
}`

const composite=common+`
uniform highp sampler2D ambientMap,nearMap,wideMap;
uniform vec2 halfSize;
uniform vec4 grade;
uniform float strength;
#ifdef ARENA
uniform vec4 sky;
uniform vec2 center,cameraFrame;
uniform vec3 accent,haze,light;
uniform sampler2D clouds;
#ifdef ULTRA
uniform highp sampler2D surfaceMask;
vec3 channelReflection(vec3 c,float depth){
  float weight=texture2D(surfaceMask,v).a-1.;
  if(weight<.02)return c;
  // March the reflected orthographic eye ray over the visible depth
  // buffer only. Outside the frame the material retains its sky reflection.
  vec2 wave=texture2D(clouds,(v-.5)*lens.zw*.0015+vec2(.003,.006)*sky.x).rg;
  vec2 stepUV=vec2((wave.r-.5)*.056,2.*cameraFrame.x*cameraFrame.y)/lens.zw;
  float dz=1.-2.*cameraFrame.x*cameraFrame.x;
  float prior=0.;
  for(int i=1;i<=14;i++){
    float t=float(i)*(.78+.24*float(i));
    vec2 at=v+t*stepUV;
    if(any(lessThan(at,vec2(0.)))||any(greaterThan(at,vec2(1.))))break;
    float hit=depth+dz*t-linearZ(at);
    if(hit>.1&&hit<9.+.19*t){
      float lo=prior,hi=t;
      for(int j=0;j<3;j++){
        float mid=(lo+hi)*.5;
        if(depth+dz*mid>linearZ(v+stepUV*mid))hi=mid;
        else lo=mid;
      }
      at=v+hi*stepUV;
      vec2 border=min(at,1.-at);
      float fade=smoothstep(.0,.055,min(border.x,border.y))*(1.-smoothstep(20.,58.,hi));
      vec3 reflected=min(texture2D(imageMap,at).rgb,vec3(2.5));
      return mix(c,reflected*vec3(.69,.85,.98)+c*.28,fade*weight*.48);
    }
    prior=t;
  }
  return c;
}
#endif



vec3 atmosphere(vec3 c,float depth){
  vec2 xy=(v-.5)*lens.zw;
  float z=depth-790.;
  float height=xy.y*cameraFrame.y-z*cameraFrame.x;
  vec2 world=center+vec2(xy.x,-xy.y*cameraFrame.x-z*cameraFrame.y);
  float fog=0.,beam=0.;
  // Sample drifting extinction along the camera ray in world coordinates.
  for(int j=0;j<4;j++){
    float dist=(float(j)+.5)*23.;
    float alt=max(0.,height+dist*cameraFrame.x);
    vec2 flow=world+vec2(0.,dist*cameraFrame.y)+vec2(-1.9,.27)*sky.x;
    float d=texture2D(clouds,flow*.000089).r;
    fog+=smoothstep(.19,.91,d)*exp(-alt*.036);
    float cover=texture2D(clouds,(flow+light.xy*alt)*vec2(.00027,.000071)).r;
    beam+=smoothstep(.61,.90,cover)*exp(-alt*.011);
  }
  float shadow=texture2D(clouds,world*.00004+sky.x*vec2(-.000045,.000018)).r;
  c*=mix(.88,1.04,smoothstep(.12,.87,shadow));
  vec3 sun=vec3(1.,.82,.56)*sky.z*light.z;
  return mix(c,haze,min(.17,fog*(.032+.041*sky.y)*strength))+sun*beam*.034*strength;
}
#endif
// Bilateral upsample using the stored eye depth rather than the hardware
// depth value. A steep foreground edge mustn't outline the sky.
vec3 gatherLight(float z){
  vec2 loc=v*halfSize-.5;
  vec2 base=floor(loc);
  vec2 f=loc-base;
  vec3 sum=vec3(.003,0.,0.);
  float total=.003;
  #ifdef ARENA
    float limit=1./max(1.25,lens.w*pixel.y*5.);
  #else
    float limit=1./max(.012,z*.028);
  #endif
  for(int i=0;i<4;i++){
    vec2 offset=vec2(float(i%2),float(i/2));
    vec2 bilinear=mix(1.-f,f,offset);
    vec4 q=texture2D(ambientMap,(base+offset+.5)/halfSize);
    float w=bilinear.x*bilinear.y/(1.+abs(q.w-z)*limit);
    sum+=q.rgb*w;total+=w;
  }
  return sum/total;
}
float perceived(vec3 c){return sqrt(max(.0,luma(c)));}
vec3 resolveEdges(vec3 c){
  vec2 dx=vec2(pixel.x,0.),dy=vec2(0.,pixel.y);
  vec3 w=texture2D(imageMap,v-dx).rgb,e=texture2D(imageMap,v+dx).rgb;
  vec3 n=texture2D(imageMap,v+dy).rgb,s=texture2D(imageMap,v-dy).rgb;
  float lw=perceived(w),le=perceived(e),ln=perceived(n),ls=perceived(s);
  float hi=max(max(lw,le),max(ln,ls)),lo=min(min(lw,le),min(ln,ls));
  vec3 mean=(w+e+n+s)*.25;
  float contrast=(hi-lo)/max(.23,hi);
  vec3 detail=clamp(c+(c-mean)*.29,min(c,min(min(n,s),min(w,e))),max(c,max(max(n,s),max(w,e))));
  if(contrast<.09)return detail;
  vec2 edge=vec2(ln-ls,lw-le);
  vec2 shift=edge*pixel*.68/max(.001,length(edge));
  vec3 aa=.5*(texture2D(imageMap,v+shift).rgb+texture2D(imageMap,v-shift).rgb);
  return mix(detail,aa,smoothstep(.09,.48,contrast)*.77);
}
vec3 halo(sampler2D tex,vec2 stepUV){
  vec2 d=stepUV;
  return (texture2D(tex,v+d).rgb+texture2D(tex,v-d).rgb+
    texture2D(tex,v+vec2(d.x,-d.y)).rgb+texture2D(tex,v+vec2(-d.x,d.y)).rgb)*.25;
}
void main(){
  vec3 c=resolveEdges(texture2D(imageMap,v).rgb);
  float z=linearZ(v);
  vec3 illumination=gatherLight(z);
  vec3 bounce=vec3(illumination.yz,0.);
  c*=mix(vec3(1.),vec3(illumination.x)+bounce-luma(bounce),.91);
  vec3 flare=halo(nearMap,pixel*2.8)*.58+halo(wideMap,pixel*8.)*.42;
  c+=grade.w*flare;
  #ifdef ARENA
    #ifdef ULTRA
    c=channelReflection(c,z);
  #endif
    c=atmosphere(c,z);
  #endif
  // Linear HDR shoulder. Preserve saturation of spells, metal and fire.
  c=max(vec3(0.),c);
  float p=peak(c);
  float over=max(0.,p-.67);
  c*=(p-over+over/(1.+3.04*over))/max(.00001,p);
  float y=luma(c);
  c=mix(vec3(y),c,grade.x);
  c*=1.+(grade.y-1.)*(2.*smoothstep(.02,.45,y)-1.);
  #ifdef ARENA
    c+=accent*grade.z*strength*(.003+.13*y*(1.-y));
    vec2 radius=v-.5;
    c*=1.-strength*.54*dot(radius,radius);
  #endif
  gl_FragColor=vec4(max(c,vec3(0.)),1.);
  #include <colorspace_fragment>
}`

export function createFilm(renderer:T.WebGLRenderer,{ultra,arena}:FilmOptions){
  const source=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthTexture:new T.DepthTexture(1,1)})
  const canAccumulate=ultra&&!(typeof matchMedia!=='undefined'&&
    (matchMedia('(pointer: coarse)').matches||matchMedia('(prefers-reduced-motion: reduce)').matches))
  const history=canAccumulate?temporal(source):undefined
  const target=()=>new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false})
  const lighting=target(),near=target(),wide=target()
  lighting.texture.minFilter=lighting.texture.magFilter=T.NearestFilter
  const image=new T.Scene(),ortho=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const plane=new T.BufferGeometry()
  plane.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
  plane.setAttribute('uv',new T.Float32BufferAttribute([0,0,2,0,0,2],2))
  const size=new T.Vector2()
  const uniforms={
    surfaceMask:{value:source.texture},imageMap:{value:source.texture},depthMap:{value:source.depthTexture},
    ambientMap:{value:lighting.texture},nearMap:{value:near.texture},wideMap:{value:wide.texture},
    sunView:{value:new T.Vector3()},pixel:{value:new T.Vector2()},lens:{value:new T.Vector4()},halfSize:{value:new T.Vector2()},
    clouds:{value:null as T.Texture|null},grade:{value:new T.Vector4(1.025,1.04,0,.145)},
    accent:{value:new T.Color()},haze:{value:new T.Color()},center:{value:new T.Vector2()},
    light:{value:new T.Vector3()},sky:{value:new T.Vector4()},strength:{value:1},cameraFrame:{value:new T.Vector2()},
  }
  const defines={TAPS:ultra?7:4,...(arena?{ARENA:1}:{}),...(ultra?{ULTRA:1}:{})}
  const material=(fragmentShader:string,extra={})=>new T.ShaderMaterial({
    vertexShader,fragmentShader,depthTest:false,depthWrite:false,toneMapped:false,uniforms,defines:{...defines,...extra}
  })
  const occlusion=material(irradiance),final=material(composite)
  function blur(input:T.Texture,extract:boolean){
    const m=material(scatter,extract?{EXTRACT:1}:{})
    const strideUV=new T.Vector2()
    m.uniforms={feed:{value:input},strideUV:{value:strideUV}}
    return {m,strideUV}
  }
  const close=blur(source.texture,true),broad=blur(near.texture,false)
  const tri=new T.Mesh(plane,occlusion)
  tri.frustumCulled=false;image.add(tri)
  const pass=(mat:T.ShaderMaterial,to:T.WebGLRenderTarget|null)=>{
    tri.material=mat
    renderer.setRenderTarget(to)
    renderer.render(image,ortho)
  }
  let width=0,height=0
  return {
    uniforms,
    invalidate(){history?.invalidate()},
    render(scene:T.Scene,camera:Lens,sun?:T.DirectionalLight){
      renderer.getDrawingBufferSize(size)
      if(!size.x||!size.y)return
      if(size.x!==width||size.y!==height){
        width=size.x;height=size.y
        const dims=filmSizes(width,height,ultra)
        source.setSize(width,height)
        lighting.setSize(...dims.lighting)
        near.setSize(...dims.near)
        wide.setSize(...dims.wide)
        uniforms.pixel.value.set(1/width,1/height)
        uniforms.halfSize.value.set(...dims.lighting)
        close.strideUV.set(1.32/width,1.32/height)
        broad.strideUV.set(1.25/near.width,1.25/near.height)
      }
      const proj=camera.projectionMatrix.elements
      uniforms.lens.value.set(camera.near,camera.far,2/proj[0],2/proj[5])
      const reset=renderer.info.autoReset
      if(reset){renderer.info.reset();renderer.info.autoReset=false}
      const dst=renderer.getRenderTarget()
      try{
        renderer.setRenderTarget(source)
        const resolved=history?history.render(renderer,scene,camera,pass):source.texture
        if(!history)renderer.render(scene,camera)
        uniforms.imageMap.value=resolved
        close.m.uniforms.feed.value=resolved
        if(sun)uniforms.sunView.value.subVectors(sun.position,sun.target.position).transformDirection(camera.matrixWorldInverse)
        pass(occlusion,lighting)
        pass(close.m,near)
        pass(broad.m,wide)
        pass(final,dst)
      }finally{
        renderer.info.autoReset=reset
        if(renderer.getRenderTarget()!==dst)renderer.setRenderTarget(dst)
      }
    },
    dispose(){
      history?.dispose()
      for(const part of [plane,source,lighting,near,wide,occlusion,close.m,broad.m,final])part.dispose()
    }
  }
}
