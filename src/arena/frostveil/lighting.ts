import * as T from 'three'
import {HZ,type ArenaSpec,type ArenaState,type Point} from '../types'
import {climate, elevation, presets, type Quality} from './climate'
import {biomes} from './biomes'
import {unitMapId} from './models'

import {createFilm} from '../../graphics/film'

// Preserve the art direction selected in Studio across the HDR and daylight passes.
const grading={
  medieval: [1.01,1.04,.21,.26],
  dark:     [.87,1.14,.33,.28],
  cinematic:[1.04,1.07,.29,.34],
  stylized: [1.19,1.02,.14,.21],
  cyberpunk:[1.26,1.12,.29,.47],
  scifi:    [1.08,1.05,.23,.37],
  anime:    [1.25,1.04,.1,.28],
  painted:  [.98,.95,.16,.18],
  custom:   [1.08,1.08,.35,.36],
}
function finish(renderer:T.WebGLRenderer,samples:number){
  if(!renderer.extensions.has('EXT_color_buffer_float'))return
  const film=createFilm(renderer,{arena:true,ultra:samples>=10})
  const {uniforms}=film
  const noiseData=new Uint8Array(128*128)
  let n=8763
  for(let i=0;i<noiseData.length;i++){n=(Math.imul(n,1664525)+1013904223)>>>0;noiseData[i]=n>>>24}
  const cloud=new T.DataTexture(noiseData,128,128,T.RedFormat)
  cloud.wrapS=cloud.wrapT=T.RepeatWrapping
  cloud.minFilter=cloud.magFilter=T.LinearFilter;cloud.needsUpdate=true
  uniforms.clouds.value=cloud
  return {
    render(scene:T.Scene,cam:T.OrthographicCamera,spec:ArenaSpec,p:Point,seconds:number,storm:number,phase:number,
      day:number,mist:T.Fog,sun:T.DirectionalLight){
      uniforms.center.value.set(p.x,p.y)
      const cosine=cam.position.y/790
      uniforms.cameraFrame.value.set(cosine,Math.sqrt(Math.max(0,1-cosine*cosine)))
      const style=spec.art?.style??'cinematic'
      uniforms.grade.value.fromArray(grading[style])
      uniforms.accent.value.set(spec.art?.palette??biomes[spec.theme].crystals[1])
      uniforms.haze.value.copy(mist.color)
      uniforms.strength.value=.38+(spec.art?.intensity??64)*.008
      uniforms.light.value.set((sun.position.x-p.x)/sun.position.y,(sun.position.z-p.y)/sun.position.y,1-storm*.7)
      uniforms.sky.value.set(seconds,storm,Math.max(.08,Math.sin(day*2.82)),phase)
      film.render(scene,cam,sun)
    },
    invalidate:film.invalidate,
    dispose(){film.dispose();cloud.dispose()}
  }
}

