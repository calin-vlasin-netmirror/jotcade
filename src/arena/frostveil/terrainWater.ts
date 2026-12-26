import * as T from 'three'
import type {ArenaState} from '../types'
import {bridgeTicks,crossings} from '../bridges'
import {biomes} from './biomes'
import {climate,type Quality} from './climate'
import {terrainRandom} from './terrainGround'

// The alpha channel stores the distance to a fracture. Keep this on the CPU
// so the fragment shader needs one ordinary mipmapped fetch instead of a
// nearest-pair search per pixel. Wrap the site lookup, not its position.
function fractures(size:number){
  const n=11,rand=terrainRandom(7215)
  const offsets=Float32Array.from({length:n*n*2},()=>.15+rand()*.7)
  return (x:number,y:number)=>{
    const s=x*n/size,t=y*n/size,u=Math.floor(s),v=Math.floor(t)
    let first=10,second=10
    for(let j=v-1;j<=v+1;j++)for(let i=u-1;i<=u+1;i++){
      const index=((j+n)%n*n+(i+n)%n)*2
      const dx=i+offsets[index]-s,dz=j+offsets[index+1]-t
      const d=dx*dx+dz*dz
      if(d<first){second=first;first=d}
      else if(d<second)second=d
    }
    return Math.min(1,(Math.sqrt(second)-Math.sqrt(first))*1.65)
  }
}

// Single repeating swatch. Independent octaves drive frost grain, pitted
// cobbles, eddies and broken crusts. Low and Medium retain the small swatch.
function grainMap(detail:boolean){
  const size=detail?256:128,rand=terrainRandom(24718)
  const edge=detail?fractures(size):undefined
  const data=new Uint8Array(size*size*4)
  // Tileable value noise gives wet patches irregular borders without seams
  // or repeated diagonal bands over large flat surfaces.
  function octave(n:number){
    const samples=Float32Array.from({length:n*n},()=>rand())
    const at=(x:number,y:number)=>samples[x%n+(y%n)*n]
    return (x:number,y:number)=>{
      const s=x*n/size,t=y*n/size,u=Math.floor(s),v=Math.floor(t)
      const f=T.MathUtils.smoothstep(s-u,0,1),g=T.MathUtils.smoothstep(t-v,0,1)
      return T.MathUtils.lerp(T.MathUtils.lerp(at(u,v),at(u+1,v),f),
        T.MathUtils.lerp(at(u,v+1),at(u+1,v+1),f),g)
    }
  }
  const large=octave(5),small=octave(13),fine=octave(31)
  for(let k=0;k<size*size;k++){
    const x=k%size,y=Math.floor(k/size)
    data[4*k]=rand()*255
    data[4*k+1]=rand()*255
    data[4*k+2]=(.51*large(x,y)+.27*small(x,y)+.16*fine(x,y)+rand()*.06)*255
    data[4*k+3]=edge?edge(x,y)*255:255
  }
  const texture=new T.DataTexture(data,size,size,T.RGBAFormat)
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.generateMipmaps=true
  texture.minFilter=T.LinearMipMapLinearFilter
  texture.magFilter=T.LinearFilter
  texture.needsUpdate=true
  return texture
}

