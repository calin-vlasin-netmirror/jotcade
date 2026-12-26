import * as T from 'three'
import type {ArenaState} from '../types'
import {homeBase} from '../world'
import {elevation} from './climate'
import {Sculpture,ink,silver,gold,steel,shine} from './modelGeometry'
import {sigils} from './terrainGround'
import {terrainTransform} from './terrainKit'

// Artisans and watchmen never enter the simulation or intercept clicks.
// A shared figure has a fixed pose and a vertex animation for its legs and
// tool arm. Each job costs one draw call, independently of the shop count.
function figure(smith:boolean){
  const g=new Sculpture(),leather=0x7d442f
  const coat=smith?leather:0x28425a
  for(const sign of [-1,1]){
    g.shaft([sign*1.33,.5,0],[sign*1.31,5,0],.9,1.32,ink)
    g.stone(sign*1.38,.8,.43,1.2,.8,1.64,leather,5)
  }
  g.skin([[0,3,0,2.9,2.15],[0,6.4,0,2.1,1.8],[0,8.3,0,3,2.1]],coat,6)
  g.ring(0,5.8,0,2.58,.69,gold)
  g.stone(0,10,0,2.24,2.58,2.12,0xbc7550)
  g.stone(0,9.1,1.45,1.76,1.85,1.02,smith?0x583e30:ink)
  g.rod([-.8,10.4,2],[.8,10.4,2],.21,0xffdf9b)
  g.ring(0,11.6,0,2.51,2.5,smith?0x7b463a:steel,6,1.31)
  g.ring(0,11,0,2.64,.65,smith?leather:silver,6)
  g.rod([-2.42,8,0],[-3.1,6.1,1],1.05,coat)
  g.stone(-3.1,6.1,1,1.19,1.02,1.13,leather)
  g.rod([2.45,8,0],[3.45,7,2],1.1,coat)
  g.stone(3.45,7,2,1.11,1.03,1.08,leather)
  if(smith){
    g.rod([3.4,6.7,1],[3.5,7.7,6.4],.61,leather)
    g.shaft([3.5,6,5.8],[3.5,9.1,5.8],1.39,1.39,steel,4)
    g.ring(3.5,6.5,5.8,1.42,.4,silver,4)
  }else{
    g.tip([0,13,0],[0,14.9,-1.72],1.6,0xbd383c)
    g.rod([3.48,6.9,1],[3.48,9.4,4],.32,leather)
    g.ring(3.48,7.8,4,1.38,2.4,shine(0xffb44c,2.9))
    for(const y of [6.5,9])g.ring(3.48,y,4,1.65,.5,gold)
    g.shaft([-3.2,5.8,1],[-3.2,6.3,2],2.07,2.35,steel)
    g.gem(-3.2,6.4,2.6,.72,.92,.55,silver)
  }
  return g.finish()
}

export function villagers(parent:T.Group,state:ArenaState){
  const {spec}=state
  const stalls=state.terrain.filter(t=>t.kind==='shop')
  const changes=stalls.map(t=>terrainTransform(spec,'shop-'+t.x+'-'+t.y,t.x,t.y))
  const pose=new T.Object3D()
  const clock={value:0},sun={value:1}
  function crew(smith:boolean,n:number){
    const mat=new T.MeshStandardMaterial({vertexColors:true,flatShading:true})
    mat.customProgramCacheKey=()=>smith?'forge':'patrol'
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{villagerTime:clock,villagerDay:sun})
      shader.vertexShader='uniform float villagerTime,villagerDay;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>',`
        #include <begin_vertex>
        float phase=villagerTime*6.4;
        ${smith?`
          if(position.x>2.7&&position.z>1.2){
            float hit=pow(.5+.5*sin(phase),2.)*smoothstep(.32,.65,villagerDay);
            float lift=(1.-hit)*.84-.25;
            vec2 arm=position.yz-vec2(7.,.6);
            transformed.yz=mat2(cos(lift),-sin(lift),sin(lift),cos(lift))*arm+vec2(7.,.6);
          }
        `:`
          transformed.z+=sin(phase)*sign(position.x)*(1.-smoothstep(0.,3.4,position.y))*1.6;
          transformed.y+=.14*cos(phase*2.);
        `}
      `)
      if(!smith)shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\nif(diffuseColor.r>1.3)totalEmissiveRadiance+=diffuseColor.rgb;')
    }
    const mesh=new T.InstancedMesh(figure(smith),mat,n)
    mesh.name=smith?'Forge crew':'Keep watch'
    mesh.frustumCulled=false
    mesh.receiveShadow=true
    parent.add(mesh)
    return mesh
  }
  const smiths=stalls.length?crew(true,stalls.length):null
  const watch=crew(false,4)
  for(let k=0;k<4;k++)watch.setColorAt(k,new T.Color(sigils[k%2]).lerp(new T.Color('#fff'),.7))
  let last=-1
  function animate(seconds:number,day:number){
    clock.value=seconds;sun.value=day
    // Keep placement deterministic when a replay runs at an accelerated speed.
    if(state.tick===last)return
    last=state.tick
    if(smiths){
      const shift=T.MathUtils.smoothstep(day,.16,.48)
      stalls.forEach((t,i)=>{
        // At sunset the smith hangs up tools and returns behind the counter.
        const walk=1-shift
        const x=t.x+8+8*walk,z=t.y+4-19*walk
        pose.position.set(x,elevation(x,z,spec),z)
        pose.rotation.y=-Math.PI*.5+walk*1.1
        pose.updateMatrix()
        const change=changes[i]
        if(change){
          pose.matrix.premultiply(change.matrix)
          smiths.setColorAt(i,change.tint)
        }
        smiths.setMatrixAt(i,pose.matrix)
      })
      smiths.instanceMatrix.needsUpdate=true
    }
    for(let i=0;i<4;i++){
      const team=i%2,sign=team?1:-1
      const home=homeBase(state,team)
      // A short circuit along the inner wall. After dark each pair moves
      // apart to cover both sentry gates, carrying visible lanterns.
      const night=1-T.MathUtils.smoothstep(day,.18,.62)
      const phase=seconds*.59+i*.79
      const a=(i<2?.16:1.44)+.235*Math.sin(phase)+(i<2?-1:1)*night*.18
      const r=59+4*Math.cos(phase)+night*6
      const x=home.x+sign*r*Math.cos(a),z=home.y-sign*r*Math.sin(a)
      pose.position.set(x,elevation(x,z,spec),z)
      const tangent=r*.235*Math.cos(phase),radial=-4*Math.sin(phase)
      pose.rotation.y=Math.atan2(sign*(radial*Math.cos(a)-tangent*Math.sin(a)),
        -sign*(radial*Math.sin(a)+tangent*Math.cos(a)))
      pose.updateMatrix();watch.setMatrixAt(i,pose.matrix)
    }
    watch.instanceMatrix.needsUpdate=true
  }
  return {animate,dispose:()=>{
    for(const m of [smiths,watch])if(m){m.geometry.dispose();m.material.dispose();m.dispose()}
  }}
}
