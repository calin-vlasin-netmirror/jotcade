import {CircleGeometry,Color,DirectionalLight,HemisphereLight,Matrix4,Mesh,PCFSoftShadowMap,PerspectiveCamera,Scene,ShadowMaterial,WebGLRenderer} from 'three'
import {crowd} from '../models3d/crowd'
import type {ModelData} from '../models3d/format'

/** How far a figure sticks out to the sides, seen from above. A spider needs more room than a cat. */
function reachOf({position,corners}:ModelData){
  let far=0
  for(let i=0;i<corners;i++)far=Math.max(far,Math.hypot(position[i*3],position[i*3+2]))
  return far
}
export type View={yaw:number;pitch:number;clip?:string;seconds?:number}
/** One graphics context draws the large preview and every small picture. */
export function figureStage(){
  const device=new WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true}),world=new Scene(),camera=new PerspectiveCamera(28,1,.1,50)
  device.shadowMap.enabled=true;device.shadowMap.type=PCFSoftShadowMap
  world.add(new HemisphereLight(0xfffaf1,0xb7c3fa,1.94))
  const sun=new DirectionalLight(0xfff0d9,2.04)
  sun.position.set(-1.4,2.8,-1.1);sun.castShadow=true;sun.shadow.normalBias=.018
  Object.assign(sun.shadow.camera,{left:-1.4,right:1.4,top:1.4,bottom:-1.4})
  const floor=new Mesh(new CircleGeometry(3,40),new ShadowMaterial({opacity:.34}))
  floor.rotation.x=-Math.PI/2;floor.position.y=-.5;floor.receiveShadow=true
  world.add(sun,floor)
  let shown:{data:ModelData;body:ReturnType<typeof crowd>;reach:number}|undefined
  const at=new Matrix4(),tint=new Color('#fff')
  return {
    draw(canvas:HTMLCanvasElement,data:ModelData,{yaw,pitch,clip:name='idle',seconds=0}:View){
      if(shown?.data!==data){shown?.body.dispose();shown={data,body:crowd(world,data),reach:reachOf(data)}}
      const {body,reach}=shown,clip=data.clips.get(name)??data.clips.get('idle'),{width,height}=canvas
      const share=clip?clip.loop?seconds/clip.seconds%1:Math.min(1,seconds/clip.seconds):0,frame=clip?clip.start+share*(clip.frames-1):0
      const from=Math.floor(frame)
      body.start()
      body.add(at,{from,to:clip?Math.min(from+1,clip.start+clip.frames-1):0,mix:frame-from,flash:0,tint,strength:0,far:false})
      body.finish()
      const away=Math.max(2.75/Math.min(1,width/height),reach*(4.1*height/width+.75),reach+2.15)
      camera.aspect=width/height
      camera.position.set(-Math.sin(yaw)*Math.cos(pitch)*away,Math.sin(pitch)*away,-Math.cos(yaw)*Math.cos(pitch)*away)
      camera.lookAt(0,.02,0);camera.updateProjectionMatrix()
      device.setSize(width,height,false);device.setClearColor(0,0);device.render(world,camera)
      const ink=canvas.getContext('2d')
      ink?.clearRect(0,0,width,height);ink?.drawImage(device.domElement,0,0)
    },
    dispose(){
      shown?.body.dispose();floor.geometry.dispose();(floor.material as ShadowMaterial).dispose();sun.shadow.map?.dispose()
      device.dispose();device.forceContextLoss()
    },
  }
}
export type FigureStage=ReturnType<typeof figureStage>
