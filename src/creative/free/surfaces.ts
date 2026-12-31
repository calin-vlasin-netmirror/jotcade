import {
  BoxGeometry,Color,DataTexture,DynamicDrawUsage,InstancedBufferAttribute,InstancedMesh,
  LinearFilter,LinearMipmapLinearFilter,Object3D,RepeatWrapping,ShaderMaterial,UniformsLib,UniformsUtils,Vector3,type Scene,
} from 'three'
import {groundKinds,maxDrawCommands,surfaceKinds,type SceneCommand} from './api'
import {bounded as n,type ColorReader} from './drawing'
import type {ArtDirection} from '../../graphicsDirector'

const skins:readonly string[]=[...surfaceKinds,...groundKinds]
// Small periodic noise field with mip filtering for grain at a distance.
function noiseMap(){
  const data=new Uint8Array(256*256*4)
  let seed=524287
  for(let i=0;i<data.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    data[i]=seed>>>24
  }
  const map=new DataTexture(data,256,256)
  map.wrapS=map.wrapT=RepeatWrapping
  map.magFilter=LinearFilter
  map.minFilter=LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}
const vertex=`
#include <common>
#include <shadowmap_pars_vertex>
attribute float skin;
varying vec3 tint, wn, point;
varying vec2 coord, span;
varying float id;
void main(){
  mat4 local=modelMatrix*instanceMatrix;
  vec3 scale=vec3(length(local[0].xyz),length(local[1].xyz),length(local[2].xyz));
  span=abs(normal.y)>.5?scale.xz:(abs(normal.z)>.5?scale.xy:scale.zy);
  coord=uv*span;
  point=(local*vec4(position,1.)).xyz;
  wn=normalize(mat3(local)*normal);
  tint=instanceColor;
  id=skin;
  // Thin roads lie on wide grounds. The step along the normal keeps both free of stripes.
  vec4 worldPosition=vec4(point+wn*.07,1.);
  vec3 transformedNormal=(viewMatrix*vec4(wn,0.)).xyz;
  #include <shadowmap_vertex>
  gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
}
`
const fragment=`
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
uniform float sec;
uniform vec3 sky, sun, bounce, keyColor, rim;
uniform float grade;
uniform sampler2D field;
varying vec3 tint, wn, point;
varying vec2 coord, span;
varying float id;
vec4 grain(vec2 uv){return texture2D(field,(uv+.5)/256.);}
float edge(vec2 v){return min(v.x,v.y);}
float ridge(float x){return 1.-smoothstep(.0,.08+fwidth(x),abs(x));}
void main(){
  vec3 eye=normalize(cameraPosition-point);
  vec2 p=coord;
  float d=edge(min(p,span-p));
  float aa=max(.0001,length(fwidth(p)));
  float bevel=1.-smoothstep(.0,.028+aa*.4,d);
  float fres=pow(1.-abs(clamp(dot(wn,eye),-1.,1.)),3.);
  // What stands on the ground throws its shadow on it, as on every other material.
  float lit9=getShadowMask();
  float sunlit=max(0.,dot(wn,sun))*lit9;
  float spec=pow(max(0.,dot(wn,normalize(eye+sun))),28.);
  float light=.48+.24*wn.y+.43*sunlit;
  vec4 a=grain(p*1.67);
  vec4 b=grain(p*7.34);
  float dust=grain(p*81.).r-.5;
  float noise=.69*a.x+.21*b.y+.1*dust;
  vec3 c=tint;
  float alpha=1.;
  if(id<.5){
    vec2 v=p*vec2(1.5,4.);
    vec2 drift=vec2(.35,.65)*sec;
    vec2 flow=grain(p*.88+drift*.37).rg-.5;
    vec2 waves=grain(v+drift+flow).gb+grain(v*1.8-drift*.65).gr-1.;
    float foam=ridge(waves.x+waves.y*.5-.35);
    float flare=smoothstep(.36,.52,waves.x-waves.y*.66);
    float coast=1.-smoothstep(0.,.075+flow.x*.09+aa*.3,d);
    c=mix(tint*.58,tint*1.36+vec3(.012,.064,.08),clamp(.45+waves.y*.56+flow.x*.32,0.,1.));
    c=mix(c,sky,.13+.38*fres);
    c+=vec3(.48,.95,1.)*(foam*.105+flare*(.23+spec)+coast*.36);
    c*=.78+.25*wn.y;
  }else if(id<1.5){
    vec2 warp=p*1.7+.14*a.zw;
    float crease=ridge(sin(warp.x*1.1+warp.y*.55)+.62*cos(warp.y*1.6-warp.x*.65)+.28*b.w);
    float facet=smoothstep(.45,.48,a.x+.13*b.x);
    c=(c*(.72+.18*facet+.3*noise)+vec3(.15,.25,.38)*(fres+.32*crease+bevel+spec))*light;
    c+=vec3(.07,.1,.12)*pow(b.z,5.);
  }else if(id<2.5){
    vec2 flow=grain(p*1.58+sec*.17).xy;
    float veins=grain(p*2.8+flow+vec2(sec*.22,0.)).g;
    float hot=smoothstep(.035,.24,abs(veins-.58));
    float pulse=.8+.2*sin(sec*2.+p.x*.7+p.y);
    c=mix(vec3(.042,.012,.016)*(1.+noise),
      (c*1.5+vec3(.98,.17,.012)+vec3(.3,.74,.1)*pow(1.-hot,3.))*pulse,1.-hot);
    c+=tint*.25*bevel;
  }else if(id<3.5){
    vec2 panel=abs(fract(p*.65)-.5)*1.538;
    float joint=.77-max(panel.x,panel.y);
    float seam=1.-smoothstep(.012,.024+aa,joint);
    float brushed=grain(vec2(p.x*2.,p.y*140.)).x-.5;
    float rivet=1.-smoothstep(.024,.033+aa,length(panel-.679));
    c=c*(light+.17*brushed+.08*dust+.12*noise)+(.1+.6*spec)*sky*(.55+fres);
    c=mix(c,vec3(.021),seam*.8);
    c+=vec3(.22)*(bevel+rivet+.36*ridge(joint*4.-.14));
  }else if(id<4.5){
    c=(tint*(1.65+bevel)+vec3(.08)*bevel)*(.88+.12*sin(sec*2.4));
  }else if(id<5.5){
    float shine=smoothstep(.77,.9,sin((p.x+p.y*.48+eye.x)*2.));
    c=mix(c,sky,.38)+vec3(.25,.35,.46)*(fres+bevel+.2*shine)+spec;
    alpha=clamp(.32+.5*fres+.5*bevel+.11*shine,.25,.94);
  }else if(id<6.5){
    float grainLine=sin(p.y*45.+7.*grain(vec2(p.x*.5,p.y*4.)).g);
    float plank=edge(vec2(fract(p.y*2.8),1.-fract(p.y*2.8)));
    c*=light*(.76+grainLine*.11+noise*.32+dust*.12)*(.54+.46*smoothstep(.01,.035+aa,plank));
    c+=vec3(.05,.035,.018)*(bevel+spec);
  }else if(id<8.5){
    vec2 tile=p*vec2(.8,1.2);
    tile.x+=.5*mod(floor(tile.y),2.);
    float stone=edge(.5-abs(fract(tile)-.5));
    float mortar=smoothstep(.004,.034+aa*.5,stone-.014*(b.z-.5));
    float variation=grain(floor(tile)).g;
    c*=light*(.62+.41*variation+.24*dust+.24*noise)*(.47+.53*mortar);
    c+=vec3(.085,.086,.1)*(bevel+.36*ridge(stone-.04));
    if(id>7.5){
      float moss=smoothstep(.31,.61,noise+.16*b.x+.14*wn.y);
      c=mix(c,vec3(.076,.203,.055)*(.53+noise*1.28+dust)*light,moss);
    }
  }else if(id>9.5){
    // Wide open ground. Patches of several sizes keep the eye from finding a grid.
    vec2 q=mat2(.8,-.6,.6,.8)*point.xz;
    float broad=grain(q*.19).r*.6+grain(point.zx*.43+7.).g*.4,mid=grain(q*1.3+3.).b,fine=grain(point.xz*5.3).r;
    if(id<10.5){
      float blades=grain(vec2(q.x*19.,q.y*6.)).g*.6+grain(vec2(q.y*23.,q.x*8.)).r*.4;
      c*=mix(.74,1.1,smoothstep(.3,.72,broad*.62+mid*.38))*(.8+.4*blades);
      c=mix(c,c*vec3(1.24,1.1,.72),.5*smoothstep(.52,.74,mid*.55+broad*.45));
      c*=light*1.06;
    }else if(id<11.5){
      c*=.93+.1*broad+.05*mid;
      c=mix(c,c*vec3(.84,.92,1.06),smoothstep(.5,.3,broad*.7+mid*.3)*.7);
      c=c*(.35+.68*light)+vec3(.5,.6,.7)*pow(fine,18.)*sunlit;
    }else{
      float stones=smoothstep(.72,.86,grain(q*3.1).r)*.3;
      c*=(.78+.26*broad+.16*mid+.14*fine)*light;
      c=mix(c,vec3(dot(c,vec3(.33)))*1.35,stones);
    }
  }else{
    float dune=sin(15.*p.y+sin(p.x*2.+a.x)*1.7+noise*2.8);
    c*=light*(.81+.26*noise+.18*dust+.1*dune);
    c+=vec3(.05,.04,.023)*spec;
  }
  if(id<1.5)c*=.74+.26*lit9;
  // Procedural materials use their own shader. Share the scene's palette
  // without tinting emitted light (lava and neon) or changing opacity.
  if(grade>0.&&abs(id-2.)>.4&&abs(id-4.)>.4){
    float lum=dot(max(c,vec3(0.)),vec3(.213,.715,.072));
    vec3 lit=c*(.26*keyColor+.42*bounce+.21*rim);
    lit+=bounce*(.115+.86*lum)+rim*(.06*spec+.14*fres+.075*bevel);
    c=mix(c,lit,grade);
  }
  c=mix(max(c,vec3(0.)),sky,smoothstep(35.,210.,distance(cameraPosition,point)));
  gl_FragColor=vec4(c,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

// Lazy resources. One draw per opaque/translucent pass even when mixing kinds.
export function materialLayer(world:Scene){
  let map:ReturnType<typeof noiseMap>|undefined
  const time={value:0},sky={value:new Color()},sun={value:new Vector3()}
  const grade={value:0},bounce={value:new Color()},keyColor={value:new Color()},rim={value:new Color()}
  const item=new Object3D(),tint=new Color()
  function batch(glass:boolean){
    const skin=new InstancedBufferAttribute(new Float32Array(maxDrawCommands),1).setUsage(DynamicDrawUsage)
    const mat=new ShaderMaterial({
      uniforms:{...UniformsUtils.clone(UniformsLib.lights),field:{value:map??=noiseMap()},sec:time,sky,sun,grade,bounce,keyColor,rim},
      vertexShader:vertex,fragmentShader:fragment,transparent:glass,depthWrite:!glass,lights:true,
    })
    const geo=new BoxGeometry(1,1,1)
    geo.setAttribute('skin',skin)
    const mesh=new InstancedMesh(geo,mat,maxDrawCommands)
    mesh.frustumCulled=false
    mesh.count=0
    mesh.castShadow=mesh.receiveShadow=!glass
    mesh.setColorAt(0,tint)
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    const colors=mesh.instanceColor!
    colors.setUsage(DynamicDrawUsage)
    world.add(mesh)
    const previous:SceneCommand[]=[]
    let changed=0,first=maxDrawCommands,reader:ColorReader|undefined
    return {
      mesh,
      put(cmd:SceneCommand,color:ColorReader){
        const a=cmd.args
        const index=mesh.count++,prior=previous[index]
        if(reader===color&&prior&&prior.material===cmd.material&&a.length===prior.args.length&&a.every((v,i)=>prior.args[i]===v))return
        first=Math.min(first,index)
        changed=index+1
        previous[index]=cmd
        item.position.set(n(a[0]),n(a[1]),n(a[2]))
        item.scale.set(n(a[3],10000),n(a[4],10000),n(a[5],10000))
        item.rotation.set(n(a[8]),n(a[7]),n(a[9]),'YXZ')
        item.updateMatrix()
        mesh.setMatrixAt(index,item.matrix)
        mesh.setColorAt(index,tint.setStyle(color(a[6])))
        skin.setX(index,skins.indexOf(cmd.material!))
      },
      end(color:ColorReader){
        reader=color
        mesh.visible=mesh.count!==0
        previous.length=mesh.count
        if(changed)for(const attr of [mesh.instanceMatrix,colors,skin]){
          attr.clearUpdateRanges()
          attr.addUpdateRange(first*attr.itemSize,(changed-first)*attr.itemSize)
          attr.needsUpdate=true
        }
        first=maxDrawCommands
        changed=0
      },
      dispose(){world.remove(mesh);mesh.dispose();geo.dispose();mat.dispose()},
    }
  }
  let opaque:ReturnType<typeof batch>|undefined,glass:ReturnType<typeof batch>|undefined
  return {
    update(commands:SceneCommand[],color:ColorReader,horizon:Color,seconds:number,source:Vector3,look?:ArtDirection){
      if(opaque)opaque.mesh.count=0
      if(glass)glass.mesh.count=0
      time.value=seconds%4096
      sky.value.copy(horizon)
      grade.value=look?.id==='neon'?1:look?0.38:0
      if(look){
        bounce.value.set(look.shadow)
        keyColor.value.set(look.light)
        rim.value.set(look.goal)
      }
      sun.value.copy(source).normalize()
      for(const cmd of commands){
        if(cmd.op!=='box'||!cmd.material)continue
        const a=cmd.args
        if(Math.min(n(a[3]),n(a[4]),n(a[5]))<.00001)continue
        const target=cmd.material==='glass'?(glass??=batch(true)):(opaque??=batch(false))
        if(target.mesh.count<maxDrawCommands)target.put(cmd,color)
      }
      opaque?.end(color)
      glass?.end(color)
    },
    dispose(){opaque?.dispose();glass?.dispose();map?.dispose()},
  }
}
