// Local WebGL smoke test for both material programs, all wardrobe shapes,
// imported models, pose sampling and disposal. No remote assets.
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {resolve} from 'node:path'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const output='.tmp/arena-heroes'
mkdirSync(output,{recursive:true})
const input=`
import * as T from 'three'
import {makeUnitVisual} from './models'
import {frostSpec,draftFrost} from './spec'
import {appearances,armorStyles,weapons} from '../types'
import {registerHeroModels} from './heroImport'
import {portraitMesh} from './portraitMesh'

const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
const scene=new T.Scene()
scene.background=new T.Color('#071326')
renderer.setSize(1320,860)
document.body.style.margin='0'
document.body.appendChild(renderer.domElement)
const camera=new T.OrthographicCamera(-150,150,98,-98,1,600)
camera.position.set(0,15,310)
camera.lookAt(0,0,0)
camera.updateProjectionMatrix()
const sun=new T.DirectionalLight(0xffecd3,2.56),rim=new T.DirectionalLight(0x74bcff,4.6)
sun.position.set(20,54,70)
rim.position.set(-42,33,-31)
scene.add(new T.HemisphereLight(0xcce2ff,0x5e4789,1.92),sun,rim)
window.render=(classic,reduced,detail)=>{
  const pieces=[],players=[]
  const forms=classic?frostSpec.heroes:appearances
  forms.forEach((id,i)=>{
    const base=frostSpec.customHeroes[i%10]
    const unit=draftFrost(base.id,1,24).units[0]
    const h=classic?base:{...base,name:'Test '+id,appearance:id,id:'design'+i,
      design:{accent:base.color,weapon:weapons[[0,1,2,2,3,3,4,4,3,3,5,1][i]],armor:armorStyles[[0,3,1,1,2,4,1,4,2,2,3,0][i]],cape:i%3!==0,scale:1}}
    unit.hero=h.id
    const spec={...frostSpec,customHeroes:[h],heroes:[h.id]}
    if(!classic&&reduced&&i===0){
      spec.modelSlots={modelHero:h.id}
      registerHeroModels(spec,{modelHero:{version:1,parts:['body','head','leftArm','rightArm'].map((joint,i)=>({
        shape:'capsule',color:'#efb940',glow:false,joint,x:i<=1?0:i===2?-12:12,y:i===1?32:21,z:0,rx:0,ry:0,rz:0,w:10,h:i===1?10:18,d:10
      }))}})
    }
    const actor=makeUnitVisual(unit,spec,reduced,detail)
    const cols=classic?5:6
    const col=i%cols
    const origin=(col-(cols-1)*.5)*(classic?59:50)
    const y=40-Math.floor(i/cols)*94
    actor.root.position.set(origin,y-29,0)
    actor.root.rotation.y=.41
    scene.add(actor.root)
    const portrait=portraitMesh(h,128)
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=128
    canvas.getContext('2d').putImageData(new ImageData(portrait,128),0,0)
    const texture=new T.CanvasTexture(canvas)
    texture.colorSpace=T.SRGBColorSpace
    const mesh=new T.Mesh(new T.PlaneGeometry(32,32),new T.MeshBasicMaterial({map:texture,transparent:true}))
    scene.add(mesh)
    mesh.position.set(origin,y+30,0)
    pieces.push(mesh)
    players.push(actor)
  })
  for(let i=0;i<3;i++){
    players.forEach(actor=>actor.pose(i*.04,false,0,{ground:()=>0}))
    renderer.render(scene,camera)
  }
  const report={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles}
  for(const mesh of pieces){
    mesh.removeFromParent()
    mesh.geometry.dispose()
    mesh.material.map.dispose()
    mesh.material.dispose()
  }
  players.forEach(actor=>actor.dispose())
  return {...report,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures}
}
`
const code=buildSync({stdin:{contents:input,resolveDir:resolve('src/arena/frostveil'),loader:'ts'},write:false,bundle:true,format:'iife',define:{'import.meta.env':'{}'}}).outputFiles[0].text
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const errors=[]
  const page=await browser.newPage({viewport:{width:1320,height:860}})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,600))})
  await page.addScriptTag({content:code})
  for(const group of ['frostveil','design','direct','lod']){
    const stats=await page.evaluate(key=>window.render(key==='frostveil',key==='lod',key!=='direct'&&key!=='lod'),group)
    await page.screenshot({path:output+'/'+group+'.jpg',quality:94})
    console.log(group,stats)
    assert.deepEqual(errors,[])
    assert.equal(stats.geometries,0)
    assert.equal(stats.textures,0)
    assert(stats.calls>=20&&stats.calls<=30)
    // The two close-up sets wear their full costumes. A match uses the other two.
    assert(stats.triangles<={lod:32500,direct:52000,frostveil:145000,design:160000}[group])
  }
}finally{await browser.close()}
