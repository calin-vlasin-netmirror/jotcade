import {MeshStandardMaterial,type DataArrayTexture} from 'three'
import {useSurfaces} from './surfaceLibrary'
import {paletteCoords,paletteRelief} from './surfaceShader'

// A prompt-authored part keeps its baked palette and self-lit trim. Its
// coordinate source stays in the rest pose even for CPU-deformed imports.
export function paintedSurface(){
  const material=new MeshStandardMaterial({vertexColors:true,roughness:.58,metalness:.22})
  let maps:ReturnType<typeof useSurfaces>|undefined
  const detail={value:0},relief={value:null as DataArrayTexture|null}
  const enable=(show:boolean)=>{detail.value=Number(show)}
  material.onBeforeRender=()=>{
    if(detail.value){
      maps??=useSurfaces(material)
      relief.value=maps.value
    }
  }
  material.customProgramCacheKey=()=>'jotcade-painted-surfaces-1'
  material.onBeforeCompile=shader=>{
    shader.uniforms.reliefLayers=relief
    shader.uniforms.paintDetail=detail
    shader.vertexShader=paletteCoords+'attribute vec4 paint; attribute vec3 bindPoint; varying float glow;\n'+shader.vertexShader
      .replace('#include <color_vertex>',`#include <color_vertex>
        glow=paint.a;
        restPoint=surfaceCoordinates(bindPoint*3.8,paint.rgb);
      `)
    shader.fragmentShader=paletteRelief+'varying float glow; uniform float paintDetail;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        if(paintDetail>.5){
          vec2 mask=surfaceDetail(normal,-vViewPosition,restPoint.xyz,restPoint.w,.72*(1.-glow));
          diffuseColor.rgb*=1.+mask.x*.68;
          float steel=1.-step(.5,restPoint.w);
          roughnessFactor=clamp(roughnessFactor-.19*steel+.34*mask.y,.19,.96);
          metalnessFactor+=steel*.27;
        }
      `)
      .replace('#include <opaque_fragment>','outgoingLight=mix(outgoingLight,vColor.rgb*diffuse,glow);\n#include <opaque_fragment>')
  }
  return {material,enable}
}
