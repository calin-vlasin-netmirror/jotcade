import * as T from 'three'
import type {ArenaState} from '../types'
import {bridgeTicks,crossings} from '../bridges'
import {biomes} from './biomes'
import {climate,type Quality} from './climate'
import {paving,paveRange,terrainRandom} from './terrainGround'
import {useSurfaces} from '../../graphics/surfaceLibrary'
import {surfaceFunctions} from '../../graphics/surfaceShader'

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

// A tile of overlapping grass blades. Red is light, green the blade's hue and
// blue its height. Later blades lie on top, so the roots stay in shade.
function turfMap(){
  const size=512,mask=size-1,data=new Uint8Array(size*size*4),rand=terrainRandom(90533)
  for(let i=0;i<data.length;i+=4){data[i]=46;data[i+1]=110;data[i+2]=0;data[i+3]=255}
  const count=8600
  for(let k=0;k<count;k++){
    const rank=k/count,long=13+rand()*21,wide=1+rand()*1.35
    let x=rand()*size,y=rand()*size,a=rand()*Math.PI*2
    const curl=(rand()-.5)*.075,hue=60+rand()*150,tone=(.3+.56*rank)*(.78+rand()*.44)
    for(let j=0;j<long;j++){
      const t=j/long,w=wide*(1-t*t)+.35
      for(let q=-Math.ceil(w);q<=w;q++){
        const px=Math.round(x-Math.sin(a)*q)&mask,py=Math.round(y+Math.cos(a)*q)&mask,i=(px+py*size)*4
        data[i]=Math.min(255,255*tone*(.52+.62*t)*(q<0?.86:1.06))
        data[i+1]=hue
        data[i+2]=255*(.25+.55*rank)*(.45+.55*t)
      }
      x+=Math.cos(a);y+=Math.sin(a);a+=curl
    }
  }
  const map=new T.DataTexture(data,size,size,T.RGBAFormat)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipMapLinearFilter
  map.magFilter=T.LinearFilter
  map.anisotropy=4
  map.needsUpdate=true
  return map
}
function coverTexture(state:ArenaState){
  const size=256,map=new T.DataTexture(paving(state,size),size,size,T.RGBAFormat)
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

// Living ground around the paving. Rotated samples at two scales hide the
// repeat; moss and blades creep over the outer row of stones.
function groundDetail(theme:ArenaState['spec']['theme']){
  return `
      vec4 cover=texture2D(coverMap,(area+12.)/1024.);
      float away=(cover.r-.5)*${paveRange.toFixed(1)};
      float open=smoothstep(-2.6,2.2,away+grain.z*9.+grain.x*1.4)*(1.-water);
      float earth=smoothstep(.12,.62,cover.g+grain.z*.35)*open;
      ${theme==='forest'?`
      vec4 bladeA=texture2D(turfMap,area*.0171);
      vec4 bladeB=texture2D(turfMap,mat2(.0151,.0106,-.0106,.0151)*area+.37);
      vec4 blade=mix(bladeA,bladeB,smoothstep(-.09,.09,grain.z+grain.y*.12));
      float turf=open*(1.-.82*earth);
      vec3 grassTone=mix(vec3(.76,.98,.96),vec3(1.26,1.07,.62),smoothstep(.2,.86,blade.g+grain.z*.7));
      diffuseColor.rgb*=mix(vec3(1.),(.36+1.42*blade.r)*grassTone,turf);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.105,.074,.044)*(.7+1.3*sampleGrain.b),earth*.62);
      diffuseColor.rgb*=1.-.42*smoothstep(.15,.95,cover.b)*open;
      float sward=turf*blade.b;
      `:`
      float sward=0.;
      diffuseColor.rgb*=1.-.3*smoothstep(.2,.95,cover.b)*open;
      `}
      // Damp earth collects along the kerb.
      diffuseColor.rgb*=1.-.36*(1.-smoothstep(0.,5.5,abs(away-1.2)))*(1.-water);
  `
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
        // Deep in the middle, clear over the bed near the banks, with a thin
        // broken line of foam instead of a bright stripe.
        float shoal=smoothstep(12.,37.,d+grain.z*6.);
        float lace=smoothstep(.36,.62,eddy.b+flow.a*.3)*smoothstep(27.,39.,d+eddy.b*7.-2.);
        float depth=dot(sheet,vec3(.2126,.7152,.0722));
        sheet*=min(1.,.13/max(.02,depth))*(.62+.5*flow.b);
        sheet=mix(sheet,vec3(.19,.17,.1)*(.7+.9*fine.b)+sheet*.5,shoal*shoal*.72);
        sheet+=sprayColor*(.1*caustic*(1.-.4*shoal)+.05*crest);
        sheet=mix(sheet,mix(sprayColor,vec3(.93,.98,.95),.7)*.72,lace*.7);
        sheet+=skyLight*(glare*.05+.14*crest);
        foam*=lace;
        gloss=.16+.4*lace;
        relief=mix(relief,(flow.b+eddy.b*.53)*.73+.16*foam,channel);
        refraction=sprayColor*(.08*caustic+.13*foam)+skyLight*.15*crest;
      `
  return `
      vec4 fine=texture2D(grainMap,mat2(.0134,.0098,-.0098,.0134)*area);
      float relief=(grain.z*.64+(fine.b-.5)*.4+fine.a*.052)*(1.-wetness*.44);
      // Small bevel over the painted paving and masonry. Limit the influence
      // of emissive markings, so the crests and team sigils stay legible.
      relief+=(.34*sqrt(min(luma,.32))+.032*grain.x)*(1.-.7*open)+sward*.82;
      diffuseColor.rgb*=.96+(.17*grain.z+.18*(fine.b-.5)+.08*fine.a)*(1.-.5*open);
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
  const cover=high?coverTexture(state):undefined,turf=high&&spec.theme==='forest'?turfMap():undefined
  const uniforms={
    channelFlow:{value:0},bridgePos:{value:new T.Vector3(...crossings(state.paths))},
    fractures:{value:new T.Vector3()},sprayColor:{value:spray.lerp(accent,.24*intensity)},
    skyLight:{value:new T.Color()},wetSeason:{value:0},dustSeason:{value:0},
    grainMap:{value:grain},coverMap:{value:cover??null},turfMap:{value:turf??null},contrastBias:{value:tone},accentSky:{value:accent.multiplyScalar(.18*intensity)},
    grainAmount:{value:style==='painted'?.22:style==='anime'?.055:.14}
  }
  const night=new T.Color(b.sky[0]).multiplyScalar(.24),sun=new T.Color(b.sky[1])
  const mat=new T.MeshStandardMaterial({map,roughness:.89})
  mat.name='wetWater'
  const library=high?useSurfaces(mat):undefined
  const reflect=quality==='Ultra'&&spec.theme!=='volcanic'
  mat.customProgramCacheKey=()=>high?'arena-relief-'+spec.theme+(reflect?'-reflect':''):'arena-lite'
  const declarations=`
      uniform float channelFlow,wetSeason,dustSeason,contrastBias,grainAmount;
      uniform vec3 bridgePos,fractures,sprayColor,skyLight,accentSky;
      uniform sampler2D grainMap${high?',coverMap,turfMap':''};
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
      ${high?groundDetail(spec.theme)+channelDetail(spec.theme):`if(channel>.001){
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
    Object.assign(shader.uniforms,uniforms,library?{reliefLayers:library}:{})
    shader.fragmentShader=declarations+(high?surfaceFunctions:'')+shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n'+surface)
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
      // Pitted stone on the slabs and plazas, fixed to the world.
      float dry=1.-channel;
      vec2 grit=surfaceDetail(normal,-vViewPosition,vec3(area.x,0.,area.y)*.037,5.,.72*dry*(1.-.8*sward));
      diffuseColor.rgb*=1.+dry*(1.-.75*open)*(.92*grit.x);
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
  return {mat,animate,surface,declarations,uniforms,dispose:()=>{grain.dispose();cover?.dispose();turf?.dispose();mat.dispose()}}
}
