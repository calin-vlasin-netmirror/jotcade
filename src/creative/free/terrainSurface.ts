import {paletteOutput} from '../../game3d/detail'
import {BackSide,Color,DoubleSide,Mesh,ShaderMaterial,SphereGeometry} from 'three'
import type {WorldSpec} from './worldTiles'

// Display-referred lighting matches the procedural actors in this renderer.
// The ground, water, trees and horizon share one haze colour and sun angle.
const common=`
  uniform float clockTime,biome,amplitude,reach,shelf;
  uniform vec3 mist,zenith;
  const vec3 sun=vec3(-.582,.500,-.642);
  float sat(float x){return clamp(x,0.,1.);}
  float hash(vec2 p){
    vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
    v+=dot(v,v.yzx+33.33);
    return fract((v.x+v.y)*v.z);
  }
  float patchNoise(vec2 p){
    vec2 k=floor(p),u=fract(p);
    u=u*u*(3.-2.*u);
    return mix(mix(hash(k),hash(k+vec2(1.,0.)),u.x),
               mix(hash(k+vec2(0.,1.)),hash(k+vec2(1.,1.)),u.x),u.y);
  }
  float fadeAt(vec3 p){
    return smoothstep(.17,1.,length(cameraPosition.xz-p.xz)/reach);
  }
  float ridge(vec2 bearing){
    float a=patchNoise(bearing*5.+.1);
    return .16*a+.06*patchNoise(bearing*13.+3.4)+.022*patchNoise(bearing*35.+5.1);
  }
  vec3 panorama(vec3 d,vec3 c){
    float altitude=d.y;
    if(altitude>.26)return c;
    vec2 bearing=d.xz/max(.001,length(d.xz));
    float peak=(ridge(bearing)-.036)*(biome>1.5?.59:1.);
    float snow=biome<.5?smoothstep(.07,.135,altitude):0.;
    vec3 mountains=mix(mix(zenith,vec3(.29,.34,.5),.48),vec3(.98,.97,.91),snow);
    c=mix(c,mountains,.49*(1.-smoothstep(peak-.002,peak,altitude)));
    c=mix(c,mist,.75*(1.-smoothstep(-.07,.03,altitude)));
    float nearPeak=.61*ridge(bearing+65.)-.057;
    c=mix(c,mix(zenith,mist,.33),.51*(1.-smoothstep(nearPeak-.003,nearPeak,altitude)));
    vec3 hills=biome<.5?vec3(.27,.54,.59):biome<1.5?vec3(.7,.32,.25):vec3(.16,.61,.72);
    float middle=.45*ridge(bearing*1.53+7.)-.073-shelf*.16;
    c=mix(c,mix(hills,mist,.51),.83*(1.-smoothstep(middle-.004,middle,altitude)));
    return mix(c,mix(hills,mist,.64),.84*(1.-smoothstep(-shelf-.065,-shelf*.35,altitude)));
  }
  vec3 fogged(vec3 color,float haze,vec3 p){
    vec3 tint=mix(vec3(.47,.66,.78),mist,.74);
    vec3 result=mix(color,tint,haze*.63);
    if(haze<.43)return result;
    vec3 d=normalize(p-cameraPosition);
    return mix(result,panorama(d,mist),smoothstep(.43,1.,haze));
  }
`
const skyFragment=common+`
  varying vec3 direction;
  void main(){
    vec3 d=normalize(direction);
    float h=max(0.,d.y);
    float phase=dot(d,normalize(vec3(sun.x,.315,sun.z)));
    vec3 c=mix(mist,zenith,pow(sat(h*1.4),.67));
    vec3 sunshine=mix(vec3(1.,.89,.69),vec3(1.,.68,.31),step(.5,biome)*(1.-step(1.5,biome)));
    c=mix(c,sunshine,.53*pow(max(0.,phase),11.));
    if(d.y>.018){
      vec2 uv=d.xz/(h+.047)+clockTime*vec2(.009,.002);
      float cloud=.59*patchNoise(uv*1.24)+.31*patchNoise(uv*2.8)+.14*patchNoise(uv*7.);
      float density=smoothstep(.535,.67,cloud)*smoothstep(.03,.23,h);
      c=mix(c,mix(mist,vec3(1.,.99,.97),.65),density*.83);
    }
    c+=sunshine*(.23*pow(max(phase,0.),52.)+.6*smoothstep(.9962,.9969,phase));
    gl_FragColor=vec4(panorama(d,c),1.);
        ${paletteOutput}
  }`
