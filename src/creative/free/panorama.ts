import {CanvasTexture,Color,Euler,LinearFilter,Mesh,PlaneGeometry,RepeatWrapping,ShaderMaterial,SRGBColorSpace,Vector2} from 'three'
import type {ArtDirection} from '../../graphicsDirector'
import {backdropKinds,height,type DrawCommand} from './api'
import {paintPanorama} from './panoramaArt'
import type {makeScene} from './scene'

type Kind=(typeof backdropKinds)[number]
type View=Pick<ReturnType<typeof makeScene>,'camera'|'lights'>

// These colors light the actual meshes and tint depth fog. Keep some white in
// the key light so that an object's team or pickup color stays recognizable.
export const panoramaLight={
  aurora: {mist:0x547db9,ambient:0xc7e3ff,ground:0x968feb,key:0xfff2e8,rim:0x55ffec},
  grove:  {mist:0x6da986,ambient:0xe3f9e6,ground:0x8bc7c0,key:0xffe3ae,rim:0xffdf6d},
  reef:   {mist:0x167e9c,ambient:0xb0faff,ground:0x7ba6fa,key:0xe4fffb,rim:0x50eafc},
  dunes:  {mist:0xf39777,ambient:0xffe2c0,ground:0xd792ac,key:0xffe5ae,rim:0xff8c3d},
  orbit:  {mist:0x614d98,ambient:0xddd4ff,ground:0xb482e0,key:0xffe6dc,rim:0x65d5ff},
  meadow: {mist:0xb9dfe6,ambient:0xf4fbff,ground:0xa9d08a,key:0xfff4d2,rim:0xbfe9ff},
  tundra: {mist:0xd3e6f5,ambient:0xf1f8ff,ground:0xa9c6e8,key:0xfff1df,rim:0xa8dcff},
  castle: {mist:0x4b3448,ambient:0xe6d8f2,ground:0x8a6a86,key:0xffd9a8,rim:0x8ea9ec},
  stadium:{mist:0x5d8fb0,ambient:0xeaf4ff,ground:0x7fbf8c,key:0xfffbe9,rim:0xbcdcff},
  skyline:{mist:0xa661a4,ambient:0xfad9ff,ground:0xa58ce3,key:0xffecd0,rim:0xf884cb},
} satisfies Record<Kind,unknown>

export function panoramaCommand(commands:DrawCommand[]){
  for(let i=commands.length-1;i>=0;i--){
    const {op,args}=commands[i]
    if(op==='sky'||op==='clear'||op==='gradient')break
    if(op==='backdrop')return backdropKinds.find(kind=>kind===args[0])
  }
}

