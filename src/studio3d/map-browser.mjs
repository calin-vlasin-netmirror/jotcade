import {buildSync} from 'esbuild'
import {chromium} from '@playwright/test'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'

// Mount the real workspace with a controlled draft so the tests exercise the
// canvas, gesture routing, map validator and undo without network requests.
const source=buildSync({stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
  import {useState} from 'react'
  import {createRoot} from 'react-dom/client'
  import {frostSpec} from './src/arena/frostveil/spec'
  import {editMap,mapObjects} from './src/arena/mapEdit'
  import {createArena} from './src/arena/units'
  import {defaultScene} from './src/studio3d/scene'
  import Viewport from './src/studio3d/Viewport'
  const layer=defaultScene()
  function App(){
    const [arena,save]=useState(frostSpec)
    const [selection,select]=useState('')
    const [focus,refocus]=useState(0)
    window.undo=()=>save(frostSpec)
    window.center=()=>refocus(n=>n+1)
    window.state=()=>({selection,bend:createArena(arena,1).paths[1][1],
      count:mapObjects(arena).length})
    return <Viewport world={{arena}} scene={layer} selected="" select={()=>{}} commit={()=>{}}
      focus={focus} tool="translate" mapSelection={selection} selectMap={select}
      moveMap={(id,x,y)=>{save(editMap(arena,{op:'move',id,x,y}));select(id)}}
      snap={true} guide={true} running={false} disabled={false} grid={true}/>
  }
  createRoot(document.querySelector('main')).render(<App/>)
`},jsx:'automatic',bundle:true,write:false,format:'iife'}).outputFiles[0].text
mkdirSync('.tmp',{recursive:true})
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  for(const touch of [false,true]){
    const width=touch?390:960,height=touch?488:650
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch})
    const errors=[]
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    await page.setContent('<style>body{margin:0}canvas{width:100%;height:100%;position:absolute;touch-action:none}</style><main></main>')
    await page.addScriptTag({content:source})
    await page.locator('canvas').waitFor({timeout:7500})
    await page.waitForFunction(()=>document.querySelector('canvas').width===innerWidth)
    const initial=await page.evaluate(()=>window.state())
    assert.deepEqual(initial.bend,{x:500,y:500})
    assert(initial.count>15)
    const x=width/2,y=height/2
    if(touch)await page.touchscreen.tap(x,y)
    else await page.mouse.click(x,y)
    await page.waitForFunction(()=>window.state().selection==='waypoint-1-1',null,{timeout:5000})
    await page.screenshot({path:'.tmp/frost-map-'+width+'.png'})
    const dx=touch?9:12
    if(touch){
      const cdp=await page.context().newCDPSession(page)
      for(const [type,touchPoints] of [['touchStart',[{x,y}]],['touchMove',[{x:x+dx,y:y-dx/2}]],['touchEnd',[]]]){
        await cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
      }
    }else{
      await page.mouse.move(x,y)
      await page.mouse.down()
      await page.mouse.move(x+dx,y-dx/2,{steps:4})
      await page.mouse.up()
    }
    await page.waitForFunction(()=>window.state().bend.x>500,null,{timeout:5000})
    const edited=await page.evaluate(()=>window.state())
    assert(edited.bend.y<500)
    assert.equal(edited.bend.x%5,0)
    await page.evaluate(()=>window.undo())
    await page.waitForFunction(()=>window.state().bend.x===500)
    await page.evaluate(()=>window.center())
    await page.locator('canvas').screenshot({path:'.tmp/frost-focus-'+width+'.png'})
    await page.close()
    assert.deepEqual(errors,[])
    console.log(touch?'Touch':'Mouse',edited)
  }
}finally{await browser.close()}