// Keep this part view-independent. Blender bakes it into the diffuse map and
// the game adds light-dependent reflections and surface normals afterwards.
function channelDetail(theme:ArenaState['spec']['theme']){
  const ice=theme==='ice',lava=theme==='volcanic',neon=theme==='neon'
  const material=ice?`
        // Stationary pressure cracks on the ice, slow caustics underneath.
        float rimIce=1.-smoothstep(.02,.2,flow.a);
        float vein=rimIce*(.31+.69*smoothstep(.34,.6,eddy.b));
        float plate=flow.a*.11+flow.b*.12;
        float caustic=1.-smoothstep(.014,.12,abs(eddy.b-.5));
        sheet=mix(sheet*.61,vec3(.011,.074,.155),.35);
        sheet+=sprayColor*(plate+.084*caustic+.55*vein+foam*.52);
        sheet+=skyLight*(.1*rimIce+.28*crest+.067*glare);
        gloss=.17+.21*flow.a+.17*foam;
        relief=mix(relief,plate-.23*vein+.18*foam+.32*flow.b,channel);
        refraction=sprayColor*(.07*caustic+.15*vein+.13*foam);
      `:lava?`
        // Cracked dark plates travel downstream over the emissive lava.
        float molten=1.-smoothstep(.01,.25,flow.a+eddy.b*.78-.43);
        float heat=smoothstep(.15,.79,flow.b);
        vec3 magma=mix(vec3(.37,.018,.001),vec3(1.,.65,.06),heat);
        sheet=mix(sheet*.14,magma,.12+.88*molten);
        gloss=.75-.35*molten;
        relief=mix(relief,.45*flow.b-molten*.18,channel);
        refraction=magma*molten*(.42+heat)+sprayColor*foam*.22;
      `:neon?`
        float arc=1.-smoothstep(.016,.16,flow.a);
        float pulse=smoothstep(.6,1.,sin(l*.17-t*3.+flow.b*3.));
        sheet=sheet*.6+sprayColor*(arc*.4+.6*foam);
        gloss=.29;
        relief=mix(relief,flow.b*.42,channel);
        refraction=(sprayColor*arc+vec3(.6,.08,1.)*crest)*(.4+pulse*.76);
      `:`
        float caustic=1.-smoothstep(.022,.13,abs(flow.b+eddy.b-.94));
        float shoal=smoothstep(14.,34.,d+grain.z*5.);
        sheet*=.39+.29*shoal+.21*flow.b;
        sheet+=sprayColor*(.13*shoal+.12*caustic+.52*foam);
        sheet+=skyLight*(glare*.15+.26*crest+.2*foam);
        gloss=.19+.17*foam;
        relief=mix(relief,(flow.b+eddy.b*.53)*.73+.16*foam,channel);
        refraction=sprayColor*(.08*caustic+.13*foam)+skyLight*.15*crest;
      `
  return `
      vec4 fine=texture2D(grainMap,mat2(.0134,.0098,-.0098,.0134)*area);
      float relief=(grain.z*.64+(fine.b-.5)*.4+fine.a*.052)*(1.-wetness*.44);
      // Small bevel over the painted paving and masonry. Limit the influence
      // of emissive markings, so the crests and team sigils stay legible.
      relief+=.34*sqrt(min(luma,.32))+.032*grain.x;
      diffuseColor.rgb*=.96+.17*grain.z+.18*(fine.b-.5)+.08*fine.a;
      float gloss=.35;
      vec3 refraction=vec3(0.);
      // Supply explicit derivatives inside the water branch so the last
      // fragment quad at the waterline uses the same mip as its neighbour.
      vec2 riverUV=vec2(l,(area.x-area.y)*.71);
      vec2 dx=dFdx(riverUV),dy=dFdy(riverUV);
      if(channel>.001){
        vec2 flowScale=vec2(.0068,.0099);
        vec2 swim=riverUV+${ice?'vec2(0.)':lava?'vec2(-1.65*t,t*.17)':'vec2(-5.4*t,0.)'};
        vec4 flow=textureGrad(grainMap,(swim+vec2(grain.z,fine.b)*${ice?'5.':lava?'9.':'4.'})*flowScale,dx*flowScale,dy*flowScale);
        vec2 chopScale=vec2(.012,.021);
        vec4 eddy=textureGrad(grainMap,(riverUV+vec2(-3.1,1.06)*t+flow.b*4.)*chopScale,dx*chopScale,dy*chopScale);
        float glare=smoothstep(.36,.69,flow.b+eddy.b*.31-.18);
        float crest=smoothstep(1.26,1.48,eddy.b+flow.b);
        float foam=smoothstep(26.,38.,d+(eddy.b+grain.z-.41)*10.);
        vec3 sheet=mix(diffuseColor.rgb,sprayColor*.27,hole);
        ${material}
        diffuseColor.rgb=mix(diffuseColor.rgb,sheet,channel);
      }
    `
}