export function lighting(renderer:T.WebGLRenderer,scene:T.Scene,quality:Quality){
  const {shadow,post}=presets[quality]
  const fx=post?finish(renderer,post):undefined
  const mist=new T.Fog(0x80add7,680,1320)
  const sky=new T.HemisphereLight(0xe1eeff,0x536080,1.8)
  const sun=new T.DirectionalLight(0xfff7ed,2.1)
  const rim=new T.DirectionalLight(0x98bcff,.72)
  // A fixed light count prevents shader recompilation as the view moves.
  // Only the filtered view may illuminate a point in a multiplayer match.
  const sources=Array.from({length:quality==='Ultra'?4:0},()=>new T.PointLight(0xffffff,0,78,1.7))
  for(const source of sources)scene.add(source)
  const candidates:{x:number,z:number,y:number,power:number,ink:number,weight:number}[]=[]
  function illuminate(state:ArenaState,eye:Point,day:number,time:number){
    if(!sources.length)return
    let active=0
    function emit(x:number,z:number,y:number,power:number,ink:number){
      const weight=((x-eye.x)**2+(z-eye.y)**2)/power
      if(weight>520)return
      const entry=candidates[active]??={x,z,y,power,ink,weight}
      entry.x=x;entry.z=z;entry.y=y;entry.power=power;entry.ink=ink;entry.weight=weight
      active++
    }
    for(const u of state.units){
      if(u.hp<=0||u.kind!=='tower'&&u.kind!=='core')continue
      const core=u.kind==='core'
      const id=unitMapId(u,state.spec)!
      const style=state.spec.visualEdits?.[id]
      emit(u.x,u.y,(style?.height??0)*20+(core?38:33)*(style?.s[1]??1),core?440:230,u.team?0xff5a34:0x40f6ff)
    }
    for(const t of state.terrain){
      if(t.kind!=='camp'&&t.kind!=='shop')continue
      const id=t.kind+'-'+t.x+'-'+t.y
      if(state.spec.visualEdits?.[id])continue
      const pulse=1+.074*Math.sin(time*7+t.x)+.045*Math.cos(time*11+t.y)
      if(t.kind==='shop')emit(t.x,t.y-14,19,160*pulse,0xffae53)
      else emit(t.x+(t.x<500?-20:20),t.y-12,12,145*pulse,0xff8830)
    }
    // Smoothly fade the last contributing lamp at the selection boundary.
    for(let i=0;i<=sources.length&&i<active;i++){
      let best=i
      for(let j=i+1;j<active;j++)if(candidates[j].weight<candidates[best].weight)best=j
      const prior=candidates[i];candidates[i]=candidates[best];candidates[best]=prior
    }
    const cutoff=active>sources.length?candidates[sources.length].weight:520
    for(let i=0;i<sources.length;i++){
      const lamp=sources[i]
      if(i>=active){lamp.intensity=0;continue}
      const {x,z,y,power,ink,weight}=candidates[i]
      lamp.color.setHex(ink)
      lamp.position.set(x,elevation(x,z,state.spec)+y,z)
      lamp.intensity=power*(1.-.44*day)*T.MathUtils.smoothstep(cutoff-weight,0,Math.max(.01,cutoff*.45))
    }
  }
  const spark=new T.PointLight(0xffdb79,0,110,1.45)
  scene.fog=mist
  scene.add(sun,sun.target,sky,rim)
  if(post)scene.add(spark)
  renderer.shadowMap.enabled=!!shadow
  renderer.shadowMap.type=T.PCFSoftShadowMap
  sun.castShadow=!!shadow
  sun.shadow.mapSize.set(shadow,shadow)
  sun.shadow.bias=-.00035
  sun.shadow.normalBias=.54
  const shadowCam=sun.shadow.camera
  shadowCam.near=2;shadowCam.far=1900
  const night=new T.Color(),noon=new T.Color(),skyNight=new T.Color(),skyDay=new T.Color()
  const dusk=new T.Color(),haze=new T.Color(),sunset=new T.Color('#ff9759'),sunrise=new T.Color('#ffaf9c')
  let lastTheme:ArenaState['spec']['theme']|undefined
  let pass=0,shadowX=Infinity,shadowZ=Infinity,shadowSpan=0
  return {
    render(s:ArenaState,cam:T.OrthographicCamera,p:Point,fraction:number,seed:number,stride=1,limited=false,veil=1){
      const {day,storm,phase}=climate(s.tick+fraction,seed,s.spec)
      if(lastTheme!==s.spec.theme){
        lastTheme=s.spec.theme
        const b=biomes[lastTheme]
        night.set(b.sun[0]);noon.set(b.sun[1])
        skyNight.set(b.sky[0]);skyDay.set(b.sky[1])
        dusk.set(b.haze[0]);haze.set(b.haze[1])
        scene.background=new T.Color(s.spec.studio && s.spec.studio.sky.toLowerCase()!=='#243451'?s.spec.studio.sky:b.abyss)
      }
      illuminate(s,p,day,(s.tick+fraction)/HZ)
      const warm=Math.pow(4*day*(1-day),5)
      const twilight=Math.sin(phase-.97)>0?sunset:sunrise
      const spread=Math.min(800,Math.max(225,cam.right*1.28,cam.top*1.5))
      const snap=2*spread/(shadow||1024)
      const x=Math.round(p.x/snap)*snap,z=Math.round(p.y/snap)*snap
      // Reuse the shadow map across frames only while its projection is
      // stationary, never while scouting a distant section of the map.
      sun.shadow.autoUpdate=false
      sun.shadow.needsUpdate=pass++%stride===0||Math.abs(shadowX-x)+Math.abs(shadowZ-z)>16||Math.abs(shadowSpan-spread)>16
      if(sun.shadow.needsUpdate){shadowX=x;shadowZ=z;shadowSpan=spread}
      sun.target.position.set(x,0,z)
      // The filmed tiers use a lower sun that stays on the left and less fill.
      // Shadows fall across the ground beside a tree, wall or unit instead of
      // hiding behind it. `propWindow` allows for this slope.
      if(post)sun.position.set(x-315-95*Math.cos(phase),430+day*90,z+70+90*Math.sin(phase))
      else sun.position.set(x-410*Math.cos(phase),535+day*210,z+305+105*Math.sin(phase))
      shadowCam.left=shadowCam.bottom=-spread
      shadowCam.right=shadowCam.top=spread
      shadowCam.updateProjectionMatrix()
      sun.color.copy(night).lerp(noon,day).lerp(twilight,.68*warm)
      rim.position.set(310*Math.cos(phase),235,-590)
      rim.color.set(s.spec.art?.palette??biomes[s.spec.theme].crystals[1]).lerp(skyDay,.35)
      rim.intensity=(.35+.53*(1-day))*(.6+(s.spec.art?.intensity??64)*.007)
      sun.intensity=(1.32+day*1.26-storm*.48)*(post?1.72:1)
      sky.color.copy(skyNight).lerp(skyDay,day)
      sky.intensity=(1.67+.42*day)*(post?.58:1)
      mist.color.copy(dusk).lerp(haze,day).lerp(twilight,.22*warm)
      mist.near=725-storm*90
      mist.far=1460-storm*250
      const studio=s.spec.studio
      if(studio){
        sun.intensity*=studio.sun/1.6
        sky.intensity*=studio.ambient
        mist.near-=studio.fog*160
        mist.far-=studio.fog*475
        if(studio.fog)mist.color.lerp(new T.Color(studio.sky),studio.fog)
      }
      // A picture of the whole map sees much farther than a match does.
      if(veil<1){mist.near=790-(790-mist.near)*veil;mist.far=mist.near+(mist.far-mist.near)/veil}
      if(post){
        const e=s.effects.find(e=>e.kind!=='attack'&&e.kind!=='death'&&Math.abs(e.x-p.x)<spread&&Math.abs(e.y-p.y)<spread)
        spark.intensity=e?Math.max(0,e.ttl-fraction)*105:0
        if(e){
          spark.position.set(e.x,elevation(e.x,e.y,s.spec)+24,e.y)
          spark.color.set(e.kind==='meteor'||e.kind==='nova'?0xff7c35:e.kind==='mend'?0x5bffc4:0x60cbff)
        }
      }
      const label=fx&&!limited?quality:'Direct'
      // A picture drawn in a worker has no element to mark.
      const {dataset}=renderer.domElement
      if(dataset&&dataset.film!==label)dataset.film=label
      if(fx&&!limited)fx.render(scene,cam,s.spec,p,(s.tick+fraction)/HZ,storm,phase,day,mist,sun)
      else {fx?.invalidate();renderer.render(scene,cam)}
    },
    dispose(){sun.shadow.dispose();fx?.dispose();scene.remove(sun,sun.target,sky,spark,rim,...sources)}
  }
}
