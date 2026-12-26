import * as T from 'three'
import type {channelMaterial} from '../../arena/frostveil/terrainWater'

/** Render the same fragment shader into UV space. This keeps the ice grain,
 * weather tint, bridge openings, wave reflections and foam in a single PNG,
 * without baking in a particular camera or directional light. */
export function bakeGround(water:ReturnType<typeof channelMaterial>){
  const map=water.mat.map!
  const canvas=map.image as HTMLCanvasElement
  const target=document.createElement('canvas')
  target.width=canvas.width;target.height=canvas.height
  const context=target.getContext('webgl2',{preserveDrawingBuffer:true})
  // Studio's 2D map editor also works without WebGL.
  const diffuse=()=>canvas.toDataURL('image/png').split(',')[1]
  if(!context)return diffuse()
  const renderer=new T.WebGLRenderer({canvas:target,context})
  const material=new T.ShaderMaterial({
    uniforms:{map:{value:map},...water.uniforms},
    vertexShader:`
      varying vec2 vMapUv;
      void main(){vMapUv=uv;gl_Position=vec4(position.xy,0.,1.);}
    `,
    fragmentShader:water.declarations+`
      uniform sampler2D map;
      varying vec2 vMapUv;
      void main(){
        vec4 diffuseColor=texture2D(map,vMapUv);
        ${water.surface}
        gl_FragColor=diffuseColor;
        #include <colorspace_fragment>
      }
    `,
  })
  const plane=new T.Mesh(new T.PlaneGeometry(2,2),material)
  plane.frustumCulled=false
  try{
    renderer.render(plane,new T.Camera())
    if(context.isContextLost())return diffuse()
    return target.toDataURL('image/png').split(',')[1]
  }finally{
    material.dispose();plane.geometry.dispose()
    renderer.dispose();renderer.forceContextLoss()
  }
}

// The river flock and waterfall positions are evaluated in vertex shaders,
// so the CPU buffers alone contain unplaced birds and flat ribbons.
export function bakeFlight(pos:Float32Array,colors:Float32Array,geometry:T.BufferGeometry,wind:number){
  const flight=geometry.getAttribute('flight')
  for(let i=0;i<flight.count;i++){
    const j=i*3,x=pos[j],y=pos[j+1],z=pos[j+2]
    const t=flight.getX(i)-120,a=flight.getY(i)*.008,phase=flight.getZ(i)
    const across=flight.getY(i)+Math.sin(a)*55,bearing=.785398-Math.cos(a)*.74
    const height=y+Math.abs(x)*.8*Math.sin(phase)*(.6+.3*Math.cos(phase))+x*.38*Math.sin(a)
    pos[j]=t+across+x*Math.cos(bearing)+z*Math.sin(bearing)
    pos[j+1]=36+Math.sin(phase)*4+2*wind+height
    pos[j+2]=t-across+z*Math.cos(bearing)-x*Math.sin(bearing)
    for(let k=j;k<j+3;k++)colors[k]*=1+.12*height
  }
}

export function bakeFalls(pos:Float32Array,geometry:T.BufferGeometry,material:T.ShaderMaterial){
  const {cold,foam}=material.uniforms
  const color=new T.Color()
  const colors=new Float32Array(pos.length)
  const uv=geometry.getAttribute('uv')
  for(let i=0;i<uv.count;i++){
    const u=uv.getX(i),t=uv.getY(i)
    pos[i*3+1]+=Math.sin(u*34+t*18)*t*.68
    const ribbon=.48+.26*Math.sin(73*u+t*9)+.22*Math.sin(143*u-t*4)
    const spray=T.MathUtils.smoothstep(t,.75,.87)*(.56+.37*Math.sin(t*112+u*25))
    const line=T.MathUtils.smoothstep(Math.sin(95*u+t*22),.85,1)
    color.copy(cold.value).lerp(foam.value,ribbon*.94).addScalar(.84*(line*.33+spray))
    color.toArray(colors,i*3)
  }
  return colors
}