const groundVertex=`
  attribute float occlusion;
  varying vec3 wp,N;
  varying float shade;
  void main(){
    wp=position;
    N=normal;
    shade=occlusion;
    gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
  }`
const groundFragment=common+`
  uniform sampler2D shadowField;
  varying vec3 wp,N;
  varying float shade;
  void main(){
    // Blend faceted crests with continuous vertex normals across shared edges.
    vec3 face=normalize(cross(dFdx(wp),dFdy(wp)));
    vec3 normal=normalize(mix(N,face,.28));
    float haze=fadeAt(wp);
    float alt=wp.y/max(amplitude,.2);
    float rock=1.-smoothstep(.64,.89,normal.y);
    float blot=patchNoise(wp.xz*.081);
    float variation=patchNoise(wp.xz*.38);
    float grain=patchNoise(wp.xz*4.);
    float grainVisibility=1.-smoothstep(.15,1.,length(fwidth(wp.xz))*4.);
    float coast=wp.y+(variation-.45)*.52;
    vec3 base;
    if(biome<.5){
      vec3 meadow=mix(vec3(.295,.554,.298),vec3(.66,.776,.322),blot);
      vec3 crag=mix(vec3(.35,.36,.4),vec3(.61,.618,.61),variation);
      base=mix(meadow,crag,max(rock,smoothstep(.57,.78,alt+blot*.08)));
      float snow=smoothstep(.69,.76,alt+.13*variation-.23*rock);
      base=mix(base,vec3(.907,.959,1.),snow);
    }else if(biome<1.5){
      float strata=sin(wp.y*3.7+.75*blot+wp.x*.034+wp.z*.016);
      float wind=sin(wp.x*.95+wp.z*3.43+blot*5.);
      vec3 sandstone=mix(vec3(.74,.32,.19),vec3(.92,.54,.29),smoothstep(-.8,.4,strata));
      float dunes=smoothstep(.23,.73,alt+.18*blot);
      base=mix(vec3(1.,.837,.55),vec3(.925,.547,.26),dunes);
      base=mix(base,sandstone,max(rock,.48*smoothstep(.63,.81,alt)));
      base+=.018*wind*(1.-haze);
    }else{
      vec3 jungle=mix(vec3(.1,.49,.35),vec3(.59,.815,.225),blot);
      float beach=smoothstep(.56,1.56,coast+.48*rock);
      base=mix(vec3(1.,.902,.636),jungle,beach);
      base=mix(base,vec3(.34,.4,.42),rock*.81);
      base=mix(base,vec3(.41,.74,.716),1.-smoothstep(-.19,.08,coast));
    }
    float sunAmount=sat(dot(normal,sun));
    vec3 light=mix(vec3(.56,.665,.833),vec3(1.17,1.109,.98),sat(sunAmount*1.1+.1));
    float cloud=patchNoise(wp.xz*.026+clockTime*vec2(.023,.009));
    float shadow=1.-.128*smoothstep(.41,.71,cloud);
    vec3 color=base*light*shadow*shade;
    color+=.033*(variation-.38)+.05*(grain-.5)*grainVisibility;
    float penumbra=texture2D(shadowField,fract(wp.xz/64.)).r;
    color*=1.-penumbra*vec3(.89,.77,.54);
    gl_FragColor=vec4(fogged(color,haze,wp),1.);
        ${paletteOutput}
  }`
