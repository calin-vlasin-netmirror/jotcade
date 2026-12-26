import {
  DataTexture,LinearFilter,RedFormat,RepeatWrapping,Vector2,type Color,type MeshBasicMaterial,
} from 'three'
import {random} from '../../game3d/sculpt'

// One small, seamless plate of wind-swept cloud texture. Bake octave noise
// once instead of recomputing it per fragment or painting full-frame canvases.
const size=128
let baked:Uint8Array|undefined
export function cloudTexture(){
  if(!baked){
    const rng=random(5123)
    const field=new Float32Array(size*size)
    for(let octave=0;octave<5;octave++){
      const n=4<<octave,weight=.55*.53**octave
      const grid=Float32Array.from({length:n*n},rng)
      const read=(x:number,y:number)=>grid[(y%n)*n+x%n]
      for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const u=x*n/size,v=y*n/size
        const i=Math.floor(u),j=Math.floor(v)
        const f=u-i,g=v-j,s=f*f*(3-2*f),t=g*g*(3-2*g)
        const a=read(i,j)*(1-s)+read(i+1,j)*s
        const b=read(i,j+1)*(1-s)+read(i+1,j+1)*s
        field[y*size+x]+=(a*(1-t)+b*t)*weight
      }
    }
    baked=Uint8Array.from(field,v=>Math.min(255,v*230))
  }
  const texture=new DataTexture(baked,size,size,RedFormat)
  texture.magFilter=texture.minFilter=LinearFilter
  texture.wrapS=texture.wrapT=RepeatWrapping
  texture.needsUpdate=true
  return texture
}

// Paint only authored, untextured gradient skies. Maintain a single sky draw
// and leave artwork, the environment generator and flat clears in control.
export function skyLight(material:MeshBasicMaterial){
  const map={value:null as DataTexture|null}
  const atmosphere={value:new Vector2()}
  material.customProgramCacheKey=()=>'creative-sky-v1'
  material.onBeforeCompile=shader=>{
    shader.uniforms.jcCirrus=map
    shader.uniforms.jcAtmosphere=atmosphere
    shader.vertexShader='varying vec2 jcScreen;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      jcScreen=uv;
    `)
    shader.fragmentShader=`
      varying vec2 jcScreen;
      uniform vec2 jcAtmosphere;
      uniform sampler2D jcCirrus;
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      if(jcAtmosphere.x>0.){
        vec2 p=jcScreen-.5;
        vec2 sky=vec2(p.x*.79+jcAtmosphere.y, p.y*1.95+.15*p.x);
        float pattern=texture2D(jcCirrus,sky).r;
        float hazy=smoothstep(.45,.79,pattern)*smoothstep(.35,.75,jcScreen.y);
        float light=max(.0,1.-dot(p*vec2(1.3,2.),p*vec2(1.3,2.)));
        vec3 tint=mix(outgoingLight,vec3(1.,.94,.91),.47);
        outgoingLight*=1.+jcAtmosphere.x*(.08*light-.3*dot(p,p));
        outgoingLight=mix(outgoingLight,tint,jcAtmosphere.x*.68*hazy);
      }
      #include <opaque_fragment>
    `)
  }
  return {
    update(enabled:boolean,top:Color,bottom:Color,seconds:number){
      // Dark gradients receive very little added light. A near-black space
      // background should never look like a bright overcast sky.
      const amount=enabled?Math.min(1,Math.max(top.r,top.g,top.b,bottom.r,bottom.g,bottom.b)*2):0
      if(amount&&!map.value)map.value=cloudTexture()
      atmosphere.value.set(amount,seconds*.003)
    },
    dispose(){map.value?.dispose()},
  }
}
