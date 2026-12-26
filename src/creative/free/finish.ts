import {
  Color,DataTexture,LinearFilter,LinearMipmapLinearFilter,MeshStandardMaterial,
  RepeatWrapping,RGFormat,Vector3,type DirectionalLight,
} from 'three'
import {random} from '../../game3d/sculpt'

// Quantize the shadow focus in the sun's right/up basis, not world X/Z.
// Panning by less than one texel then leaves the shadow map stationary.
const sun=new Vector3(-.7,1.4,.55)
const sideways=new Vector3(sun.z,0,-sun.x).normalize()
const vertical=new Vector3().crossVectors(sun,sideways).normalize()
export function aimSun(key:DirectionalLight,target:Vector3,extent:number){
  const focus=key.target.position.copy(target)
  const pitch=2*extent/key.shadow.mapSize.x
  for(const axis of [sideways,vertical]){
    const n=target.dot(axis)
    focus.addScaledVector(axis,Math.round(n/pitch)*pitch-n)
  }
  key.position.copy(focus).addScaledVector(sun,extent)
}

// Pigment and grain for large unpainted faces. Two channels and mipmaps
// keep this under 44 KiB per active renderer. No texture is made on Low,
// Medium or in a gallery. Uploaded artwork retains its own detail.
export function grainTexture(){
  const size=128,bytes=new Uint8Array(size*size*2),rng=random(4305)
  const noise=Float32Array.from({length:size*size},rng)
  const at=(x:number,y:number)=>noise[(y%size)*size+x%size]
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*2
    bytes[i]=255*at(x,y)
    bytes[i+1]=255*(at(x,y)+at(x+1,y)+at(x,y+1)+at(x+1,y+1))/4
  }
  const texture=new DataTexture(bytes,size,size,RGFormat)
  texture.generateMipmaps=true
  texture.minFilter=LinearMipmapLinearFilter
  texture.magFilter=LinearFilter
  texture.anisotropy=2
  texture.wrapS=texture.wrapT=RepeatWrapping
  texture.needsUpdate=true
  return texture
}

// Instanced physical shading for authored primitives. All instances retain
// their own colour, dimensions and draw batch. The reflected horizon uses
// the current scene's palette without a cube map update for moving cameras.
export function finishMaterials(){
  const horizon={value:new Color(0xa6cbea)}
  let grain:DataTexture|undefined
  function paint(box:boolean,texture:boolean){
    const material=new MeshStandardMaterial({roughness:texture?.71:.49,metalness:texture?.035:.08})
    material.customProgramCacheKey=()=>'jotcade-coated-'+Number(box)+'-'+Number(texture)
    material.onBeforeCompile=shader=>{
      shader.uniforms.jcHorizon=horizon
      if(box){
        if(!texture)shader.uniforms.jcGrain={value:grain??=grainTexture()}
        shader.vertexShader='varying vec4 jcSpan;\n'+shader.vertexShader.replace('#include <uv_vertex>',`
          #include <uv_vertex>
          vec3 scale3=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
          vec2 span=abs(normal.x)>.5?scale3.zy:(abs(normal.y)>.5?scale3.xz:scale3.xy);
          jcSpan=vec4(uv,span);
          #ifdef USE_MAP
            vMapUv*=span*.32;
          #endif
        `)
        shader.fragmentShader='varying vec4 jcSpan; uniform sampler2D jcGrain;\n'+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
          #include <normal_fragment_maps>
          // A small chamfer in object metres, independent of instance scale.
          vec2 dim=max(jcSpan.zw,vec2(.00001));
          vec2 edgeDistance=(.5-abs(jcSpan.xy-.5))*dim;
          float radius=min(.046,min(dim.x,dim.y)*.12);
          float falloff=clamp(1.-min(edgeDistance.x,edgeDistance.y)/radius,0.,1.);
          float height=-.54*radius*falloff*falloff;
          #ifdef USE_MAP
            height+=.009*dot(diffuseColor.rgb,vec3(.21,.71,.08));
          #else
            // Keep tiny props and markings smooth. Large untextured floors
            // and walls get fine roughness variation in local world units.
            vec2 grain=texture2D(jcGrain,jcSpan.xy*dim*.24).rg-.5;
            float broad=smoothstep(1.25,2.3,min(dim.x,dim.y));
            diffuseColor.rgb*=1.+broad*dot(grain,vec2(.27,.22));
            roughnessFactor+=broad*(.21-.14*grain.y);
            height+=broad*.008*grain.y;
          #endif
          vec3 dx=-dFdx(vViewPosition),dy=-dFdy(vViewPosition);
          vec3 slope=cross(dy,normal)*dFdx(height)+cross(normal,dx)*dFdy(height);
          float area=max(.00000001,length(cross(dx,dy)));
          normal=normalize(normal-slope/area);
        `)
      }
      shader.fragmentShader='uniform vec3 jcHorizon;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 eye=normalize(vViewPosition);
        vec3 r=(vec4(reflect(-eye,normal),0.)*viewMatrix).xyz;
        float grazing=pow(1.-clamp(dot(normal,eye),0.,1.),4.);
        vec3 env=mix(vec3(.045,.048,.09),jcHorizon,smoothstep(-.25,.32,r.y));
        outgoingLight+=env*(.033+.27*grazing)*(1.-.72*roughnessFactor);
        #include <opaque_fragment>
      `)
    }
    return material
  }
  const box=paint(true,false),surface=paint(true,true),round=paint(false,false)
  return {horizon,box,surface,round,dispose(){grain?.dispose();box.dispose();surface.dispose();round.dispose()}}
}
