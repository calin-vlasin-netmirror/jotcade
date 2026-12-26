import {paletteOutput} from './detail'
import { AdditiveBlending, BufferGeometry, DynamicDrawUsage, Float32BufferAttribute, Points, ShaderMaterial } from 'three'
import { turn } from './sculpt'

// Collectibles, lamps and gameplay effects share one fixed-size pool, without
// per-frame textures or a render pass for bloom on the whole screen.
export function magic(){
  const capacity=112
  const position=new Float32BufferAttribute(capacity*3,3).setUsage(DynamicDrawUsage)
  const color=new Float32BufferAttribute(capacity*4,4).setUsage(DynamicDrawUsage)
  const size=new Float32BufferAttribute(capacity,1).setUsage(DynamicDrawUsage)
  const g=new BufferGeometry()
  g.setAttribute('position',position)
  g.setAttribute('shade',color)
  g.setAttribute('diameter',size)
  const mesh=new Points(g,new ShaderMaterial({
    depthWrite:false,transparent:true,blending:AdditiveBlending,
    vertexShader:`
      attribute vec4 shade;
      attribute float diameter;
      varying vec4 light;
      void main(){
        light=shade;
        vec4 mv=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(diameter*576./max(.5,-mv.z),3.,158.);
      }`,
    fragmentShader:`
      varying vec4 light;
      void main(){
        vec2 uv=abs(gl_PointCoord-.5)*2.;
        float r=max(0.,1.-length(uv));
        float power=r*r;
        if(light.a>1.)power+=max(0.,1.-min(uv.x,uv.y)*9.-max(uv.x,uv.y))*r*1.6;
        gl_FragColor=vec4(light.rgb,power*min(1.,light.a));
        ${paletteOutput}
      }`,
  }))
  mesh.frustumCulled=false
  let used=0
  let burst:{x:number;y:number;z:number;t:number;color:number}|undefined
  function glow(x:number,y:number,z:number,tint:number,d:number,intensity:number){
    if(used>=capacity)return
    position.setXYZ(used,x,y,z)
    color.setXYZW(used,(tint>>16)/255,((tint>>8)&255)/255,(tint&255)/255,intensity)
    size.setX(used++,d)
  }
  function pickup(x:number,y:number,z:number,t:number,color:number){
    burst={x,y,z,t,color}
  }
  function finish(t:number){
    if(burst){
      const age=(t-burst.t)*1.9
      if(age<0 || age>1)burst=undefined
      else for(let i=0;i<11;i++){
        const a=i*turn/11,r=.23+age*(1.1+(i%3)*.18)
        glow(burst.x+Math.cos(a*4)*age,burst.y+Math.sin(a)*r+1.7*age-age*age,
          burst.z+Math.cos(a)*r,burst.color,.56-.34*age,age<.64?2:1-age)
      }
    }
    g.setDrawRange(0,used)
    position.needsUpdate=color.needsUpdate=size.needsUpdate=true
    used=0
  }
  return {mesh,glow,pickup,finish}
}
