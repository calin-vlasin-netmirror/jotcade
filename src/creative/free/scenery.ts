import {
  DataTexture,Euler,LinearFilter,LinearMipmapLinearFilter,RepeatWrapping,Vector3,type PerspectiveCamera,type Scene,
} from 'three'
import {mix,random,Sculpt,surfaceShader,turn,type Point} from '../../game3d/sculpt'
import {spatialPalette,spatialWeather} from '../../game3d/spatialScenery'
import type {SpatialEnvironment} from '../../game3d/spatialEnvironment'
import type {Part} from './models'

type Palette=ReturnType<typeof spatialPalette>

// Scripted surfaces retain their original markings and colour differences.
// Tile each material in world units. One tiny repeatable relief texture is
// shared by every broad box and created just once on a change of environment.
export function relief(material:SpatialEnvironment['material']){
  const size=128,bytes=new Uint8Array(size*size*4)
  const rng=random(3791)
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const row=y>>5
    const u=(x+row%2*32)%64,v=y%32
    const edge=Math.min(u,v,64-u,32-v)
    let tone=.92
    switch(material){
      case 'metal':
        if(!x || !y)tone=.55
        else if(x<3 || y<3)tone=1
        else if((x%64<2 && y%64<24) || Math.hypot(x%64-7,y%64-7)<2)tone=.76
        break
      case 'grid':tone=(x%32<2||y%32<2)?1:.62;break
      case 'brick':tone=edge<2?.43:edge===2?1:.78+((row+x-u)%7)*.025;break
      case 'stone':tone=(u<2||y%64<2)?.55:.8+.08*Math.cos((x+y)*.24);break
      case 'wood':tone=v===0?.43:.82+.08*Math.sin(y*3+2*Math.sin(x*turn/size));break
      case 'ice':tone=.89+.08*Math.cos((x-y)*turn*3/size)+.025*Math.sin(y*turn*9/size)
    }
    const i=(x+y*size)*4
    bytes[i]=bytes[i+1]=bytes[i+2]=Math.min(255,Math.round(tone*247+rng()*14))
    bytes[i+3]=255
  }
  const texture=new DataTexture(bytes,size,size)
  texture.wrapS=texture.wrapT=RepeatWrapping
  texture.generateMipmaps=true
  texture.minFilter=LinearMipmapLinearFilter
  texture.magFilter=LinearFilter
  texture.needsUpdate=true
  return texture
}

// The tree command is an explicit anchor in scripted worlds. Build a new
// silhouette inside the original footprint, without moving any anchors.
export function vegetation(env:SpatialEnvironment,p:Palette):Part[]{
  const parts:Part[]=[]
  function part(shape:Part['shape'],paint:number,x:number,y:number,z:number,w:number,h:number,d:number,roll=0,yaw=0){
    parts.push({shape,paint,x,y,z,w,h,d,roll,yaw,pitch:0})
  }
  if(!env.density || env.vegetation==='none'){
    part('facet',p.wall,0,-.08,0,.48,.84,.48)
    part('cone',p.trim,0,.42,0,.25,.16,.25)
  }else if(env.vegetation==='crystals'){
    for(const j of [-1,0,1]){
      const size=j ? .46 : .78
      const x=j*.18
      part('facet',j?p.plant:p.accent,x,-.5+size/2,0,.29,size,.29,-j*.28)
      part('cone',mix(p.accent,0xffffff,.46),x*1.34,size-.39,0,.148,.23,.148,-j*.28)
    }
  }else if(env.vegetation==='mushrooms'){
    part('facet',0xffdabc,0,-.15,0,.24,.70,.24)
    part('facet',p.accent,0,.29,0,.76,.32,.76)
    part('cylinder',0xffddba,0,.13,0,.71,.043,.71)
    part('cone',mix(p.accent,0xffffff,.45),0,.47,0,.37,.06,.37)
  }else{
    part('cylinder',0x624248,0,-.16,0,.115,.68,.115)
    if(env.vegetation==='pines'){
      for(let i=0;i<3;i++)part('cone',env.theme==='ice'?mix(p.plant,0xedf9ff,.26+i*.31):mix(p.plant,p.dark,.56-i*.24),
        0,-.07+.17*i,0,.68-.13*i,.46,.68-.13*i)
    }else if(env.vegetation==='palms'){
      for(let i=0;i<6;i++){
        const a=i*turn/6
        part('cone',mix(p.plant,p.dark,(i%3)*.2),.19*Math.cos(a),.18+.056*(i%2),-.19*Math.sin(a),.14,.44,.14,-1.87,a)
      }
    }else{
      part('stone',p.plant,0,.17,0,.69,.68,.68)
      for(const j of [-1,1]){
        part('stone',mix(p.plant,p.dark,.27),j*.21,0,0,.41,.39,.39)
        if(env.vegetation==='vines')part('cone',p.plant,j*.26,-.215,.085,.046,.45,.046,Math.PI)
      }
    }
  }
  return parts
}

