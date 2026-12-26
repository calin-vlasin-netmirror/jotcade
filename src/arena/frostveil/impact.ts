import * as T from 'three'
import {landscapes} from '../types'
import type {ArenaState,Effect,Point} from '../types'

const capacity=128
const tau=Math.PI*2
const modes={attack:1,meteor:2,nova:2,frost:3,death:4,bolt:5,dash:5,blink:5,stun:5,shield:6,mend:6,haste:6,level:6,drain:7,poison:7}
type Stamp=Point & {start:number;span:number;angle:number;radius:number;mode:number;ink:number}

// Instanced impact glyphs lie on the terrain. Debris and shards remain a
// separate, depth-tested pass so attacks read through the tree canopy.
export function impactField(scene:T.Scene) {
  const geometry=new T.PlaneGeometry(2,2,8,8).rotateX(-Math.PI/2)
  const varying=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3)
  varying.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('stamp',varying)
  const material=new T.ShaderMaterial({
    uniforms:{landscape:{value:0}},
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
    vertexShader:`
      attribute vec3 stamp;
      uniform int landscape;
      varying vec2 loc;
      varying vec3 ink;
      varying vec3 info;
      void main(){
        loc=uv*2.-1.;
        info=stamp;ink=instanceColor;
        // Same symmetric height field as climate.elevation. Sample per
        // vertex so wide impact marks wrap over river banks instead of
        // clipping through slopes or floating above the opposite shore.
        vec4 p=instanceMatrix*vec4(position,1.);
        float d=abs(p.x-p.z);
        float river=landscape==1?smoothstep(55.,133.,d):smoothstep(29.,92.,d);
        float keep=smoothstep(602.,746.,d);
        float w=p.x+p.z-1000.;
        float rise=5.*cos(w*.018)*sin(d*.015)+2.4*cos(w*.042)*sin(d*.028);
        if(landscape==1)rise=.68*rise+4.3;
        if(landscape==2)rise=rise*1.55+5.*smoothstep(130.,340.,d);
        if(landscape==3)rise=rise*.34-3.2;
        p.y+=-5.+river*(10.+mix(rise,17.,keep));
        gl_Position=projectionMatrix*modelViewMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 loc;
      varying vec3 ink;
      varying vec3 info;
      void main(){
        float r=length(loc);
        if(r>=1.)discard;
        float mode=info.x,t=info.y,age=info.z;
        float a=atan(loc.y,loc.x+.00001);
        float stripe=sin(a*7.+r*6.)*.48+cos(a*13.-r*9.)*.26+cos(a*31.+r*8.)*.17;
        float edge=1.-smoothstep(.82,1.,r);
        float wave=1.-smoothstep(.012,.09,abs(r-min(.91,.1+age*1.26)));
        vec3 c=ink;float alpha=0.;
        if(mode<1.5){
          float turn=a+2.15-t*3.7;
          float slash=1.-smoothstep(.015,.11,abs(r-.54-.073*turn));
          alpha=slash*(1.-smoothstep(.24,1.46,abs(turn)))*(1.-t)*.95;
          c=ink*2.8+vec3(.18);
        }else if(mode<3.5){
          // Charred ring, ember fissures or a spreading frozen seal.
          float d=r+.073*stripe;
          float crater=(1.-smoothstep(.50,.79,d))*smoothstep(.02,.17,age);
          float cracks=pow(max(0.,cos(a*9.+sin(18.*r+stripe*2.1)*.66)),13.);
          float heat=(1.-smoothstep(0.,.63,t))*(.08+cracks*.83+.61*exp(-abs(d-.52)*24.));
          float blast=wave*(1.-smoothstep(.26,.7,age))+.46*max(0.,1.-age*2.7-r*.6);
          if(mode>2.5){c=mix(vec3(.025,.11,.26),ink,.32+.37*cracks)+.5*cracks+blast;}
          else{c=vec3(.025,.009,.035)+ink*(heat*1.7+blast*3.);}
          alpha=(.81*crater+blast)*(1.-smoothstep(.49,1.,t));
        }else if(mode<5.5){
          c=ink*1.85+vec3(.17);
          alpha=(wave+.33*(1.-r))*(1.-t);
        }else{
          float ray=pow(.5+.5*cos(8.*a-t*6.28),7.)*smoothstep(.27,.55,r);
          float arc=1.-smoothstep(.012,.052,abs(r-.66+.035*cos(a*8.)));
          float ring=1.-smoothstep(.006,.022,abs(r-.78));
          c=ink*1.45+vec3(.08);
          alpha=(arc+.72*ring+.44*ray+.24*(1.-r))*sin(3.14159*t);
        }
        gl_FragColor=vec4(c,min(1.,alpha*edge));
        #include <colorspace_fragment>
      }`
  })
  const batch=new T.InstancedMesh(geometry,material,capacity)
  const seen=new WeakSet<Effect>(),stamps:Stamp[]=[]
  const color=new T.Color(),transform=new T.Matrix4()
  const kick={x:0,y:0}
  let kickStart=-20,power=0
  batch.setColorAt(0,color)
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
  batch.instanceColor!.setUsage(T.DynamicDrawUsage)
  batch.name='Terrain impacts'
  batch.frustumCulled=false;batch.visible=false
  scene.add(batch)
  return {
    shake:()=>kick,
    show(view:ArenaState,phase:number,focus:Point,range:number,quiet:boolean){
      const clock=view.tick+phase
      material.uniforms.landscape.value=landscapes.indexOf(view.spec.art?.landscape??'crossing')
      for(const e of view.effects){
        if(seen.has(e))continue
        seen.add(e)
        const d=Math.hypot(e.x-focus.x,e.y-focus.y)
        if(d>range)continue
        const mode=modes[e.kind]
        const span=mode===2?38:mode===3?17:mode===1?3:6
        const heavy=e.combo||e.kind==='meteor'||e.kind==='nova'
        if(heavy&&d<205&&!quiet){
          kickStart=clock;power=(e.combo?1.84:1.1)*(1-d/205)
        }
        const ink=mode===2?0xff6818:mode===3?0x4dcbff:mode===6?0x4dffbd:mode===7?0xb3ec2f:e.team===0?0x66e5ff:0xff8b57
        if(stamps.length>=capacity)stamps.shift()
        stamps.push({x:e.x,y:e.y,angle:Math.atan2(e.y-e.from.y,e.x-e.from.x),mode,ink,
          start:view.tick,span,radius:Math.min(45,Math.max(14,e.radius*.93))})
      }
      const f=clock-kickStart,shake=quiet?0:power*Math.max(0,1-f*.32)**2
      kick.x=shake*Math.sin(f*4.91);kick.y=shake*Math.sin(f*6.38)
      batch.count=0
      for(let i=stamps.length-1;i>=0;i--){
        const m=stamps[i],t=(clock-m.start)/m.span
        if(t>=1){stamps.splice(i,1);continue}
        if(Math.abs(m.x-focus.x)>range||Math.abs(m.y-focus.y)>range||quiet&&m.mode===1)continue
        const r=m.radius,a=m.angle+(m.mode===1?0:tau*m.start*.071)
        const c=Math.cos(a)*r,s=Math.sin(a)*r
        transform.set(c,0,-s,m.x,0,1,0,m.mode===1?9:.72,s,0,c,m.y,0,0,0,1)
        const index=batch.count++
        batch.setMatrixAt(index,transform)
        batch.setColorAt(index,color.setHex(m.ink))
        varying.setXYZ(index,m.mode,t,(clock-m.start)*.17)
      }
      batch.visible=batch.count>0
      if(batch.visible)for(const attr of [batch.instanceMatrix,batch.instanceColor!,varying]){
        attr.clearUpdateRanges();attr.addUpdateRange(0,batch.count*attr.itemSize);attr.needsUpdate=true
      }
    },
    dispose(){scene.remove(batch);batch.dispose();geometry.dispose();material.dispose()}
  }
}
