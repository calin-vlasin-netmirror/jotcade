import * as T from 'three'
import {HZ,type ArenaState,type ArenaSpec,type Point} from '../types'
import {elevation,type Quality} from './climate'
import {biomes} from './biomes'
import {terrainRandom} from './terrainGround'

// Flocks follow gentle arcs along the river. Their wing beats are offset,
// and the lead bird banks into each turn. One indexed buffer for all birds.
function flock(parent:T.Group,spec:ArenaSpec,quality:Quality){
  const birds=quality==='Low'?5:quality==='Medium'?11:18
  const triangles:number[]=[],positions:number[]=[],tones:number[]=[],origins:number[]=[]
  const rand=terrainRandom(17932)
  const palette=biomes[spec.theme]
  const body=spec.theme==='ice'?'#19283d':spec.theme==='neon'?'#57f8ff':'#271d28'
  const rim=spec.theme==='ice'?'#9ac7ed':palette.road[2]
  for(let k=0;k<birds;k++){
    const group=Math.floor(k/3),index=k%3
    const phase=rand()*5
    const spread=group*178+67+index*17
    const route=group%3===0?128:group%3===1?-95:0
    const side=route+index*9*(index===1?-1:1)
    const add=(x:number,y:number,z:number,color:string)=>{
      const c=new T.Color(color)
      positions.push(x,y,z)
      tones.push(c.r,c.g,c.b)
      origins.push(spread,side,phase)
    }
    for(const sign of [-1,1]){
      const first=positions.length/3
      add(0,0,-2.8,body);add(sign*.71,.75,0,body);add(0,-.3,3,body)
      add(sign*2.3,1.1,-.92,body);add(sign*2.7,.92,1.2,body);add(sign*5.9,-.5,1.4,rim)
      for(const v of [0,1,2, 0,3,1, 1,3,4, 3,5,4])triangles.push(first+v)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new T.Float32BufferAttribute(tones,3))
  g.setAttribute('flight',new T.Float32BufferAttribute(origins,3))
  g.setIndex(triangles)
  const time={value:0},gust={value:0}
  const m=new T.ShaderMaterial({
    side:T.DoubleSide,vertexColors:true,uniforms:{time,gust},
    vertexShader:`
      attribute vec3 flight;
      uniform float time,gust;
      varying vec3 feather;
      void main(){
        float t=mod(flight.x-time*(14.+gust),1240.)-120.;
        float a=time*.43+flight.y*.008;
        float across=flight.y+sin(a)*55.;
        float height=36.+sin(time*.7+flight.z)*4.+2.*gust;
        vec3 p=position;
        p.y+=abs(p.x)*.8*sin(time*8.+flight.z)*(.6+.3*cos(time+flight.z));
        p.y+=p.x*.38*sin(a);
        float bearing=.785398-cos(a)*.74;
        vec3 center=vec3(t+across,height,t-across);
        vec3 v=center+vec3(p.x*cos(bearing)+p.z*sin(bearing),p.y,p.z*cos(bearing)-p.x*sin(bearing));
        feather=color*(1.+.12*p.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(v,1.);
      }`,
    fragmentShader:`
      varying vec3 feather;
      void main(){
        gl_FragColor=vec4(feather,1.);
        #include <colorspace_fragment>
      }`
  })
  const mesh=new T.Mesh(g,m)
  mesh.name='River flock'
  mesh.frustumCulled=false
  parent.add(mesh)
  return {
    animate:(seconds:number,wind:number)=>{time.value=seconds;gust.value=wind},
    dispose:()=>{m.dispose();g.dispose()}
  }
}

type Track=Point&{age:number;side:number;dx:number;dz:number}
export function imprint(track:Track|undefined,p:Point,tick:number):Track{
  if(!track||tick-track.age>HZ*2)return {x:p.x,y:p.y,age:tick,side:1,dx:0,dz:0}
  const x=p.x-track.x,z=p.y-track.y,dist=Math.hypot(x,z)
  if(dist<6.5)return track
  const scale=dist>22?0:1/dist
  return {x:p.x,y:p.y,dx:x*scale,dz:z*scale,age:tick,side:-track.side}
}

export function terrainLife(parent:T.Group,spec:ArenaSpec,quality:Quality){
  const birds=spec.art?.wildlife===false?undefined:flock(parent,spec,quality)
  const budget=quality==='Low'?42:quality==='Medium'?96:165
  const slots:Track[]=[]
  const footprints=new T.InstancedMesh(
    new T.CircleGeometry(1,7),new T.MeshBasicMaterial({color:spec.theme==='ice'?'#0b2140':'#191022',
      transparent:true,opacity:.57,depthWrite:false,polygonOffset:true,polygonOffsetUnits:-1,polygonOffsetFactor:-1}),budget)
  footprints.name='Tracks'
  footprints.frustumCulled=false
  footprints.count=0
  parent.add(footprints)
  const latest=new Map<number,Track>()
  const place=new T.Object3D()
  let cursor=0,previous=-1
  function animate(seconds:number,gust:number,view?:ArenaState){
    birds?.animate(seconds,gust)
    if(!view||previous===view.tick)return
    previous=view.tick
    for(const u of view.units){
      // Only team-filtered views reach this function. No trace of unseen
      // movement may leak across fog, death, teleports or a replay seek.
      if(u.kind!=='hero'||!u.hp)continue
      const last=latest.get(u.id)
      const mark=imprint(last,u,view.tick)
      if(mark===last)continue
      latest.set(u.id,mark)
      if(!mark.dx&&!mark.dz||Math.abs(mark.x-mark.y)<43)continue
      slots[cursor]=mark
      cursor=(cursor+1)%budget
    }
    let count=0
    for(const p of slots){
      const fade=1-(view.tick-p.age)/(HZ*(spec.theme==='ice'?9:5))
      if(fade<=0||fade>1)continue
      const x=p.x+1.72*p.dz*p.side,z=p.y-1.72*p.dx*p.side
      place.position.set(x,elevation(x,z,spec)+.02,z)
      place.rotation.set(-Math.PI/2,Math.atan2(p.dx,p.dz),0,'YXZ')
      place.scale.set(.82*fade,1.96*fade,1)
      place.updateMatrix()
      footprints.setMatrixAt(count++,place.matrix)
    }
    footprints.count=count
    if(count)footprints.instanceMatrix.needsUpdate=true
  }
  return {animate,dispose:()=>{
    birds?.dispose()
    footprints.dispose();footprints.geometry.dispose();footprints.material.dispose()
  }}
}
