import {paletteOutput} from './detail'
import {useSurfaces} from '../graphics/surfaceLibrary'
import {paletteCoords,paletteRelief} from '../graphics/surfaceShader'
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial, Vector3, type Texture } from 'three'
import type { StageEnvironment } from './environment'

export type Point=[number,number,number]
export const turn=2*Math.PI
export const rgb=(n:number)=>new Vector3((n>>16)/255,((n>>8)&255)/255,(n&255)/255)
export function mix(a:number,b:number,t:number){
  const channel=(n:number)=>Math.round(((a>>n)&255)*(1-t)+((b>>n)&255)*t)
  return channel(16)*65536+channel(8)*256+channel(0)
}
export function random(seed:number){
  let n=seed|0
  return ()=>{n=(Math.imul(n,1664525)+1013904223)|0;return (n>>>0)/4294967296}
}

// Keep all surfaces of each rigid part in one draw. Faceted normals, base
// colours and self-lit details share a palette shader across the entire scene.
// Palette values below are already display colours.
const lighting={
  // key and shadow colours, elevation of key light
  day:      [0xfff7e1,0xb5d6ff,.95],
  dawn:     [0xffc88c,0xca89ec,.43],
  sunset:   [0xffaa72,0xb468e2,.33],
  moonlight:[0xa2cbff,0x977cff,.81],
  overcast: [0xcbd8ee,0x848fbb,1.25],
}
function lightUniforms(env:StageEnvironment){
  const [light,shadow,height]=lighting[env.lighting]
  const fog=env.weather==='fog'?.011*env.intensity:env.weather==='sand'?.005*env.intensity:0
  return {
    sunlight:{value:rgb(light)},ambient:{value:rgb(shadow)},height:{value:height},
    falloff:{value:.007+env.mist*.007+fog},groundFog:{value:Math.min(1,env.mist*.25+fog*26)},
  }
}
export function surfaceShader(atmosphere:number,cartoon:boolean,deck?:Texture,env?:StageEnvironment){
  const mat=new ShaderMaterial({
    side:DoubleSide,
    defines:{...(deck && {DECK_MAP:1}),...(env && {CLIMATE:1})},
    uniforms:{reliefLayers:{value:null},detail:{value:0},mist:{value:rgb(atmosphere)},toon:{value:Number(cartoon)},time:{value:0},deck:{value:deck},
      ...(env && lightUniforms(env))},
    vertexShader:`
      ${paletteCoords}
      attribute vec4 paint;
      uniform vec3 mist;
      uniform float toon, time;
      #ifdef CLIMATE
        uniform vec3 sunlight,ambient;
        uniform float height,falloff,groundFog;
      #endif
      varying vec3 tint,toEye;
      varying vec4 surface;
      #ifdef DECK_MAP
        varying vec3 tile;
      #endif
      void main(){
        restPoint=surfaceCoordinates(position*.77,paint.rgb);
        vec3 wp=(modelMatrix*vec4(position,1.)).xyz;
        // Inverse transpose handles non-uniform scales on authored objects.
        vec3 n=normalize((vec4(normalMatrix*normal,0.)*viewMatrix).xyz);
        vec3 eye=cameraPosition-wp;
        float d=length(eye);
        #ifdef CLIMATE
          float key=clamp(dot(n,normalize(vec3(-.32,height,-.64)))*.78+.31,0.,1.);
        #else
          float key=clamp(dot(n,normalize(vec3(-.32,.95,-.64)))*.78+.31,0.,1.);
        #endif
        key=mix(key,floor(3.*key+.5)/3.,toon);
        float edge=pow(1.-min(1.,abs(dot(n,normalize(eye)))),3.);
        float rim=clamp(dot(n,normalize(vec3(.68,.32,.6))),0.,1.);
        vec3 lit=paint.rgb*mix(vec3(.32,.31,.61),vec3(1.08,1.05,1.05),key);
        lit+=vec3(.053,.051,.152)*(1.-key)+rim*vec3(.04,.11,.15);
        lit+=edge*vec3(.09,.24,.32)*clamp(n.y+.44,0.,1.);
        #ifdef CLIMATE
          lit*=mix(ambient,sunlight,key)*.88+.21;
          lit+=rim*sunlight*.108;
        #endif
        tint=mix(lit,paint.rgb,clamp(paint.a,0.,1.));
        if(paint.a>1.5){
          float cascade=sin(wp.y*2.7+wp.z*5.+time*7.);
          tint+=.08*cascade+.14*pow(max(0.,cascade),6.);
        }
        #ifdef CLIMATE
          float haze=1.-exp(-max(0.,d-10.)*falloff);
        #else
          float haze=1.-exp(-max(0.,d-11.)*.014);
        #endif
        #ifdef DECK_MAP
          // Project in platform-local metres. A moving platform carries its
          // texture with it, while emissive trim and props keep their paint.
          float cover=step(.98,normal.y)*step(abs(position.y),.03)*(1.-step(.5,paint.a));
          tile=vec3(position.xz*.36,cover*(1.-haze)*.86);
        #endif
        float depth=clamp((eye.y-6.)*.045,0.,1.);
        toEye=eye;
        surface=vec4(n,(1.-haze)*(1.-clamp(paint.a,0.,1.)));
        #ifdef CLIMATE
          // Confine dense mist to the valley below the nearest landings.
          float bank=groundFog*smoothstep(5.,15.,eye.y)*(.87+.13*sin(wp.z*.39+wp.x*.24+time*.53));
          tint=mix(tint,mist+sunlight*.13*bank,clamp(haze+bank,0.,.93)*(1.-.65*min(1.,paint.a)));
        #else
          tint=mix(tint,mist+vec3(.04,.26,.28)*depth,
            clamp(haze+depth*.6,0.,.92)*(1.-.74*min(1.,paint.a)));
        #endif
        gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
      }`,
    fragmentShader:`
      ${paletteRelief}
      varying vec3 tint,toEye;
      varying vec4 surface;
      uniform float detail,toon;
      #ifdef CLIMATE
        uniform vec3 sunlight;
        uniform float height;
      #endif
      #ifdef DECK_MAP
        uniform sampler2D deck;
        varying vec3 tile;
      #endif
      void main(){
        vec3 col=tint;
        #ifdef DECK_MAP
          col=mix(tint,texture2D(deck,tile.xy).rgb,tile.z);
        #endif
        if(detail>.5&&surface.a>.001){
          vec3 n=normalize(surface.xyz);
          vec3 v=normalize(toEye);
          if(dot(v,n)<0.)n=-n;
          #ifdef CLIMATE
            vec3 source=normalize(vec3(-.32,height,-.64));
            vec3 light=sunlight;
          #else
            vec3 source=normalize(vec3(-.32,.95,-.64));
            vec3 light=vec3(1.,.95,.85);
          #endif
          detailPaint(col,n,-toEye,surface.a*(1.-.58*toon));
          vec3 r=reflect(-v,n);
          // Keep glancing highlights on the illuminated edge of each facet.
          float fresnel=pow(1.-clamp(dot(v,n),0.,1.),4.);
          float shine=pow(max(0.,dot(r,source)),26.)*smoothstep(-.05,.4,dot(n,source));
          float band=1.-smoothstep(.04,.39,abs(r.y-.22));
          vec3 sky=mix(vec3(.20,.22,.35),vec3(.54,.78,1.),smoothstep(-.41,.56,r.y));
          col+=surface.a*(1.-.57*toon)*(light*shine*.24+sky*(.028+.13*fresnel)*(.31+.83*band));
        }
        gl_FragColor=vec4(col,1.);
        ${paletteOutput}
      }`,
  })
  let surfaces:ReturnType<typeof useSurfaces>|undefined
  mat.onBeforeRender=()=>{
    if(mat.uniforms.detail.value>.5){
      surfaces??=useSurfaces(mat)
      mat.uniforms.reliefLayers.value=surfaces.value
    }
  }
  return mat
}

