// Use bind positions as coordinates, including on skinned meshes. A projection
// chosen per triangle keeps orthogonal caps intact and avoids polar pinching.
// Derive tangent and bitangent in the lighting space after deformation.
export const surfaceFunctions=`
  uniform highp sampler2DArray reliefLayers;
  vec2 surfaceDetail(inout vec3 n,vec3 pos,vec3 rest,float layer,float strength){
    vec3 ax=dFdx(rest),ay=dFdy(rest);
    vec3 face=abs(cross(ax,ay));
    vec2 uv=face.z>=max(face.x,face.y)?rest.xy:(face.x>face.y?rest.zy:rest.xz);
    vec2 du=dFdx(uv),dv=dFdy(uv);
    vec4 texel=textureGrad(reliefLayers,vec3(uv,layer),du,dv);
    vec3 a=cross(dFdy(pos),n),b=cross(n,dFdx(pos));
    vec3 t=a*du.x+b*dv.x,bt=a*du.y+b*dv.y;
    float inv=inversesqrt(max(1.e-19,max(dot(t,t),dot(bt,bt))));
    vec2 xy=(texel.rg*255.-128.)/127.;
    n=normalize(n+strength*(t*xy.x+bt*xy.y)*inv);
    return texel.ba-.5;
  }
`

// Different paint finishes for untextured prompt parts. Authored GLB atlases
// use their own material decoder and are not colourised by this pass.
export const paletteCoords=`
  varying vec4 restPoint;
  vec4 surfaceCoordinates(vec3 p,vec3 paintColor){
    float wood=step(paintColor.b*1.82,paintColor.r)*step(paintColor.g*1.06,paintColor.r);
    float textile=step(paintColor.r*1.68,paintColor.g)*step(paintColor.b*1.12,paintColor.g);
    float polished=step(.27,max(paintColor.r,max(paintColor.g,paintColor.b)));
    return vec4(p,mix(mix(mix(5.,0.,polished),4.,wood),2.,textile));
  }
`
export const paletteRelief=`
  varying vec4 restPoint;
  ${surfaceFunctions}
  void detailPaint(inout vec3 pigment,inout vec3 n,vec3 pos,float amount){
    vec2 finish=surfaceDetail(n,pos,restPoint.xyz,restPoint.w,amount*.78);
    pigment*=1.+amount*(.35*finish.x-.096*finish.y);
  }
`
