import {graphicsLevel} from '../graphics/preferences'

// Creative environments and painted characters use display-space palettes.
// Decode once when rendering to a linear scene target. On a direct pass,
// Three's output transform restores the original palette. Keep values above
// one for real emissive lighting in the floating-point render path.
export const paletteOutput=`
  gl_FragColor=sRGBTransferEOTF(max(gl_FragColor,vec4(0.)));
  #include <colorspace_fragment>
`

export function detailed(compact:boolean,poster=false){
  if(poster)return false
  const level=graphicsLevel(compact)
  return level==='High'||level==='Ultra'
}

// Respect displayed pixels and cap portrait target area. Auto keeps the
// normal startup budget. Ultra is opt-in and still allows adaptive scaling.
export function renderWidth(canvas:HTMLCanvasElement,compact:boolean,baseline:number,aspect:number){
  const tier=graphicsLevel(compact)
  if(tier==='Low')return Math.min(baseline,compact?672:960)
  if(tier!=='Ultra')return baseline
  const max=compact?1440:2560
  const pixels=Math.round(canvas.clientWidth*Math.min(2,window.devicePixelRatio||1))
  const allowance=Math.round(Math.sqrt((compact?1.36:3.7)*1e6*aspect))
  return Math.min(max,allowance,Math.max(baseline,pixels))
}

// Cheap derivative bump mapping on the existing atlas. Recover a tangent-
// independent height gradient in world space and attenuate it at distance.
// The reflected light strip follows the viewer rather than the tile UVs.
export const panelSheen=`
  vec3 panelLight(vec3 p,vec3 pigment,vec3 viewDir,vec3 lamp,float polish){
    vec3 dx=dFdx(p),dy=dFdy(p);
    vec3 normal=cross(dx,dy);
    float det=max(1.e-12,length(normal));
    normal/=det;
    vec3 v=normalize(viewDir);
    float height=dot(pigment,vec3(.22,.68,.10));
    vec3 gradient=(cross(dy,normal)*dFdx(height)+cross(normal,dx)*dFdy(height))/det;
    vec3 n=normalize(normal-.0019*gradient*inversesqrt(1.+.000037*dot(gradient,gradient)));
    vec3 l=normalize(vec3(-.49,.92,-.37));
    float bevel=dot(n-normal,l)*.48;
    vec3 r=reflect(-v,n);
    float roof=smoothstep(.15,.76,r.y);
    float fresnel=pow(1.-clamp(dot(n,v),0.,1.),4.);
    float stripe=pow(clamp(r.y*.99+r.z*.12,0.,1.),29.);
    vec3 sheen=mix(vec3(.065,.082,.13),lamp,roof)*(.033+.135*fresnel+.102*stripe);
    return pigment*bevel+sheen*polish;
  }
`
