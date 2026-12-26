import {BufferAttribute, BufferGeometry, DataTexture, DoubleSide, LinearFilter, ShaderMaterial} from 'three'
import {atlasSide, type Atlas, type ModelPiece} from '../modelSpec'

function map(data:string){
  const value=new DataTexture(Uint8Array.from(atob(data),c=>c.charCodeAt(0)),atlasSide,atlasSide)
  value.magFilter=value.minFilter=LinearFilter
  value.needsUpdate=true
  return value
}

// glTF metal / roughness factors remain distinct per triangle even after the
// draw-call merger. Two analytic studio lights and a sky term keep materials
// usable in the FPS and arcade renderers, which do not install Three lights.
export function importedSurface(g:BufferGeometry,parts:ModelPiece[],atlas?:Atlas){
  const tiled=atlas&&parts.some(p=>p.tex)
  const coords=tiled?new BufferAttribute(new Float32Array(g.attributes.position.count*3),3):null
  const base=tiled&&atlas?map(atlas.base):null,mask=tiled&&atlas?map(atlas.mask):null
  const attr=new BufferAttribute(new Float32Array(g.attributes.position.count*2),2)
  const emissive=new BufferAttribute(new Float32Array(g.attributes.position.count*3),3)
  let i=0
  for(const part of parts){
    const [metal,rough,r,green,b]=part.surface??[0,.8,0,0,0]
    for(let j=0;j<part.vertices!.length;j+=3){
      const uv=part.tex,at=j/3*2+1
      coords?.setXYZ(i,uv?.[at]??0,uv?.[at+1]??0,uv?.[0]??-1)
      attr.setXY(i,metal,rough);emissive.setXYZ(i++,r,green,b)
    }
  }
  g.setAttribute('surface',attr)
  g.setAttribute('emission',emissive)
  if(coords)g.setAttribute('atlasCoord',coords)
  const mat=new ShaderMaterial({side:DoubleSide,
    defines:tiled?{TILED:1}: {},
    uniforms:{base:{value:base},mask:{value:mask},columns:{value:atlas?.columns??1},edge:{value:atlasSide}},
    vertexShader:`
    #ifdef TILED
      attribute vec3 atlasCoord;
      varying vec3 uvTile;
    #endif
    attribute vec3 color,emission;
    attribute vec2 surface;
    varying vec3 pigment,glow,n,v;
    varying vec2 factors;
    void main(){
      mat4 world=modelMatrix;
      #ifdef USE_INSTANCING
        world=world*instanceMatrix;
      #endif
      vec4 p=world*vec4(position,1.);
      v=cameraPosition-p.xyz;
      mat3 rot=mat3(world);
      n=normalize(rot*(normal/max(vec3(1e-9),vec3(dot(rot[0],rot[0]),dot(rot[1],rot[1]),dot(rot[2],rot[2])))));
      pigment=color;glow=emission;factors=surface;
      #ifdef TILED
        uvTile=atlasCoord;
      #endif
      gl_Position=projectionMatrix*viewMatrix*p;
    }
  `,fragmentShader:`
    varying vec3 pigment,glow,n,v;
    varying vec2 factors;
    #ifdef TILED
      varying vec3 uvTile;
      uniform sampler2D base,mask;
      uniform float columns,edge;
    #endif
    vec2 finish;
    vec3 albedo;
    float sat(float x){return clamp(x,0.,1.);}
    // Energy-conserving Cook–Torrance BRDF with GGX, Schlick-GGX and Fresnel.
    vec3 key(vec3 N,vec3 V,vec3 L,vec3 f0){
      vec3 H=normalize(L+V);
      float nl=sat(dot(N,L)),nv=max(.001,dot(N,V)),nh=sat(dot(N,H));
      float r=max(.12,finish.y);
      float a2=r*r*r*r,den=nh*nh*(a2-1.)+1.;
      float D=a2/(3.14159*den*den);
      float k=(r+1.)*(r+1.)*.125;
      float G=nl/(nl*(1.-k)+k)*nv/(nv*(1.-k)+k);
      vec3 F=f0+(1.-f0)*pow(1.-sat(dot(V,H)),5.);
      vec3 spec=D*F*G/max(.0001,4.*nl*nv);
      vec3 diffuse=(1.-F)*(1.-finish.x)*albedo/3.14159;
      return (diffuse+spec)*nl;
    }
    void main(){
      vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.);
      vec3 V=normalize(v);
      finish=factors;albedo=pigment;
      #ifdef TILED
        vec3 a=dFdx(-v),b=dFdy(-v);
        vec2 u=dFdx(uvTile.xy),w=dFdy(uvTile.xy);
        if(uvTile.z>=0.){
          float tile=floor(uvTile.z+.5);
          vec2 cell=vec2(mod(tile,columns),floor(tile/columns));
          float margin=.5*columns/edge;
          vec2 uv=(cell+mix(vec2(margin),vec2(1.-margin),fract(uvTile.xy)))/columns;
          vec4 c=texture2D(base,uv),m=texture2D(mask,uv);
          albedo*=mix(c.rgb/12.92,pow((c.rgb+.055)/1.055,vec3(2.4)),step(.04045,c.rgb));
          finish*=vec2(c.a,m.a);
          vec3 dp=cross(b,N),dq=cross(N,a);
          vec3 T=dp*u.x+dq*w.x,B=dp*u.y+dq*w.y;
          float scale=inversesqrt(max(1e-12,max(dot(T,T),dot(B,B))));
          vec3 delta=m.rgb*2.-1.;
          N=normalize((T*delta.x+B*delta.y)*scale+N*max(.01,delta.z));
        }
      #endif
      vec3 f0=mix(vec3(.04),albedo,finish.x);
      vec3 lit=key(N,V,normalize(vec3(.38,.84,.56)),f0)*vec3(3.3,3.05,2.84);
      lit+=key(N,V,normalize(vec3(-.75,.3,-.61)),f0)*vec3(1.31,1.9,2.7);
      // A procedural studio environment avoids reflection probes per actor.
      // Broaden the horizon band at higher roughness and lift grazing edges.
      vec3 R=reflect(-V,N);
      vec3 sky=mix(vec3(.14,.11,.18),vec3(.68,.77,1.),.5+.5*R.y);
      float horizon=1.-smoothstep(.0,.06+.5*finish.y,abs(R.y-.08));
      sky+=vec3(.73,.82,1.)*horizon*pow(1.-finish.y,2.);
      vec3 fresnel=f0+(max(vec3(1.-finish.y),f0)-f0)*pow(1.-sat(dot(N,V)),5.);
      lit+=.27*albedo*(1.-finish.x)+sky*fresnel*(1.-.55*finish.y)+glow;
      gl_FragColor=vec4(lit,1.);
      #include <colorspace_fragment>
    }`})
  mat.name='Jotcade metal roughness'
  g.addEventListener('dispose',()=>{base?.dispose();mask?.dispose();mat.dispose()})
  return mat
}