export class Sculpt {
  private vertices:number[]=[]
  private colors:number[]=[]
  tri(a:Point,b:Point,c:Point,color:number,light=0,atA=color){
    this.vertices.push(...a,...b,...c)
    const r=(color>>16)/255,g=((color>>8)&255)/255,h=(color&255)/255
    this.colors.push((atA>>16)/255,((atA>>8)&255)/255,(atA&255)/255,light,r,g,h,light,r,g,h,light)
  }
  quad(a:Point,b:Point,c:Point,d:Point,color:number,light=0){
    this.tri(a,b,c,color,light)
    this.tri(a,c,d,color,light)
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,color:number,light=0){
    const x0=x-w/2,x1=x+w/2,y0=y-h/2,y1=y+h/2,z0=z-d/2,z1=z+d/2
    const a:Point=[x0,y0,z0],b:Point=[x0,y0,z1],c:Point=[x1,y0,z1],e:Point=[x1,y0,z0]
    const f:Point=[x0,y1,z0],g:Point=[x0,y1,z1],i:Point=[x1,y1,z1],j:Point=[x1,y1,z0]
    this.quad(f,g,i,j,color,light)
    this.quad(a,e,c,b,color,light)
    this.quad(a,b,g,f,color,light)
    this.quad(c,e,j,i,color,light)
    this.quad(b,c,i,g,color,light)
    this.quad(e,a,f,j,color,light)
  }
  // A stack of elliptical rings, with optional centre offsets and a
  // per-ring material for stripes, seams, bevels and painted hems.
  rings(x:number,y:number,z:number,steps:number,rows:[number,number,number,number,number?,number?,number?][],phase=0){
    let lower:Point[]|undefined
    for(const [height,rx,rz,color,light=0,dx=0,dz=0] of rows){
      const top:Point[]=[]
      for(let i=0;i<steps;i++){
        const a=phase+i*turn/steps
        top.push([x+dx+Math.cos(a)*rx,y+height,z+dz+Math.sin(a)*rz])
      }
      if(lower){
        for(let i=0;i<steps;i++){
          const n=(i+1)%steps
          if(rx || rz)this.tri(lower[i],top[i],top[n],color,light)
          if(lower[i][0]!==lower[n][0] || lower[i][2]!==lower[n][2])
            this.tri(lower[i],top[n],lower[n],color,light)
        }
      }
      lower=top
    }
  }
  ball(x:number,y:number,z:number,w:number,h:number,d:number,color:number,n=8,light=0){
    this.rings(x,y,z,n,[[-h,0,0,color],[-h*.61,w*.79,d*.79,color,light],[0,w,d,color,light],
      [h*.61,w*.79,d*.79,color,light],[h,0,0,color,light]])
  }
  cone(x:number,y:number,z:number,r:number,top:number,h:number,color:number,n=7,light=0){
    this.rings(x,y,z,n,[[0,0,0,color],[0,r,r,color,light],[h,top,top,color,light],[h,0,0,color,light]])
  }
  beam(a:Point,b:Point,r:number,s:number,color:number,n=6,light=0){
    const axis=new Vector3().fromArray(b).sub(new Vector3().fromArray(a)).normalize()
    const u=new Vector3().crossVectors(axis,Math.abs(axis.y)>.9?new Vector3(0,0,1):new Vector3(0,1,0)).normalize()
    const v=u.clone().cross(axis)
    const pt=(p:Point,t:number,R:number):Point=>{
      const c=Math.cos(t)*R,j=Math.sin(t)*R
      return [p[0]+c*u.x+j*v.x,p[1]+c*u.y+j*v.y,p[2]+c*u.z+j*v.z]
    }
    let A=pt(a,0,r),B=pt(b,0,s)
    for(let i=1;i<=n;i++){
      const t=turn*i/n,C=pt(b,t,s),D=pt(a,t,r)
      if(s){this.tri(A,B,C,color,light);this.tri(b,C,B,color,light)}
      if(r){this.tri(A,C,D,color,light);this.tri(a,A,D,color,light)}
      A=D
      B=C
    }
  }
  star(x:number,y:number,z:number,r:number,color:number,light=1,points=5){
    const edge=(i:number):Point=>{
      const a=Math.PI*i/points,t=i%2?r*.47:r
      return [x,y+Math.cos(a)*t,z+Math.sin(a)*t]
    }
    for(let i=0;i<2*points;i++)this.tri([x,y,z],edge(i),edge(i+1),color,light)
  }
  mesh(material:ShaderMaterial){
    const g=new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(this.vertices,3))
    g.setAttribute('paint',new Float32BufferAttribute(this.colors,4))
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return new Mesh(g,material)
  }
}
