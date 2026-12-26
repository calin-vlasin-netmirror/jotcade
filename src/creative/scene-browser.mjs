// Local interaction test. Bundle the editor and worker directly from source.
import {build} from 'esbuild'
import {chromium,webkit} from '@playwright/test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

async function bundle(contents){
  return (await build({bundle:true,format:'esm',jsx:'automatic',write:false,loader:{'.css':'empty'},
    define:{'process.env.NODE_ENV':'"production"','import.meta.env.MODE':'"staging"'},
    stdin:{contents,resolveDir:process.cwd(),loader:'tsx'}})).outputFiles[0].text
}
const js=await bundle(`
  import {createRoot} from 'react-dom/client'
  import {blackout} from './src/creative/blackout'
  import SceneEditor from './src/creative/SceneEditor'
  import {ModelPreview,useModelStudio} from './src/ModelPreview'
  import {readTexturedMesh} from './src/importMesh'
  import {rigSample} from './src/game3d/rigAsset.fixture'
  const doc=JSON.parse(new TextDecoder().decode(rigSample()))
  const paint=document.createElement('canvas')
  paint.width=paint.height=16
  const pen=paint.getContext('2d')
  pen.fillStyle='#ff5040';pen.fillRect(0,0,16,16)
  pen.fillStyle='#ffffea';pen.fillRect(8,0,8,8);pen.fillRect(0,8,8,8)
  doc.images=[{uri:paint.toDataURL()}]
  doc.textures=[{source:0}]
  doc.materials[0].pbrMetallicRoughness.baseColorTexture={index:0}
  doc.materials[0].pbrMetallicRoughness.metallicRoughnessTexture={index:0}
  doc.materials[0].normalTexture={index:0}
  const sample=await readTexturedMesh(new TextEncoder().encode(JSON.stringify(doc)))
  const modelId='00000000-0000-4000-8000-000000000000'
  window.fetch=async()=>Response.json(sample)
  function Preview(){
    const studio=useModelStudio()
    return <div className="art-display"><ModelPreview name="Test model" id={modelId} studio={studio} character save={p=>window.copy=p}/></div>
  }
  createRoot(document.querySelector('#root')).render(location.search?<Preview/>:<SceneEditor project={blackout} artwork={{modelEnemy:modelId}} discuss={m=>window.message=m}
    preview={p=>window.preview=p} close={()=>{}}/>)
`)
const worker=await bundle("import './src/creative/creative.worker'")
const css=['style','art-studio','creative/scene-editor','creative/creative-player'].map(f=>readFileSync('src/'+f+'.css','utf8')).join('\n')
for(const engine of [chromium,webkit]){
  const browser=await engine.launch()
  try{
    const page=await browser.newPage()
    page.setDefaultTimeout(30000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error'&&m.text().includes('THREE'))errors.push(m.text())})
    await page.route('**/*',route=>{
      const url=new URL(route.request().url())
      if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><div id="root"></div><script type="module" src="app.js"></script>'})
      if(url.pathname==='/app.js')return route.fulfill({contentType:'text/javascript',body:js})
      if(url.pathname==='/creative.worker.ts')return route.fulfill({contentType:'text/javascript',body:worker})
      return route.abort()
    })
    const id=k=>page.getByTestId('scene-'+k)
    const label=k=>page.getByLabel(k,{exact:true})
    const btn=k=>page.getByRole('button',{name:k,exact:true})
    async function point(x,z){
      return await id('board').evaluate((svg,[x,z])=>{
        const p=new DOMPoint(x,z).matrixTransform(svg.getScreenCTM())
        return {x:p.x,y:p.y}
      },[x,z])
    }
    async function tap(x,z){
      const p=await point(x,z)
      await page.mouse.click(p.x,p.y)
    }
    async function shot(name){
      if(engine===chromium)await page.screenshot({path:'.tmp/scene-'+name+'.png'})
    }
    const motionOnly=process.argv.includes('--motion')
    for(const [width,height] of motionOnly?[[375,812]]:[[1320,960],[375,812],[320,720]]){
      await page.setViewportSize({width,height})
      if(!motionOnly){
      await page.goto('https://studio.test/')
      await id('board').waitFor()
      assert(await id('editor').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'editor width')
      await shot('map-'+width)
      await id('prompt').locator('summary').click()
      await btn('Refine model').click()
      assert.match(await label('Change to selected object').inputValue(),/silhouette/)
      await label('Change to selected object').fill('Turn gold into silver.')
      await btn('Use in chat').click()
      assert.match(await page.evaluate(()=>window.message),/scene power, edit item fuse/)
      await label('Object to place').selectOption('outpost')
      await id('board').scrollIntoViewIfNeeded()
      await tap(6.5,9.5)
      await id('object-crate3').waitFor()
      assert.equal(await id('object').inputValue(),'crate3')
      await label('Push by walking into cover').check()
      await label('HP').fill('5');await label('HP').press('Enter')
      await id('board').scrollIntoViewIfNeeded()
      const a=await point(6.5,9.5),b=await point(8.5,9.5)
      await page.mouse.move(a.x,a.y);await page.mouse.down()
      await page.mouse.move(b.x,b.y,{steps:6});await page.mouse.up()
      assert.equal(await label('X').inputValue(),'8.5')
      await btn('Undo scene edit').click()
      assert.equal(await label('X').inputValue(),'6.5')
      await btn('Redo scene edit').click()
      assert.equal(await label('X').inputValue(),'8.5')
      await label('Cinematic mission briefing').check()
      const preset=width===375?'Bunker lockdown':'Neon downpour'
      await label('Environment preset').selectOption(preset)
      assert.equal(await label('Weather').inputValue(),width===375?'sparks':'rain')
      await label('Edit scene').selectOption('lab')
      await id('tool-wall').click()
      await id('board').scrollIntoViewIfNeeded()
      await tap(2.5,8.5)
      await label('Edit scene').selectOption('power')
      if(engine===chromium&&width>360){
        await id('view').click()
        await page.waitForFunction(()=>+document.querySelector('[data-testid="scene-3d"]')?.dataset.triangles>0)
        await id('3d').scrollIntoViewIfNeeded()
        await btn('Preview shadows').click()
        assert.equal(await btn('Preview shadows').getAttribute('aria-pressed'),'false')
        await btn('Preview shadows').click()
        await shot('gizmo-'+width)
        await btn('Frame selection').click()
        await btn('Scale').click()
        await btn('Move').click()
        await id('3d').scrollIntoViewIfNeeded()
        await shot('frame-'+width)
        if(width>700){
          await label('Grid snap').selectOption('0.05')
          const center=await id('3d').evaluate(el=>{
            const r=el.getBoundingClientRect()
            const [x,y]=el.dataset.point.split(',').map(Number)
            return [r.x+x*r.width,r.y+y*r.height]
          })
          const [x,y]=center
          const tx=await label('X').inputValue()
          await page.mouse.move(x+55,y+24)
          await page.mouse.down()
          await page.mouse.move(x+123,y+55,{steps:6})
          await page.mouse.up()
          assert.notEqual(await label('X').inputValue(),tx,'move handle changed X')
          await btn('Undo scene edit').click()
          assert.equal(await label('X').inputValue(),tx)
        }
        await id('view').click()
        await id('test').click()
        await page.getByTestId('mission-start').waitFor()
        await page.waitForFunction(()=>+document.querySelector('[aria-label="Opening view"]').dataset.triangles>0)
        await shot('intro-'+width)
        await page.getByTestId('mission-start').click()
        await page.waitForFunction(()=>+document.querySelector('[data-testid="creative-play"]').dataset.tick>=3)
        await shot('play-'+width)
        await page.keyboard.press('p')
        await btn('Resume').waitFor()
        await label('Aim sensitivity').focus()
        await label('Aim sensitivity').press('End')
        await label('Sound volume').focus()
        await label('Sound volume').press('Home')
        await label('Invert vertical aim').check()
        await label('Swap touch controls').check()
        await label('High contrast').check()
        await label('Adaptive resolution').uncheck()
        assert.equal(await page.evaluate(()=>localStorage.getItem('jotcade.adaptiveResolution')),'off')
        const preferences=await page.evaluate(()=>JSON.parse(localStorage.getItem('jotcade.fps.settings')))
        assert.deepEqual(preferences,{volume:0,sensitivity:250,invert:true,contrast:true,lefty:true})
        assert(await id('editor').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'pause width')
        await shot('pause-'+width)
        await btn('Resume').click()
        await btn('Pause').waitFor()
        assert.match(await page.getByTestId('creative-play').evaluate(el=>getComputedStyle(el).filter),/contrast/)
        assert.equal(await page.getByTestId('creative-touch').evaluate(el=>getComputedStyle(el).flexDirection),'row-reverse')
        await btn('Pause').click()
        await btn('Reset settings').click()
        assert(await label('Adaptive resolution').isChecked())
        assert.equal(await label('Aim sensitivity').inputValue(),'100')
        assert.equal(await label('Sound volume').inputValue(),'100')
        await btn('Resume').click()
        await btn('Back to editor').click()
      }
      await id('preview').click()
      const result=await page.evaluate(()=>window.preview)
      assert.equal(result.environments[0].id,'power')
      assert.equal(result.environments[0].environment.weather,width===375?'sparks':'rain')
      assert.equal(result.scenes[1].map[8][2],'#')
      const item=result.scenes[0].entities.find(e=>e.id==='crate3')
      assert.equal(item.x,8.5)
      assert.equal(item.hp,5)
      assert(result.scripts.at(-1).source.includes('// @scene push crate3'))
      }
      await page.goto('https://studio.test/?rig=1')
      await label('Animation clip').selectOption('1')
      await label('Expression').selectOption('0')
      await label('Roughness').press('End')
      await btn('Save a copy').click()
      const copy=await page.evaluate(()=>window.copy)
      assert.equal(copy.atlas.columns,1)
      assert.equal(copy.atlas.base.length,87384)
      assert.equal(copy.parts[0].tex.length,13)
      assert.equal(copy.rig.active,1)
      assert.equal(copy.rig.rest[0],.65)
      assert.equal(copy.parts[0].surface[1],1)
      await shot('rig-'+width)
      await page.getByText('Animate speech',{exact:true}).click()
      await btn('Try speech timing').click()
      await label('Clip time').press('End')
      await btn('Save a copy').click()
      const spoken=await page.evaluate(()=>window.copy)
      assert.equal(spoken.rig.active,2)
      assert.equal(spoken.rig.clips[2].tracks[0].path,'weights')
      assert(!JSON.stringify(spoken).includes('explorer'))
      await shot('speech-'+width)
      assert.deepEqual(errors,[])
      console.log(engine.name(),width,motionOnly?'motion controls passed':'scene editor passed')
    }
  } finally {await browser.close()}
}
