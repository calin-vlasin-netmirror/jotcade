import * as T from 'three'
import type {ArenaState} from '../types'
import {tunnelGates} from '../tunnels'
import {biomes} from './biomes'
import {elevation} from './climate'
import {light,shadow,tau} from './terrainGround'
import type {terrainKit} from './terrainKit'

type Kit=ReturnType<typeof terrainKit>
type Brush=CanvasRenderingContext2D

function caverns(state:ArenaState,{put,glow}:Kit,c:Brush){
  const b=biomes[state.spec.theme]
  for(const gate of tunnelGates(state.spec)){
    const {x,y}=gate,side=x<500?-1:1
    const back=x+side*19
    shadow(c,back,y,24,26)
    // Basalt half-arch hugs the cliff. The lavender ring rests on navigable
    // ground and is also the touch hit area on both sides of the map.
    put('box','#090a24',back,7,y-7,15,18,20)
    put('box','#472572',back-side*7,7,y-7,2,15,17,0,0,0,true)
    for(let k=0;k<=8;k++){
      const a=k*Math.PI/8
      const h=Math.sin(a)*19+2,z=y+Math.cos(a)*16-7
      put('boulder',b.rock[k%2],back,h,z,10,7,6,a*.11,0,-a)
      put('jewel','#edb7ff',back-side*9,h,z,1.68,2.5,1.68,a,0,0,true)
    }
    for(const s of [-1,1]){
      put('jewel','#d196ff',back-side*5,6,y+17*s,3.4,9,3.4,.1,s*.22,0,true)
      glow(back-side*6,9,y+17*s,20,'#b942ff')
    }
    light(c,x,y,27,'#a648ffdb')
    c.save();c.translate(x,y)
    c.beginPath();c.arc(0,0,17,0,tau);c.fillStyle='#210e4180';c.fill()
    c.lineWidth=1.4;c.strokeStyle='#ffaaff';c.stroke()
    c.beginPath();c.arc(0,0,12,0,tau);c.strokeStyle='#b395ff';c.stroke()
    for(let j=0;j<8;j++){
      c.rotate(tau/8);c.fillStyle='#efd4ff';c.fillRect(-1,13,2,2)
    }
    c.scale(side,1)
    for(const lead of [-4,2]){
      c.beginPath();c.moveTo(lead,-5);c.lineTo(lead+5,0);c.lineTo(lead,5)
      c.lineWidth=2.4;c.strokeStyle='#ffffff';c.stroke()
    }
    c.restore()
    glow(x,1,y,21,'#be8fff')
  }
}

export function mountainPasses(parent:T.Group,state:ArenaState,parts:Kit,c:Brush){
  if(state.advanced)caverns(state,parts,c)
  if(state.spec.art?.landscape!=='highlands')return
  const {put,glow}=parts
  const b=biomes[state.spec.theme]
  const positions:number[]=[],coords:number[]=[],faces:number[]=[]
  // The highlands have three spring-fed cascades. Curtain geometry curls
  // over the lip, falls under gravity and fans out into the shallows.
  for(const [x,z,dx,dz] of [[366,0,0,1],[0,377,1,0],[1000,623,-1,0]]){
    const h=elevation(x,z,state.spec)
    const along=(a:number,d:number)=>[x+d*dx+a*dz,z+d*dz-a*dx] as const
    for(let k=-3;k<=3;k++){
      const [px,pz]=along(10*k,-20)
      const high=64-1.24*k*k
      put('boulder',b.rock[0],px,18,pz,16,high-14,17,k*.19)
      put('boulder',b.rock[1],px,high-5,pz,15,12,14,k*.47)
      if(Math.abs(k)>1){
        const [sx,sz]=along(9*k,-1)
        put('boulder',b.rock[0],sx,11,sz,9,31,10,k*.34)
      }
    }
    const [px,pz]=along(0,7)
    light(c,px,pz,29,b.water[2]+'ef')
    light(c,px,pz,19,b.spray+'e1')
    for(let j=0;j<13;j++){
      const [sx,sz]=along(Math.sin(j*3.79)*14,9+6*Math.cos(j))
      glow(sx,4+j%4,sz,8+j%6,b.spray,3)
    }
    const start=positions.length/3
    for(let j=0;j<=14;j++)for(let k=0;k<=14;k++){
      const t=j/14,u=k/14
      const drop=Math.min(1,t*1.16)
      const [sx,sz]=along((u-.5)*(24+10*t*t),-13+27*drop+Math.max(0,t-.86)*66+Math.sin(k*.69))
      const y=72*(1-drop*drop)+2.1+Math.sin(k*3.6)*(1-t)
      positions.push(sx,h+y,sz)
      coords.push(u,t)
      const p=start+j*15+k
      if(j&&k)faces.push(p,p-1,p-15,p-15,p-1,p-16)
    }
  }
  const mesh=new T.BufferGeometry()
  mesh.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  mesh.setAttribute('uv',new T.Float32BufferAttribute(coords,2))
  mesh.setIndex(faces)
  const clock={value:0}
  const material=new T.ShaderMaterial({
    transparent:true,side:T.DoubleSide,depthWrite:false,
    uniforms:{clock,cold:{value:new T.Color(b.water[2])},foam:{value:new T.Color(b.spray)}},
    vertexShader:`
      uniform float clock;
      varying vec2 flow;
      void main(){
        flow=uv;
        vec3 v=position;
        v.y+=sin(uv.x*34.+uv.y*18.-clock*5.)*uv.y*.68;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(v,1.);
      }`,
    fragmentShader:`
      varying vec2 flow;
      uniform vec3 cold,foam;
      uniform float clock;
      void main(){
        float u=flow.x;
        float t=flow.y;
        float s=clock*3.6;
        float ribbon=.48+.26*sin(73.*u+t*9.-s)+.22*sin(143.*u-t*4.+s*.45);
        float spray=smoothstep(.75,.87,t)*(.56+.37*sin(t*112.-s*4.+u*25.));
        float line=smoothstep(.85,1.,sin(95.*u+t*22.-s*1.8));
        vec3 hue=mix(cold,foam,ribbon*.94)+vec3(.84)*(line*.33+spray);
        float edge=smoothstep(0.,.08,min(u,1.-u)+ribbon*.04);
        gl_FragColor=vec4(hue,edge*(1.-smoothstep(.9,1.,t))*.89);
        #include <colorspace_fragment>
      }`
  })
  material.forceSinglePass=true
  const water=new T.Mesh(mesh,material)
  water.name='Highland waterfalls'
  parent.add(water)
  return {animate:(time:number)=>{clock.value=time},dispose:()=>{mesh.dispose();material.dispose()}}
}