export function channelMaterial(state:ArenaState,map:T.Texture,quality:Quality,seed:number){
  const {spec}=state,b=biomes[spec.theme]
  const high=quality==='High'||quality==='Ultra'
  const ice=spec.theme==='ice'
  const paint=spec.art?.palette??b.spray
  const style=spec.art?.style
  const accent=new T.Color(paint)
  const tone=style==='dark'?.82:style==='painted'||style==='anime'?1.24:1
  const intensity=(spec.art?.intensity??65)/100
  const spray=ice?new T.Color(.09,.43,.53):new T.Color(b.spray)
  const grain=grainMap(high)
  const uniforms={
    channelFlow:{value:0},bridgePos:{value:new T.Vector3(...crossings(state.paths))},
    fractures:{value:new T.Vector3()},sprayColor:{value:spray.lerp(accent,.24*intensity)},
    skyLight:{value:new T.Color()},wetSeason:{value:0},dustSeason:{value:0},
    grainMap:{value:grain},contrastBias:{value:tone},accentSky:{value:accent.multiplyScalar(.18*intensity)},
    grainAmount:{value:style==='painted'?.22:style==='anime'?.055:.14}
  }
  const night=new T.Color(b.sky[0]).multiplyScalar(.24),sun=new T.Color(b.sky[1])
  const mat=new T.MeshStandardMaterial({map,roughness:.89})
  mat.name='wetWater'
  const reflect=quality==='Ultra'&&spec.theme!=='volcanic'
  mat.customProgramCacheKey=()=>high?'arena-relief-'+spec.theme+(reflect?'-reflect':''):'arena-lite'
  const declarations=`
      uniform float channelFlow,wetSeason,dustSeason,contrastBias,grainAmount;
      uniform vec3 bridgePos,fractures,sprayColor,skyLight,accentSky;
      uniform sampler2D grainMap;
      `
  const surface=`
      vec2 area=vec2(vMapUv.x,1.-vMapUv.y)*1024.-12.;
      float d=abs(area.x-area.y);
      float l=(area.x+area.y)*.5;
      vec3 spans=abs(vec3(l)-bridgePos);
      float rim=min(spans.x,min(spans.y,spans.z));
      float water=1.-smoothstep(34.,40.,d);
      float river=water*smoothstep(26.,37.,rim);
      vec3 damage=(vec3(1.)-smoothstep(vec3(8.),vec3(11.),spans))*fractures;
      float hole=water*max(damage.x,max(damage.y,damage.z));
      float channel=max(river,hole);
      float t=channelFlow;
      vec4 sampleGrain=texture2D(grainMap,area*.012);
      vec3 grain=sampleGrain.rgb-.5;
      vec3 oldColor=diffuseColor.rgb;
      float luma=dot(oldColor,vec3(.21,.72,.07));
      diffuseColor.rgb=max(vec3(0.),mix(vec3(luma),oldColor,contrastBias))*contrastBias;
      diffuseColor.rgb*=1.+grain.x*grainAmount;
      diffuseColor.rgb+=accentSky*luma;
      float sheen=smoothstep(.1,.68,grain.z+.29);
      float wetness=wetSeason*(.32+.54*sheen);
      diffuseColor.rgb*=1.-wetness*.24;
      diffuseColor.rgb+=skyLight*wetness*.075;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.68,.8,.93),dustSeason*(.022+sheen*.093));
      ${high?channelDetail(spec.theme):`if(channel>.001){
        float chop=sin(l*.43-t*2.4+sin(d*.72+t)*.7)+sin(l*.19-t*1.65+d*.37);
        float horizon=sin(l*.163+.42*chop)+sin(l*.08+d*.077+grain.z*.45);
        float reflection=.15+.79*smoothstep(-1.1,1.24,horizon+chop*.12-d*.025);
        float ripple=smoothstep(1.36,2.,chop+grain.y*.4);
        float foam=smoothstep(24.,39.,d+grain.r*4.+chop);
        diffuseColor.rgb=mix(diffuseColor.rgb,sprayColor*.3,hole);
        diffuseColor.rgb+=channel*(skyLight*(reflection*.17+ripple*.24)+sprayColor*(.082+foam*.52+ripple*.42));
      }`}
      `
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms)
    shader.fragmentShader=declarations+shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n'+surface)
      .replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor-.54*wetness,${high?'gloss':'.22'},channel);
      `)
    // Opaque HDR has a spare alpha channel. Values above 1 mark only
    // reflective water, leaving bridge decks and silhouettes unmarked.
    if(reflect)shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
      '#include <opaque_fragment>\n gl_FragColor.a=1.+channel*(1.-gloss);')
    if(high)shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      // Differentiate the height in world units. Its displaced basis tracks
      // the actual surface at all camera pitches without a tangent vertex stream.
      vec3 terrainX=dFdx(-vViewPosition)+normal*dFdx(relief);
      vec3 terrainY=dFdy(-vViewPosition)+normal*dFdy(relief);
      vec3 facet=cross(terrainX,terrainY);
      facet*=inversesqrt(max(1e-10,dot(facet,facet)));
      normal=normalize(mix(normal,facet,.81));
      float grazing=1.-clamp(normal.z,0.,1.);
      float fresnel=grazing*grazing*grazing;
      totalEmissiveRadiance+=channel*(refraction+skyLight*(.023+.37*fresnel));
      totalEmissiveRadiance+=skyLight*wetness*fresnel*.19;
    `)
  }
  const animate=(time:number,view?:ArenaState)=>{
    uniforms.channelFlow.value=time
    const weather=climate(state.tick,seed,spec)
    uniforms.wetSeason.value=weather.weather==='rain'?weather.storm:0
    uniforms.dustSeason.value=weather.weather==='snow'?weather.storm:0
    uniforms.skyLight.value.copy(night).lerp(sun,weather.day)
    for(let i=0;i<3;i++){
      const remaining=(view?.advanced?.spans?.[i]??state.advanced?.spans?.[i]??0)-state.tick
      const fade=Math.max(0,Math.min(1,remaining*.14,(bridgeTicks-remaining+1)*.32))
      uniforms.fractures.value.setComponent(i,fade)
    }
    return weather
  }
  return {mat,animate,surface,declarations,uniforms,dispose:()=>{grain.dispose();mat.dispose()}}
}
