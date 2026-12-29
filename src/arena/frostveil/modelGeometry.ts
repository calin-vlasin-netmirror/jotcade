import {BufferGeometry,Color,DataTexture,Float32BufferAttribute,LinearFilter,LinearMipmapLinearFilter,MeshStandardMaterial,RepeatWrapping,Uint8BufferAttribute,Vector3} from 'three'

import {useSurfaces} from '../../graphics/surfaceLibrary'
import {surfaceFunctions} from '../../graphics/surfaceShader'

export type V=[number,number,number]
export type Ink=Color|number|string
export type Layer=[number,number,number,number,number]
export const sides=[-1,1] as const
export const ink=0x11172d,steel=0x3c5174,silver=0xb6d3ea,white=0xf5fcff,gold=0xf9be66
export const tint=(a:Ink,b:Ink,f:number)=>new Color(a).lerp(new Color(b),f)
export const dark=(a:Ink,f=.45)=>tint(a,ink,f)
export const shine=(a:Ink,f=1.35)=>new Color(a).multiplyScalar(f)
const tau=2*Math.PI

// The same piece of geometry can carry several finishes. Two bytes per
// vertex encode metalness and roughness without a material switch.
const finishes={
  mail:[135,94],leather:[0,176],cloth:[0,220],wood:[0,162],
  crystal:[28,46],skin:[0,161],steel:[153,66],rock:[8,195],masonry:[8,189],
}
type Finish=keyof typeof finishes
const alloys=new WeakSet<Color>()
export function alloy(c:Color){alloys.add(c);return c}
function surface(ink:Ink,c:Color):Finish{
  if(ink===gold||ink===steel||ink===silver||ink instanceof Color&&alloys.has(ink))return 'steel'
  if(ink===0x54364a||ink===0x835134)return 'wood'
  if(Math.max(c.r,c.g,c.b)>1.01)return 'crystal'
  return 'rock'
}

// Approximate local contact with three pairs of depth columns in bind space.
// One bake per immutable body, not per pose. Trace only outward from the
// normal, so broad open surfaces stay bright and inset armour catches shade.
function contact(p:number[],normals:Float32Array,finish:number[]){
  const width=32,cells=width*width
  const near=new Float32Array(3*cells).fill(Infinity),far=new Float32Array(3*cells).fill(-Infinity)
  const index=new Uint16Array(p.length)
  const cell=(v:number)=>Math.min(width-1,Math.max(0,Math.floor(v*.5+16)))
  for(let i=0;i<p.length;i+=3){
    const x=cell(p[i]),y=cell(p[i+1]-19),z=cell(p[i+2])
    index[i]=y+z*width
    index[i+1]=cells+x+z*width
    index[i+2]=2*cells+x+y*width
    for(let j=i;j<i+3;j++){
      const k=index[j]
      near[k]=Math.min(near[k],p[j])
      far[k]=Math.max(far[k],p[j])
    }
  }
  for(let i=0;i<p.length;i+=3){
    let shadow=0
    for(let j=i;j<i+3;j++){
      const n=normals[j],k=index[j]
      const distance=n>0?far[k]-p[j]:p[j]-near[k]
      shadow+=n*n*Math.min(1,Math.max(0,(distance-.42)*.36))
    }
    finish[i/3*4+3]=Math.round(255*(1-.54*shadow))
  }
}

// One Catmull-Rom row between each authored pair. The midpoint may bulge only
// a little past its neighbours, so belts and rims stay where they were drawn.
function soften(rows:Layer[]){
  const out:Layer[]=[rows[0]]
  for(let i=1;i<rows.length;i++){
    const a=rows[Math.max(0,i-2)],b=rows[i-1],c=rows[i],d=rows[Math.min(rows.length-1,i+1)]
    const mid=b.map((v,k)=>{
      const m=(9*(v+c[k])-a[k]-d[k])/16
      if(k<3)return k===1?(v+c[k])/2:m
      const slack=.12*Math.abs(v-c[k])+.02
      return Math.max(Math.min(v,c[k])-slack,Math.min(Math.max(v,c[k])+slack*2,m))
    }) as Layer
    out.push(mid,c)
  }
  return out
}

