import {DataTexture,RedFormat} from 'three'

// Precompute a compact occupancy map alongside the actual terrain. The same
// cells choose ceiling fixtures and floor reflections, including custom maps.
export function fixtures(width:number,height:number){
  const pixels=new Uint8Array(width*height)
  const map=new DataTexture(pixels,width,height,RedFormat)
  map.needsUpdate=true
  return {map,open(x:number,z:number,lit:boolean){pixels[z*width+x]=lit?255:128}}
}

// Trace the reflected direction toward the ceiling. Reject obstructed rays
// through solid map cells. Bound the trace to the nearby floor where detail
// survives blur on rough metal and cannot alias into the distance.
export const reflectedLamps=`
  uniform sampler2D jcCells;
  float stripLight(vec3 p,vec3 toEye,float headroom,float polish){
    vec2 delta=-headroom*toEye.xz/max(.04,toEye.y);
    float reach=length(delta);
    if(reach>4.8)return 0.;
    vec2 point=p.xz+delta;
    vec2 size=vec2(textureSize(jcCells,0));
    if(any(lessThan(point,vec2(0.)))||any(greaterThanEqual(point,size)))return 0.;
    if(textureLod(jcCells,point/size,0.).r<.9)return 0.;
    for(int i=1;i<=6;i++){
      if(textureLod(jcCells,(p.xz+delta*(float(i)/7.))/size,0.).r<.2)return 0.;
    }
    vec2 local=abs(fract(point)-.5);
    float blur=.095+.045*reach;
    float window=1.-smoothstep(.21-blur,.21+blur,local.x);
    float strips=1.-smoothstep(.02,.075+.52*blur,min(local.y,abs(local.y-.12)));
    float lobe=mix(.18,1.,strips)*(1.-smoothstep(.155,.23+blur,local.y));
    return polish*lobe*window*(1.-smoothstep(2.,4.8,reach));
  }
`