// A single distant mesh behind the creator's whole scripted world. Because
// scripts choose arbitrary scales and angles, clear this layer's depth before
// drawing their actual objects. No scenery can block an objective or a vehicle.
function skyline(env:SpatialEnvironment,p:Palette,compact:boolean){
  const m=new Sculpt(),rng=random(659)
  const count=compact?44:72
  const snowy=env.theme==='ice',city=['neon','orbital','bunker'].includes(env.theme)
  const hot=env.theme==='volcanic'||env.decor.includes('lava')
  const stone=mix(p.wall,p.dark,.24)
  for(let i=0;i<count;i++){
    const angle=i*turn/count
    const h=6+rng()**2*12+(i%3)*1.45
    const radius=33+rng()*9
    const x=Math.cos(angle)*radius,z=Math.sin(angle)*radius
    const tint=mix(stone,p.mist,rng()*.6)
    if(city){
      const w=2.3+rng()*2.8
      m.box(x,-4+h*.5,z,w,h,w,tint,.29)
      const sign=i%3===1?p.accent:p.trim
      if(i%2===0)m.box(x,h-4,z,w+.1,.2,w+.1,sign,1)
      for(let b=1;b<=Math.min(compact?2:5,h/2);b++)
        m.box(x,h-4-b*.83,z,w+.05,.16,w+.05,b%2?mix(tint,sign,.42):sign,.9)
      if(i%5===0){
        m.cone(x,h-4,z,.12,.02,3,tint,4)
        m.ball(x,h-1,z,.11,.11,.11,sign,4,1)
      }
    }else{
      const cap=hot?1.8:0
      m.cone(x,-7,z,7,cap,h,tint,6,.26)
      if(snowy || hot){
        m.cone(x,h*.68-7,z,7*.32+cap*.68,cap,h*.32+.05,hot?0xff782c:0xdff8ff,6,.91)
      }
    }
    // Foreground contour line and landmarks are separate from the distant peaks.
    const a=x*.64,b=z*.64
    const ridge=.12+Math.sin(3*angle)*.86+rng()*.69
    m.cone(a,-6,b,5,1.46,ridge+6,mix(p.floor,p.wall,rng()),6,.32)
    const detail=env.decor[i%env.decor.length]
    if(detail==='crystals'||detail==='rocks'||detail==='mushrooms'){
      if(detail==='mushrooms'){
        m.cone(a,ridge,b,.3,.19,1.85,0xffeff5,6,.39)
        m.cone(a,ridge+1.76,b,1.05,.23,1,p.accent,7,.96)
      }else m.cone(a,ridge,b,.98,0,detail==='rocks'?1.7:3.8,detail==='rocks'?stone:p.accent,5,.69)
    }else if(detail==='ruins'||detail==='torches'||detail==='lights'||detail==='panels'){
      m.box(a,ridge+.86,b,.54,1.74,.54,p.wall)
      m.box(a,ridge+1.8,b,.84,.27,.84,detail==='ruins'?p.trim:p.accent,1)
    }else if(detail==='pipes'||detail==='cables'||detail==='vents'){
      const to:Point=[Math.cos(angle+turn/count)*radius*.64,2.9,Math.sin(angle+turn/count)*radius*.64]
      m.beam([a,2.9,b],to,detail==='pipes'?.36:.09,.12,p.trim,4,.7)
      m.box(a,1.22,b,.4,3.54,.4,p.wall)
    }
    if((env.vegetation!=='none' && rng()<env.density*.31)||detail==='vines'){
      const h=.85+rng()*1.48
      const crystal=env.vegetation==='crystals'
      m.cone(a+.85,ridge-.2,b,crystal ? .45 : .12,.09,h,p.wall,5,.44)
      m.cone(a+.85,ridge+h*.4,b,.66,0,1.48,crystal?p.accent:mix(p.plant,p.wall,.4),5,.48)
    }
  }
  const material=surfaceShader(p.mist,false)
  const mesh=m.mesh(material)
  mesh.renderOrder=-1
  mesh.frustumCulled=false
  mesh.onAfterRender=renderer=>renderer.clearDepth()
  return mesh
}

export function atmosphere(world:Scene,compact:boolean,env:SpatialEnvironment){
  const palette=spatialPalette(env)
  const landscape=skyline(env,palette,compact)
  const weather=spatialWeather(env,compact,9621,5)
  world.add(landscape,weather.mesh)
  const surface=relief(env.material)
  const trees=vegetation(env,palette)
  const angles=new Euler(0,0,0,'YXZ'),right=new Vector3()
  function alignHorizon(camera:PerspectiveCamera,panoramic:boolean){
    if(!panoramic){
      landscape.quaternion.identity()
      return
    }
    // Keep the distant ring seated at the bottom of an illustrated sky
    // even for steep camera angles. No transform applies to the playfield.
    const half=camera.fov*Math.PI/360
    const pitch=angles.setFromQuaternion(camera.quaternion).x
    right.set(1,0,0).applyQuaternion(camera.quaternion)
    landscape.quaternion.setFromAxisAngle(right,pitch-Math.max(half*.58,half-.17))
  }
  return {env,palette,surface,trees,alignHorizon,update(camera:PerspectiveCamera,seconds:number,distance:number){
    landscape.position.copy(camera.position)
    landscape.material.uniforms.time.value=seconds
    weather.mesh.material.uniforms.scaleUnit.value=Math.max(1,Math.min(distance*.58,120))
    weather.update(seconds,camera)
  },dispose(){
    world.remove(landscape,weather.mesh)
    landscape.geometry.dispose()
    landscape.material.dispose()
    weather.dispose()
    surface.dispose()
  }}
}