// Each articulated part is one merged mesh. Colors and luminous gems travel
// with their vertices, so tiny decorations never require separate draw calls.
export class Sculpture {
  // The inlay stores local radial coordinates, axial distance and visibility.
  // Caps, bevels and seam bands need no new triangles or UV splits.
  private readonly inlay?:number[]
  // `round` refines curved bodies, cloth and armour. Blades, gems, crystal and
  // small trim keep their authored corners.
  constructor(private readonly reduced=false,detail=false,private readonly round=false){
    if(detail&&!reduced)this.inlay=[]
  }
  private relief(a:number,t:number){
    this.inlay?.push(Math.round(127*Math.sin(a))+128,Math.round(127*Math.cos(a))+128,Math.round(t*255),255)
  }
  private p:number[]=[]
  private c:number[]=[]
  private faces:number[]=[]
  private glaze:number[]=[]
  private indices:number[]=[]
  private weights:number[]=[]
  private base:V=[0,0,0]
  private joint=-1
  private follower=0
  private blend?: (y:number)=>number
  private finishType?:Finish
  private current=finishes.rock
  // Positions are authored in a part's local coordinates, then translated
  // to the bind pose. Tunics, limbs and capes interpolate across the joint.
  attach(joint:number,offset:V=[0,0,0],follower=0,blend?: (y:number)=>number){
    this.joint=joint;this.base=offset;this.follower=follower;this.blend=blend
    this.finishType=undefined
  }
  finishAs(type?:Finish){this.finishType=type}
  private paint(color:Ink){
    const c=new Color(color)
    this.current=finishes[this.finishType??surface(color,c)]
    return c
  }
  private index(x:number,y:number,z:number,color:Color){
    this.c.push(color.r,color.g,color.b)
    this.glaze.push(this.current[0],this.current[1])
    if(this.joint>=0){
      const f=this.blend?Math.round(Math.min(1,Math.max(0,this.blend(y)))*255):0
      this.indices.push(this.joint,this.follower,0,0)
      this.weights.push(255-f,f,0,0)
    }
    return this.p.push(x+this.base[0],y+this.base[1],z+this.base[2])/3-1
  }
  private connect(start:number,n:number){
    for(let i=0;i<n;i++){
      const a=start+i,b=start+(i+1)%n
      this.faces.push(a,b,a+n,b,b+n,a+n)
    }
  }
  private cap(start:number,n:number,up:boolean){
    for(let i=1;i<n-1;i++)this.faces.push(start,start+i+(up?0:1),start+i+(up?1:0))
  }
  // Elliptical rings, from bottom to top. Off-center rows give blades,
  // swept robes, pauldrons, masks and cloaks their angular silhouettes.
  skin(rows:Layer[],color:Ink,n=8,angle=Math.PI/n){
    if(this.reduced){
      n=Math.min(n,5)
      if(rows.every(row=>Math.max(row[3],row[4])<.73))return
    }
    const c=this.paint(color)
    if(this.round&&!this.reduced&&n>=7&&this.current!==finishes.crystal&&rows.some(row=>Math.max(row[3],row[4])>1.15)){
      if(rows.length>2)rows=soften(rows)
      if(n<16)n*=2
    }
    const start=this.p.length/3
    rows.forEach(([x,y,z,w,d],j)=>{
      const shade=c.clone().multiplyScalar(.69+.31*j/(rows.length-1))
      for(let i=0;i<n;i++){
        const a=i*tau/n+angle
        this.relief(a,j/(rows.length-1))
        this.index(x+Math.sin(a)*w,y,z+Math.cos(a)*d,shade)
      }
      if(j)this.connect(start+(j-1)*n,n)
    })
    this.cap(start,n,false);this.cap(start+(rows.length-1)*n,n,true)
  }
  ring(x:number,y:number,z:number,r:number,h:number,col:Ink,n=8,top=r){
    this.skin([[x,y-h/2,z,r,r],[x,y+h/2,z,top,top]],col,n)
  }
  // An open hoop with an inner wall. A crown seen from above shows the hair
  // inside it, not a lid.
  band(x:number,y:number,z:number,r:number,h:number,col:Ink,n=10,top=r,wall=.72){
    if(this.reduced){this.ring(x,y,z,r,h,col,n,top);return}
    if(this.round)n=Math.max(n,20)
    const start=this.p.length/3,c=this.paint(col)
    const rows:[number,number][]=[[y-h/2,r-wall],[y-h/2,r],[y+h/2,top],[y+h/2,top-wall],[y-h/2,r-wall]]
    rows.forEach(([at,radius],j)=>{
      const shade=c.clone().multiplyScalar(j===1?.76:j===0||j===4?.5:1)
      for(let i=0;i<n;i++){
        const a=i*tau/n
        this.relief(a,j===2||j===3?1:0)
        this.index(x+Math.sin(a)*radius,at,z+Math.cos(a)*radius,shade)
      }
      if(j)this.connect(start+(j-1)*n,n)
    })
  }
  // Hanging cloth as a thin, two-sided shell. `at(u,v)` runs across the width
  // and down the length; `outward` is the local direction of its visible side.
  drape(at:(u:number,v:number)=>V,col:Ink,cols=14,rows=8,outward=-1){
    const c=this.paint(col)
    for(const face of [1,-1]){
      const start=this.p.length/3
      for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
        const u=i/cols,v=j/rows,[x,y,z]=at(u,v)
        // Folds that lie deeper are darker, even where no shadow map reaches.
        const deep=z-(at(Math.max(0,u-.05),v)[2]+at(Math.min(1,u+.05),v)[2])/2
        const shade=c.clone().multiplyScalar((face>0?1:.55)*(1.02-.2*v)*Math.min(1.2,Math.max(.62,1+outward*deep*2.4)))
        this.inlay?.push(Math.round(127*(2*u-1))+128,128,Math.round(255*(.1+.8*v)),255)
        this.index(x,y,z+(face>0?outward*.09:-outward*.09),shade)
      }
      for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
        const a=start+j*(cols+1)+i,b=a+1,d=a+cols+1,e=d+1
        if(face*outward<0)this.faces.push(a,b,d,b,e,d)
        else this.faces.push(a,d,b,b,d,e)
      }
    }
  }
  gem(x:number,y:number,z:number,w:number,h:number,d:number,col:Ink,n=6){
    this.skin([[x,y-h,z,.02,.02],[x,y,z,w,d],[x,y+h,z,.02,.02]],col,n,0)
  }
  stone(x:number,y:number,z:number,w:number,h:number,d:number,col:Ink,n=7){
    this.skin([[x,y-h,z,w*.53,d*.53],[x,y-.16*h,z,w,d],[x,y+.56*h,z,w*.86,d*.86],[x,y+h,z,w*.36,d*.36]],col,n)
  }
  shaft(a:V,b:V,r:number,end:number,col:Ink,n=5){
    if(this.reduced){
      if(Math.max(r,end)<.45)return
      n=Math.min(n,4)
    }else if(this.round&&n>4&&Math.max(r,end)>.6)n=Math.max(n,10)
    const d=new Vector3(...b).sub(new Vector3(...a)).normalize()
    const u=(Math.abs(d.y)>.93?new Vector3(0,0,1):new Vector3(0,1,0)).cross(d).normalize()
    const v=d.clone().cross(u)
    const start=this.p.length/3,c=this.paint(col)
    for(const j of [0,1]){
      const [x,y,z]=j?b:a
      const shade=j?c:c.clone().multiplyScalar(.82)
      for(let i=0;i<n;i++){
        const s=(j?end:r)*Math.cos(i*tau/n),t=(j?end:r)*Math.sin(i*tau/n)
        this.relief(i*tau/n,j)
        this.index(x+s*u.x+t*v.x,y+s*u.y+t*v.y,z+s*u.z+t*v.z,shade)
      }
    }
    this.connect(start,n);this.cap(start,n,false);this.cap(start+n,n,true)
  }
  tip(a:V,b:V,r:number,col:Ink,n=5){this.shaft(a,b,r,.015,col,n)}
  rod(a:V,b:V,r:number,col:Ink,n=5){this.shaft(a,b,r,r,col,n)}
  arc(x:number,y:number,z:number,r:number,thickness:number,col:Ink,from=0,to=tau,n=14){
    const point=(a:number):V=>[x+Math.cos(a)*r,y+Math.sin(a)*r,z]
    for(let i=0;i<n;i++)this.rod(point(from+(to-from)*i/n),point(from+(to-from)*(i+1)/n),thickness,col,4)
  }
  get vertexCount(){return this.p.length/3}
  finish(){
    const g=new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(this.p,3))
    g.setAttribute('color',new Float32BufferAttribute(this.c,3))
    g.setAttribute('glaze',new Uint8BufferAttribute(this.glaze,2,true))
    if(this.indices.length){
      g.setAttribute('skinIndex',new Uint8BufferAttribute(this.indices,4))
      g.setAttribute('skinWeight',new Uint8BufferAttribute(this.weights,4,true))
    }
    g.setIndex(this.faces)
    // Keep skin transforms indexed. The shader derives the crisp facet
    // normals from the final posed surface. Normals here bias shadow maps.
    g.computeVertexNormals();g.computeBoundingSphere()
    if(this.inlay){
      contact(this.p,g.getAttribute('normal').array as Float32Array,this.inlay)
      g.setAttribute('inlay',new Uint8BufferAttribute(this.inlay,4,true))
    }
    return g
  }
}
// Shared, mipmapped swatch. Channels carry a brushed finish, hammered hide,
// and woven thread density. Sample in bind space to keep it fixed to the
// suit while the joints move. No texture fetch on reduced graphics.
function patina(){
  const side=128,bytes=new Uint8Array(side*side*4)
  let seed=97
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)>>>8)/16777216
  for(let y=0;y<side;y++){
    const streak=rand()
    for(let x=0;x<side;x++){
      const p=(y*side+x)*4
      const line=(x+y)%8<3,hatch=(x-y+side)%8<3
      const grain=rand()
      bytes[p]=(streak*.58+grain*.42)*255
      bytes[p+1]=((Math.cos(tau*x/16)*Math.sin(tau*y/8)+1)*.21+.58*grain)*255
      bytes[p+2]=(line===hatch?90:204)+38*(grain-.5)
      // Interlocking diamonds and thin diagonal wirework. Filtering the
      // design in the mip chain prevents distant costumes from sparkling.
      const edge=(a:number)=>Math.abs((a+256)%32-16)
      const d=Math.abs(edge(x)+edge(y)-12)
      const knot=Math.min(edge(x-y),edge(x+y))
      bytes[p+3]=d<1.6?244:d<3.5?24:knot<2?208:knot<4?55:122
    }
  }
  const map=new DataTexture(bytes,side,side)
  map.wrapS=map.wrapT=RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=LinearMipmapLinearFilter
  map.magFilter=LinearFilter
  map.needsUpdate=true
  return map
}
let sharedPatina:DataTexture|undefined
let enamelUsers=0