// Two illustrated 360° layers packed in one atlas. Move them at different
// depths with the camera, with no world geometry, physics or shadow casters.
export function panorama({camera,lights:{ambient,key,rim}}:View,small:boolean){
  const atlas=new Map<Kind,CanvasTexture>()
  const angle=new Euler(0,0,0,'YXZ')
  const reduceMotion=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):undefined
  const uniforms={
    art:{value:null as CanvasTexture|null},
    origin:{value:new Vector2()},
    span:{value:new Vector2()},
    parallax:{value:new Vector2()},
    labels:{value:new Vector2()},
    intensity:{value:new Vector2()},
    phase:{value:0},
    tintSky:{value:0},
    fillColor:{value:new Color()},
    sunColor:{value:new Color()},
  }
  const plane=new Mesh(new PlaneGeometry(2,2),new ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec2 vUv;
      void main(){
        vUv=uv;
        gl_Position=vec4(position.xy,0.999,1.0);
      }`,
    fragmentShader:`
      uniform sampler2D art;
      uniform vec2 origin, span, parallax, labels, intensity;
      uniform float phase;
      uniform float tintSky;
      uniform vec3 fillColor, sunColor;
      varying vec2 vUv;
      void main(){
        vec2 pos=origin+(vUv-.5)*span;
        vec4 farLayer=texture2D(art,vec2(pos.x,.5+.5*pos.y));
        // Periodic in azimuth, even where the camera crosses the seam.
        // Modulate only light, never the silhouette or the HUD.
        float wave=sin(6.283185*7.*pos.x+pos.y*9.+phase*17.);
        float sheen=sin(6.283185*13.*pos.x-pos.y*16.+phase*29.);
        farLayer.rgb*=1.+wave*sheen*intensity.x;
        pos+=parallax;
        vec4 nearLayer=texture2D(art,vec2(pos.x,.5*pos.y));
        float glow=smoothstep(.13,.68,max(nearLayer.r,nearLayer.g));
        nearLayer.rgb*=1.+glow*intensity.y*sin(6.283185*33.*pos.x+phase*31.+pos.y*24.);
        vec2 edges=2.*vUv-1.;
        float shade=1.-.23*smoothstep(.35,1.9,dot(edges,edges));
        float label=min(1.-vUv.y-labels.x,vUv.y-labels.y);
        shade*=.29+.71*smoothstep(0.,.14,label);
        vec3 artColor=mix(farLayer.rgb,nearLayer.rgb,nearLayer.a);
        if(tintSky>0.){
          float luminance=dot(artColor,vec3(.213,.715,.072));
          vec3 light=mix(fillColor,sunColor,clamp(luminance*1.5,0.,1.));
          artColor=mix(artColor,light*(.08+luminance),.42);
        }
        gl_FragColor=vec4(artColor*shade,1.);
        #include <colorspace_fragment>
      }`,
  }))
  plane.renderOrder=-2
  plane.visible=false
  plane.frustumCulled=false
  camera.add(plane)
  const main=ambient.color.clone(),ground=ambient.groundColor.clone()
  const sun=key.color.clone(),edge=rim.color.clone()
  let intensity=rim.intensity
  function hide(){
    if(!plane.visible)return
    plane.visible=false
    ambient.color.copy(main)
    ambient.groundColor.copy(ground)
    key.color.copy(sun)
    rim.color.copy(edge)
    rim.intensity=intensity
  }
  function show(kind:Kind,overlay:DrawCommand[],tint=true,tick=0,look?:ArtDirection){
    uniforms.tintSky.value=look?1:0
    if(look){
      uniforms.fillColor.value.set(look.shadow)
      uniforms.sunColor.value.set(look.light)
    }
    if(!plane.visible){
      main.copy(ambient.color)
      ground.copy(ambient.groundColor)
      sun.copy(key.color)
      edge.copy(rim.color)
      intensity=rim.intensity
    }
    let texture=atlas.get(kind)
    if(!texture){
      texture=new CanvasTexture(paintPanorama(kind,small))
      texture.wrapS=RepeatWrapping
      texture.colorSpace=SRGBColorSpace
      texture.minFilter=LinearFilter
      texture.generateMipmaps=false
      atlas.set(kind,texture)
    }
    plane.visible=true
    uniforms.art.value=texture
    uniforms.intensity.value.set(kind==='aurora'||kind==='reef' ? .21 : .065,kind==='grove'||kind==='skyline' ? .36 : .14)
    uniforms.phase.value=small||reduceMotion?.matches ? 0 : (tick%3600)*Math.PI/1800
    if(tint){
      const mood=panoramaLight[kind]
      ambient.color.setHex(mood.ambient)
      ambient.groundColor.setHex(mood.ground)
      key.color.setHex(mood.key)
      rim.color.setHex(mood.rim)
      rim.intensity=1.35
    }
    angle.setFromQuaternion(camera.quaternion)
    const {x,y,z}=camera.position
    const lateral=54*Math.tanh((x*Math.cos(angle.y)-z*Math.sin(angle.y))/54)
    // Frame elevated third-person cameras too. Pitch and vertical travel
    // are bounded to keep both layers inside their halves of the atlas.
    const scale=Math.min(.87,.76+camera.fov*.00135)
    const vertical=Math.tanh(y*.025)
    uniforms.span.value.set(scale*camera.aspect/3,scale)
    uniforms.origin.value.set(.5-angle.y/(2*Math.PI)+lateral*.0006,.5+Math.sin(angle.x)*.04+vertical*.009)
    uniforms.parallax.value.set(lateral*.0025,vertical*.012)
    const labels=uniforms.labels.value.set(-1,-1)
    for(const {op,args} of overlay){
      if(op!=='text')continue
      const y=Number(args[2])/height
      if(y>=0&&y<.32)labels.x=Math.max(labels.x,y+.022)
      if(y<=1&&y>.68)labels.y=Math.max(labels.y,1-y+.022)
    }
  }
  return {hide,show,dispose(){
    hide()
    camera.remove(plane)
    plane.geometry.dispose()
    plane.material.dispose()
    uniforms.art.value=null
    for(const texture of atlas.values())texture.dispose()
    atlas.clear()
  }}
}
