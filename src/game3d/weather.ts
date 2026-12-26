import {paletteOutput} from './detail'
import { BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial } from 'three'
import type { StageEnvironment } from './environment'
import { random, rgb } from './sculpt'
import type { Palette } from './sky'

// A moving volume of particles in world space. Wrapping only the sampled
// volume keeps the field stationary as the camera travels past it. No CPU
// simulation, texture fetches or per-particle draw calls.
export function precipitation(env:StageEnvironment,p:Palette,seed:number,mobile:boolean){
  const {weather,intensity}=env
  if(weather==='clear'||weather==='fireflies')return
  const fog=weather==='fog'
  const [count,speed,drift,diameter,color]={
    rain:[1240,14,2.1,410,0xc6eaff],
    snow:[1030,1.76,.64,81,0xf2fcff],
    embers:[460,-1.34,.51,98,0xff9642],
    sand:[960,.54,7.1,108,0xffdc8f],
    leaves:[235,.97,1.63,138,0xffb840],
    fog:[92,.04,.73,3300,p.mist],
  }[weather]
  const r=random(seed+1142)
  const positions:number[]=[]
  const total=Math.round(count*(mobile?.63:1)*[0,.58,1,1.56][intensity])
  for(let i=0;i<total;i++)positions.push(r()*35,r()*18,r()*27)
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
  const mesh=new Points(geometry,new ShaderMaterial({
    depthWrite:false,transparent:true,
    uniforms:{
      time:{value:0},speed:{value:speed},drift:{value:drift},diameter:{value:diameter*(mobile?.8:1)},
      effect:{value:['rain','snow','embers','sand','leaves','fog'].indexOf(weather)},
      primary:{value:rgb(color)},secondary:{value:rgb(fog?p.low:weather==='leaves'?p.foliage:0xfff481)},
    },
    vertexShader:`
      uniform float time,speed,drift,diameter,effect;
      varying float opacity,phase,tint;
      void main(){
        float seed=fract(dot(position,vec3(.887,.541,.13)));
        vec3 p=position;
        phase=time*(.8+seed)+p.z*3.;
        tint=seed;
        p.x=mod(p.x-cameraPosition.x,35.);
        p.z=mod(p.z-cameraPosition.z+time*drift,27.)-13.5;
        p.y=mod(p.y-cameraPosition.y-time*speed*(.83+.41*seed),18.)-10.;
        if(effect>.5 && effect<4.5){
          p.z+=.92*sin(phase);
          p.x+=.43*cos(phase*.83);
        }
        if(effect>4.5)p.y=p.y*.24-5.5;
        vec4 mv=viewMatrix*vec4(p+cameraPosition,1.);
        float distanceToEye=max(1.,-mv.z);
        opacity=smoothstep(1.7,5.,-mv.z)*(1.-smoothstep(18.,32.,p.x));
        opacity*=smoothstep(0.,2.,p.x)*(1.-smoothstep(10.,13.5,abs(p.z)));
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(diameter*(.64+seed*.45)/distanceToEye,1.7,effect>4.5?246.:63.);
      }`,
    fragmentShader:`
      uniform float effect;
      uniform vec3 primary,secondary;
      varying float opacity,phase,tint;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float alpha=opacity;
        vec3 color=primary;
        if(effect<.5){
          alpha*=.52*(1.-smoothstep(.008,.077,abs(p.x-p.y*.179)))*(1.-abs(p.y));
        }else if(effect<1.5){
          alpha*=(1.-smoothstep(.18,.9,length(p)))*.91;
        }else if(effect<2.5){
          float d=length(p);
          color=mix(secondary,primary,smoothstep(.0,.46,d));
          alpha*=(1.-smoothstep(.08,.92,d))*(.63+.37*sin(phase));
        }else if(effect<3.5){
          alpha*=.57*(1.-smoothstep(.08,.44,abs(p.y-p.x*.11)))*(1.-abs(p.x));
        }else if(effect<4.5){
          float c=cos(phase*3.),s=sin(phase*3.);
          p=mat2(c,s,-s,c)*p;
          p.x*=1.5+2.3*abs(sin(phase));
          alpha*=1.-smoothstep(.69,.84,abs(p.x)+p.y*p.y);
          color=mix(primary,secondary,tint)*(.72+.28*step(0.,p.x));
        }else{
          alpha*=.145*(1.-smoothstep(.0,.96,length(p*vec2(1.,2.4))));
          color=mix(primary,secondary,.22);
        }
        gl_FragColor=vec4(color,alpha);
        ${paletteOutput}
      }`,
  }))
  mesh.frustumCulled=false
  return mesh
}