// Indirect skylight in world space. Unlike a view-fixed matcap, the reflection
// rolls over a rotating weapon and stays put during an orthographic pan.
const detailShader=`
  #include <normal_fragment_begin>
  vec3 eye=isOrthographic?vec3(0.,0.,1.):normalize(vViewPosition);
  vec3 rawFace=cross(dFdx(vViewPosition),dFdy(vViewPosition));
  vec3 facet=rawFace*inversesqrt(max(dot(rawFace,rawFace),1e-12));
  vec4 wear=texture2D(wearMap,vFabric);
  vec2 ringXY=(vInlay.xy*255.-128.)/127.;
  float radius2=dot(ringXY,ringXY);
  float axial=min(vInlay.z,1.-vInlay.z);
  float width=fwidth(vInlay.z);
  float capWidth=fwidth(radius2);
  float seam=(1.-smoothstep(.014,.063+width,axial))*(1.-smoothstep(.13,.46,width));
  float rim=smoothstep(.75-capWidth,.94+capWidth,radius2)*(1.-smoothstep(.4,1.6,capWidth));
  float bevel=rim*seam;
  float recessed=(1.-smoothstep(.015,.055+width,abs(axial-.09)))*(1.-smoothstep(.045,.22,width));

  // Glaze uses discrete pairs per primitive. Classify before adding wear.
  float hide=1.-step(.004,abs(roughnessFactor-176./255.));
  float skin=1.-step(.002,abs(roughnessFactor-161./255.));
  float cloth=step(.84,roughnessFactor);
  float gem=1.-step(.22,roughnessFactor);
  float metal=smoothstep(.29,.51,metalnessFactor);
  float stone=1.-step(.004,abs(roughnessFactor-189./255.));
  float wood=1.-step(.002,abs(roughnessFactor-162./255.));
  float mail=1.-step(.002,abs(roughnessFactor-94./255.));
  float layer=metal>.5?mail:(cloth>.5?2.:(hide>.5?3.:(wood>.5?4.:(skin>.5?6.:(gem>.5?7.:5.)))));
  float accessibility=vInlay.w;
  vec3 baseColor=diffuseColor.rgb;

  // Keep the cap flat and blend its bevel into the smooth wall. The detail
  // attenuates once the whole edge is smaller than a fragment.
  float hard=mix(.12,.5,metal)+.24*stone+.55*gem-.17*skin;
  float cap=seam*(1.-rim);
  normal=normalize(mix(normal,facet,mix(hard,.96,cap)*(1.-.54*bevel)));
  // Bind-space textile and plate normals move with the deformed limbs.
  float density=mix(.092,.064,stone)+.026*hide;
  vec2 pattern=surfaceDetail(normal,-vViewPosition,vRest*density,layer,.84-.47*skin);
  float grain=mix(mix(wear.g,wear.b,cloth),wear.r,metal)-.5;
  float carve=(wear.a-.5)*(metal+cloth*.78+stone*.37);
  float emboss=grain*(.6-.52*skin)+carve*.5;
  vec2 slope=vec2(dFdx(emboss),dFdy(emboss));
  normal=normalize(normal+vec3(slope,0.)*(.079-.043*skin));
  roughnessFactor=clamp(roughnessFactor+.26*pattern.y+.09*grain-.05*carve-.052*bevel,.18,.98);

  // A narrow dark channel beneath bright rolled edges, hammered leather
  // and jacquard thread share the same mip-filtered swatch.
  float etch=metal+cloth*.74+hide*.42;
  float surface=1.+pattern.x*(.91-.6*skin)+grain*(.22-.15*skin)+carve*.19+etch*(.26*bevel-.47*recessed);
  // Stagger mortar joints on stone drum sections. Derivatives of the
  // continuous coordinate fade joints out before they undersample.
  vec2 blocks=vFabric*vec2(1.34,3.);
  float pixel=max(fwidth(blocks.x),fwidth(blocks.y));
  blocks.x+=.5*mod(floor(blocks.y),2.);
  vec2 cell=abs(fract(blocks)-.5);
  float joint=smoothstep(.45-.32*pixel,.49+.4*pixel,max(cell.x,cell.y));
  surface*=1.-.41*joint*stone*(1.-smoothstep(.08,.47,pixel));
  diffuseColor.rgb*=surface*(.57+.43*accessibility);
  diffuseColor.rgb+=skin*vec3(.035,.006,.004);
  vec3 mirrored=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
  float fresnel=pow(1.-clamp(dot(normal,eye),0.,1.),3.);
  vec3 sky=mix(vec3(.04,.015,.035),vec3(.57,.75,.97),smoothstep(-.19,.48,mirrored.y));
  float sunband=1.-smoothstep(.012,.075+roughnessFactor*.21,abs(mirrored.y-.13));
  vec3 specTint=mix(baseColor,vec3(.92,.96,1.),.23);
  vec3 glint=specTint*metal*(sky*.46+sunband*.56+bevel*.26);
  float mantle=(.07+.56*cloth+.18*hide);
  vec3 fuzz=mix(vec3(.32,.41,.54),baseColor+.16,cloth)*mantle*fresnel;
  totalEmissiveRadiance+=accessibility*(glint+fuzz+vec3(.09,.11,.17)*fresnel);

  // Reflections over an interior lattice shift with the camera. Mipmaps
  // resolve the fine cuts to a stable team-coloured core at match distance.
  float inner=texture2D(wearMap,vFabric*.47+mirrored.xz*.17).a+.56*pattern.x;
  float caustic=inner*inner*.72+.49*sunband+.32*rim+.44*fresnel;
  diffuseColor.rgb*=mix(1.,.22+.29*caustic,gem);
  totalEmissiveRadiance+=gem*(baseColor*(.28+.57*caustic)+.24*caustic*caustic);
`

