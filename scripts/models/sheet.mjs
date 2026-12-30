// node scripts/models/sheet.mjs <picture.png> [--ids=knight,castle] [--poses] [--cell=200] [--tint=#ff5533] [--labels] [--top] [--clear]
// --clear leaves the background transparent, keeps the shadow and leaves room at the edges.
// --top looks straight down: -Z is up in the picture and +X is right.
// Draws library models with the real renderer, for a look at a glance.
import {build} from 'esbuild'
import {chromium} from 'playwright'
import {readFileSync,writeFileSync} from 'node:fs'

const [target,...rest]=process.argv.slice(2)
const option=name=>rest.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3)
const from=option('from')
const list=JSON.parse(readFileSync(from?from+'/list.json':'src/models3d/list.json','utf8'))
const ids=option('ids')?.split(',')??Object.keys(list),cell=Number(option('cell')??200),tint=option('tint')??'#ffffff'
const shots=ids.flatMap(id=>rest.includes('--poses')?(list[id].poses??['']).flatMap(pose=>[.3,.65].map(at=>({id,pose,at}))):[{id,pose:list[id].poses?.[0]??'',at:0}])
const columns=Number(option('columns')??(rest.includes('--poses')?20:10)),rows=Math.ceil(shots.length/columns)
const {outputFiles:[code]}=await build({bundle:true,write:false,format:'iife',globalName:'kit',stdin:{resolveDir:process.cwd(),loader:'ts',contents:`
import {AmbientLight,Color,DirectionalLight,HemisphereLight,Matrix4,Mesh,MeshStandardMaterial,PCFSoftShadowMap,PerspectiveCamera,PlaneGeometry,Scene,ShadowMaterial,WebGLRenderer} from 'three'
import {unpack} from './src/models3d/format'
import {crowd} from './src/models3d/crowd'
export async function sheet(files,shots,cell,columns,color,top,clear){
  const rows=Math.ceil(shots.length/columns),device=new WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true})
  device.setSize(cell*columns,cell*rows);device.shadowMap.enabled=true;device.shadowMap.type=PCFSoftShadowMap;device.setScissorTest(true)
  document.body.append(device.domElement)
  const data={}
  for(const [id,text] of Object.entries(files))data[id]=await unpack(Uint8Array.from(atob(text),c=>c.charCodeAt(0)).buffer)
  shots.forEach(({id,pose,at,box},n)=>{
    const world=new Scene(),body=crowd(world,data[id]),clip=data[id].clips.get(pose)
    world.add(new HemisphereLight(0xfffaf1,0xb7c3fa,1.94))
    const sun=new DirectionalLight(0xfff0d9,2.04);sun.position.set(-1.4,2.8,-1.1);sun.castShadow=true
    Object.assign(sun.shadow.camera,{left:-1,right:1,top:1,bottom:-1});sun.shadow.normalBias=.018;world.add(sun)
    const floor=new Mesh(new PlaneGeometry(6,6),clear?new ShadowMaterial({opacity:.3}):new MeshStandardMaterial({color:0x7f93a8}));floor.rotation.x=-Math.PI/2;floor.position.y=-.5;floor.receiveShadow=true;world.add(floor)
    const frame=clip?clip.start+(clip.frames-1)*at:0
    body.start();body.add(new Matrix4(),{from:Math.floor(frame),to:Math.min(Math.ceil(frame),clip?clip.start+clip.frames-1:0),mix:frame%1,flash:0,tint:new Color(color),strength:color==='#ffffff'?0:1,far:false});body.finish()
    const camera=new PerspectiveCamera(28,1,.1,50),reach=Math.max(1,...box)*(clear?1.1:1)
    camera.position.set(-1.3*reach,1.05*reach,-2.15*reach);camera.lookAt(0,(box[1]-1)*.5,0)
    if(top){camera.up.set(0,0,-1);camera.position.set(0,2.3*reach,0);camera.lookAt(0,0,0)}
    const x=n%columns*cell,y=(rows-1-Math.floor(n/columns))*cell
    device.setViewport(x,y,cell,cell);device.setScissor(x,y,cell,cell);device.setClearColor(0x9fb6cc,clear?0:1);device.render(world,camera)
    body.dispose()
  })
  const error=device.getContext().getError()
  return error
}`}})
const files=Object.fromEntries([...new Set(ids)].map(id=>[id,readFileSync((from??'public/models')+'/'+list[id].file+'.jcm').toString('base64')]))
const browser=await chromium.launch(),page=await browser.newPage({viewport:{width:cell*columns,height:cell*rows}})
page.on('console',m=>{if(m.type()!=='log')console.log(m.text().slice(0,400))});page.on('pageerror',e=>console.log(String(e)))
await page.setContent('<style>body{margin:0}canvas{display:block}</style>')
await page.addScriptTag({content:code.text})
const error=await page.evaluate(([files,shots,cell,columns,tint,top,clear])=>window.kit?kit.sheet(files,shots,cell,columns,tint,top,clear):-1,[files,shots.map(s=>({...s,box:list[s.id].box})),cell,columns,tint,rest.includes('--top'),rest.includes('--clear')])
if(rest.includes('--labels'))await page.evaluate(([names,cell,columns])=>names.forEach((name,n)=>{
  const text=document.body.appendChild(document.createElement('b'));text.textContent=name
  text.style.cssText='position:absolute;font:600 11px/1.05 sans-serif;color:#fff;text-shadow:0 0 3px #000,0 0 3px #000;overflow-wrap:anywhere;left:'+(n%columns*cell+3)+'px;top:'+(Math.floor(n/columns)*cell+3)+'px;width:'+(cell-6)+'px'
}),[shots.map(s=>s.pose&&rest.includes('--poses')?s.id+' '+s.pose:s.id),cell,columns])
writeFileSync(target,await page.screenshot({omitBackground:rest.includes('--clear'),clip:{x:0,y:0,width:cell*columns,height:cell*rows}}))
await browser.close()
console.log(shots.length+' pictures'+(error?', graphics error '+error:''))
