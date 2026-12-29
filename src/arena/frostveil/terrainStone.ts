import * as T from 'three'
import type {ArenaSpec} from '../types'
import {useSurfaces} from '../../graphics/surfaceLibrary'
import {surfaceFunctions} from '../../graphics/surfaceShader'
import {tau,terrainRandom} from './terrainGround'

// Rock, masonry and roofing for High and Ultra. The pattern lives in the
// shader at a fixed world size, so one block, a gatehouse and a whole cliff
// share the same courses, chips and moss without any UV layout.

/** Chiselled boulder: a sphere cut by random planes, flattened where it meets the soil. */
export function crag(seed:number,detail:number){
  const rand=terrainRandom(seed)
  const cuts:{n:T.Vector3;o:number}[]=[]
  const cut=(x:number,y:number,z:number,o:number)=>cuts.push({n:new T.Vector3(x,y,z).normalize(),o})
  const sides=6+Math.floor(rand()*3)
  for(let i=0;i<sides;i++){
    const a=(i+rand()*.7)*tau/sides
    cut(Math.cos(a),rand()*.34-.05,Math.sin(a),.76+rand()*.2)
    if(i%2===0)cut(Math.cos(a+.5)*.8,.62+rand()*.3,Math.sin(a+.5)*.8,.78+rand()*.16)
  }
  cut((rand()-.5)*.6,1,(rand()-.5)*.6,.76+rand()*.12)
  const g=new T.IcosahedronGeometry(1,detail)
  g.deleteAttribute('uv')
  const p=g.getAttribute('position'),d=new T.Vector3(),color=new Float32Array(p.count*3)
  for(let i=0;i<p.count;i++){
    d.fromBufferAttribute(p,i).normalize()
    let r=1.12
    for(const {n,o} of cuts){
      const f=d.dot(n)
      if(f>.05)r=Math.min(r,o/f)
    }
    r*=1+.028*Math.sin(d.x*11+seed)*Math.cos(d.z*13+d.y*9)
    p.setXYZ(i,d.x*r,d.y*r,d.z*r)
    // Baked ambient shade towards the ground.
    const lit=.5+.5*T.MathUtils.smoothstep(d.y*r,-.25,.5)
    color.fill(lit,i*3,i*3+3)
  }
  g.setAttribute('color',new T.BufferAttribute(color,3))
  g.computeVertexNormals()
  return g
}