const waterFragment=common+`
  varying vec3 wp;
  void main(){
    float depth=-wp.y;
    if(depth<0.)discard;
    float haze=fadeAt(wp);
    vec3 d=normalize(cameraPosition-vec3(wp.x,0.,wp.z));
    float angle=1.-abs(d.y);
    vec2 uv=wp.xz;
    float wave=patchNoise(uv*.47+vec2(clockTime*.27,.09));
    float crest=patchNoise(uv*vec2(.78,1.8)+vec2(.17,-.19)*clockTime);
    float swell=wave*.41+.59*crest;
    vec3 sea=mix(vec3(.115,.842,.771),vec3(.014,.282,.545),smoothstep(.17,7.,depth+.76*wave));
    vec3 c=mix(sea,mist,.45*pow(angle,3.));
    float white=1.-smoothstep(.08,.31,depth+.31*wave+.12*sin(clockTime*2.4+uv.x*.52)-.12);
    c=mix(c,vec3(.93,1.,.94),white);
    float shimmer=pow(sat(dot(normalize(vec3(-d.x,.52,-d.z)),sun)),8.);
    c+=.08*swell+(.23+.65*shimmer)*smoothstep(.76,.84,swell);
    gl_FragColor=vec4(fogged(c,haze,vec3(wp.x,0.,wp.z)),1.);
        ${paletteOutput}
  }`

export function terrainSurfaces(reach:number){
  const uniforms={
    clockTime:{value:0},biome:{value:0},amplitude:{value:0},reach:{value:reach},
    mist:{value:new Color()},zenith:{value:new Color()},shelf:{value:.16},
  }
  const sky=new Mesh(new SphereGeometry(42,24,12),new ShaderMaterial({
    uniforms,side:BackSide,depthWrite:false,depthTest:false,
    vertexShader:`varying vec3 direction;
      void main(){
        direction=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:skyFragment,
  }))
  sky.frustumCulled=false
  sky.renderOrder=-2
  const ground=new ShaderMaterial({uniforms,vertexShader:groundVertex,fragmentShader:groundFragment})
  const water=new ShaderMaterial({uniforms,side:DoubleSide,fragmentShader:waterFragment,vertexShader:`
    varying vec3 wp;
    void main(){
      wp=position;
      gl_Position=projectionMatrix*viewMatrix*vec4(wp.x,0.,wp.z,1.);
    }`})
  const foliage=new ShaderMaterial({uniforms,side:DoubleSide,vertexShader:common+`
    attribute vec4 paint;
    varying vec3 rgb;
    void main(){
      vec3 p=(instanceMatrix*vec4(position,1.)).xyz;
      vec3 normal=normalize(mat3(instanceMatrix)*normal);
      float shade=.7+.48*max(0.,dot(normal,sun))+.09*normal.y;
      vec2 centre=instanceMatrix[3].xz;
      float t=hash(centre);
      float sway=sin(t*29.+clockTime*1.67+position.y*.72);
      p.x+=smoothstep(.16,2.6,position.y)*(.038+.018*t)*sway;
      vec3 base=paint.rgb;
      if(paint.a<0.&&biome>.5&&biome<1.5)base*=vec3(1.36,.89,.55);
      if(biome<.5&&paint.a>.49){
        float snow=smoothstep(.73,.87,p.y/max(amplitude,8.));
        base=mix(base,vec3(.85,.92,.99),snow*(.45+.5*paint.a));
      }
      vec3 color=base*shade*vec3(1.+.15*t,1.08-.08*t,1.08-.11*t);
      rgb=fogged(color,fadeAt(p),p);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    fragmentShader:`varying vec3 rgb; void main(){gl_FragColor=vec4(rgb,1.);
        ${paletteOutput}
      }`})
  function set(spec:WorldSpec,top:Color,bottom:Color,t:number,eyeHeight:number){
    const base=spec.biome==='islands'?.14:.52
    uniforms.shelf.value=Math.min(.38,Math.max(.096,(eyeHeight-base*spec.amplitude)/reach))
    uniforms.clockTime.value=t
    uniforms.amplitude.value=spec.amplitude
    uniforms.biome.value=spec.biome==='alpine'?0:spec.biome==='desert'?1:2
    uniforms.zenith.value.copy(top).convertLinearToSRGB()
    uniforms.mist.value.copy(bottom).convertLinearToSRGB()
  }
  function dispose(){
    ground.dispose();water.dispose();foliage.dispose()
    sky.material.dispose();sky.geometry.dispose()
  }
  return {set,ground,water,foliage,sky,dispose}
}