export function enamel(detail=false){
  const mat=new MeshStandardMaterial({vertexColors:true,flatShading:!detail})
  const library=detail?useSurfaces(mat):undefined
  const swatch=detail?(sharedPatina??=patina()):undefined
  if(swatch){
    enamelUsers++
    const release=()=>{
      mat.removeEventListener('dispose',release)
      if(--enamelUsers===0){swatch.dispose();sharedPatina=undefined}
    }
    mat.addEventListener('dispose',release)
  }
  mat.customProgramCacheKey=()=>detail?'arena-inlay':'arena-enamel'
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec2 glaze; varying vec2 vGlaze;\n'+shader.vertexShader.replace(
      '#include <color_vertex>','#include <color_vertex>\nvGlaze=glaze;')
    shader.fragmentShader='varying vec2 vGlaze;\n'+shader.fragmentShader
      .replace('#include <metalnessmap_fragment>','float metalnessFactor=vGlaze.x;')
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=vGlaze.y;')
      .replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\nfloat peak = max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b));\ntotalEmissiveRadiance += diffuseColor.rgb * (0.085 + 0.5 * smoothstep(1.025,1.42,peak));')
    if(!swatch||!library)return
    shader.uniforms.reliefLayers=library
    shader.uniforms.wearMap={value:swatch}
    const varying='varying vec3 vRest; varying vec2 vFabric; varying vec4 vInlay;\n'
    shader.vertexShader=varying+'attribute vec4 inlay;\n'+shader.vertexShader.replace('vGlaze=glaze;',
      'vGlaze=glaze; vRest=position; vInlay=inlay; vFabric=(position.xy+position.z*vec2(.65,-.35*step(.002,abs(glaze.y-189./255.))))*.122;')
    shader.fragmentShader=varying+surfaceFunctions+'uniform sampler2D wearMap;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_begin>',detailShader)
      .replace('#include <aomap_fragment>',`
        #include <aomap_fragment>
        reflectedLight.indirectDiffuse*=accessibility;
        reflectedLight.indirectSpecular*=accessibility;
      `)
  }
  return mat
}