/** Unit box with narrow chamfers that catch the light along every edge. */
export function block(){
  const k=.5,b=.455,position:number[]=[]
  const corner=(x:number,y:number,z:number,axis:number)=>[axis===0?x*k:x*b,axis===1?y*k:y*b,axis===2?z*k:z*b]
  const tri=(a:number[],c:number[],d:number[])=>{
    const u=new T.Vector3(...a),n=new T.Vector3(...c).sub(u).cross(new T.Vector3(...d).sub(u))
    if(n.dot(u)<0)position.push(...a,...d,...c)
    else position.push(...a,...c,...d)
  }
  const quad=(a:number[],c:number[],d:number[],e:number[])=>{tri(a,c,d);tri(a,d,e)}
  for(const s of [-1,1]){
    quad(corner(s,-1,-1,0),corner(s,1,-1,0),corner(s,1,1,0),corner(s,-1,1,0))
    quad(corner(-1,s,-1,1),corner(1,s,-1,1),corner(1,s,1,1),corner(-1,s,1,1))
    quad(corner(-1,-1,s,2),corner(1,-1,s,2),corner(1,1,s,2),corner(-1,1,s,2))
    for(const t of [-1,1]){
      quad(corner(s,t,-1,0),corner(s,t,1,0),corner(s,t,1,1),corner(s,t,-1,1))
      quad(corner(s,-1,t,0),corner(s,1,t,0),corner(s,1,t,2),corner(s,-1,t,2))
      quad(corner(-1,s,t,1),corner(1,s,t,1),corner(1,s,t,2),corner(-1,s,t,2))
      for(const u of [-1,1])tri(corner(s,t,u,0),corner(s,t,u,1),corner(s,t,u,2))
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(position,3))
  g.computeVertexNormals()
  return g
}

const cover:Record<ArenaSpec['theme'],[string,number]>={
  forest:['#5d7431',.8],ice:['#dcefff',.94],desert:['#e2a860',.62],volcanic:['#43262b',.5],neon:['#3a49a6',.22],
}
type Finish='rock'|'brick'|'tile'
const pattern:Record<Finish,string>={
  rock:`
    // A few tilted beds. Each seam fades in and out along the cliff, and
    // upright cracks split the beds into uneven blocks.
    float warp=sin(vPlace.x*.083+vPlace.z*.061)+.5*sin(vPlace.z*.19-vPlace.x*.13+vPlace.y*.21);
    float bed=vPlace.y*.105+vPlace.x*.019-vPlace.z*.015+.24*warp;
    float layer=floor(bed),block=fract(sin(layer*78.233+floor((vPlace.x+vPlace.z)*.051+layer*.37)*12.99)*437.58);
    float broken=smoothstep(-.35,.5,sin(vPlace.x*.17+layer*2.1)+sin(vPlace.z*.15-layer*1.7));
    float seam=(1.-smoothstep(.02,.075+fwidth(bed),min(fract(bed),1.-fract(bed))))*broken;
    float shape=-.7*seam+.35*block;
    float tone=(.88+.2*block)*(1.-.36*seam);
  `,
  brick:`
    vec3 face=abs(vFace);
    vec2 at=face.y>.62?vBlock.xz:(face.x>face.z?vBlock.zy:vBlock.xy);
    vec2 size=face.y>.62?vec2(6.4,5.2):vec2(5.6,2.9);
    vec2 course=at/size;
    course.x+=.5*mod(floor(course.y),2.);
    vec2 id=floor(course),inner=(.5-abs(fract(course)-.5))*size;
    float edge=min(inner.x,inner.y),soft=max(fwidth(at.x),fwidth(at.y));
    float fade=1.-smoothstep(.5,1.7,soft);
    float joint=(1.-smoothstep(.12,.42+soft,edge))*fade;
    float block=fract(sin(dot(id,vec2(12.9898,78.233)))*43758.5453);
    float shape=smoothstep(.05,1.05,edge)*.62*fade+block*.18*fade;
    float tone=mix(1.,.76+.42*block,fade)*(1.-.58*joint);
  `,
  tile:`
    // Overlapping shingles. Rows follow the height, columns the hip.
    float row=vBlock.y*.56,lane=(abs(vFace.x)>abs(vFace.z)?vBlock.z:vBlock.x)*.42;
    lane+=.5*mod(floor(row),2.);
    float lip=fract(row),side=abs(fract(lane)-.5);
    float soft=max(fwidth(row),fwidth(lane)),fade=1.-smoothstep(.2,.7,soft);
    float gap=(1.-smoothstep(.02,.12+soft,min(lip,.5-side)))*fade;
    float block=fract(sin(dot(floor(vec2(lane,row)),vec2(39.34,11.13)))*24634.63);
    float shape=(1.-lip)*.5*fade-.4*gap;
    float tone=mix(1.,.78+.4*block,fade)*(1.-.5*gap);
  `,
}

export function stoneMaterial(finish:Finish,theme:ArenaSpec['theme']){
  const mat=new T.MeshStandardMaterial({roughness:.92,vertexColors:finish==='rock'})
  const library=useSurfaces(mat)
  const [ink,amount]=cover[theme]
  const growth={value:new T.Color(ink)},grown={value:finish==='tile'?amount*.45:finish==='brick'?amount*.7:amount}
  mat.customProgramCacheKey=()=>'arena-stone-'+finish
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{reliefLayers:library,growth,grown})
    shader.vertexShader='varying vec3 vPlace,vBlock,vFace;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vBlock=position*vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      vFace=normal;
      vPlace=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
    `)
    shader.fragmentShader='varying vec3 vPlace,vBlock,vFace;uniform vec3 growth;uniform float grown;\n'+surfaceFunctions+
      shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 plain=normal;
      ${pattern[finish]}
      vec3 sx=dFdx(-vViewPosition)+normal*dFdx(shape),sy=dFdy(-vViewPosition)+normal*dFdy(shape);
      vec3 bump=cross(sx,sy);
      normal=normalize(mix(normal,bump*inversesqrt(max(1.e-10,dot(bump,bump))),.85));
      vec2 grit=surfaceDetail(normal,-vViewPosition,vPlace*.047,5.,.95);
      diffuseColor.rgb*=tone*(1.+.95*grit.x);
      // Moss, snow or sand settles on ledges and creeps along the joints.
      float level=inverseTransformDirection(plain,viewMatrix).y;
      float patchy=sin(vPlace.x*.21+vPlace.z*.13)*sin(vPlace.z*.19-vPlace.x*.09)*.3+sin(vPlace.x*.53-vPlace.z*.41)*.1+grit.x*1.1;
      float settle=grown*smoothstep(.62,1.02,level+patchy-.18*block);
      float clump=.5+.5*sin(vPlace.x*1.9+3.*grit.x)*sin(vPlace.z*2.1+2.*grit.y);
      diffuseColor.rgb=mix(diffuseColor.rgb,growth*(.5+1.05*grit.x+.3*level+.22*clump),settle);
      roughnessFactor=clamp(roughnessFactor+.18*grit.y,.4,1.);
    `)
  }
  return mat
}
