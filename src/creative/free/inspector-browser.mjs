import {buildSync} from 'esbuild'
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync} from 'node:fs'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('@playwright/test')
const code=buildSync({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
  import {createRoot} from 'react-dom/client'
  import {ProjectPanel} from './src/creative/ProjectPanel'
  import {orbit,rally} from './src/creative/free/examples'
  import {createFree} from './src/creative/free/game'
  const original=window.demo==='3d'?rally:orbit
  createRoot(document.querySelector('main')).render(<ProjectPanel project={original} collapsed apply={next=>{
    const game=createFree(next)
    window.preview={source:next.scripts[0].source,commands:game.frame().commands}
    window.original=original.scripts[0].source
  }}/>)
`},bundle:true,write:false,jsx:'automatic',loader:{'.css':'empty'},format:'iife',
  define:{'import.meta.env':'{}','import.meta.url':'"file:///offline/inspector.js"'}}).outputFiles[0].text
const css=['project-panel','free/inspector'].map(name=>readFileSync('src/creative/'+name+'.css','utf8')).join('\n')
const browser=await chromium.launch({headless:true})
mkdirSync('.tmp',{recursive:true})
try{
  for(const [width,format] of [[360,'2d'],[768,'3d']]){
    const page=await browser.newPage({viewport:{width,height:1024},offline:true})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(6000)
    await page.setContent('<style>*{box-sizing:border-box}body{margin:0;padding:8px;font:16px Arial;background:#0d0f19;color:white;--box:#23253b;--white:white;--edge:#393e56;--muted:#b6bdd3;--lime:#d5fa58}svg{width:18px;height:18px}button,select{background:#1a1a29;color:white;font:inherit;border-radius:8px;border:1px solid var(--edge);min-height:44px}button.primary{background:var(--lime);color:#141a22}button:disabled{opacity:.5}'+css+'</style><main></main>')
    await page.evaluate(kind=>{window.demo=kind},format)
    await page.addScriptTag({content:code})
    await page.locator('summary[aria-label="Project files"]').click()
    await page.locator('summary[aria-label="Inspector"]').click()
    const inspector=page.locator('.game-inspector')
    const preview=inspector.getByRole('button',{name:'Preview settings'})
    const input=inspector.getByLabel(format==='2d'?'X':'Clock',{exact:true})
    await input.fill('')
    assert(await preview.isDisabled())
    await input.fill('66')
    await inspector.getByRole('button',{name:/Reset all/}).click()
    assert.equal(await input.inputValue(),format==='2d'?'480':'45')
    await input.fill('66')
    const search=inspector.getByRole('searchbox')
    await search.fill(format==='2d'?'ship':'sky color')
    const value=inspector.getByLabel(format==='2d'?'Ship · Color':'Sky Color',{exact:true})
    await value.fill('blue')
    assert(await preview.isDisabled())
    await value.fill('#de3489')
    assert(await preview.isEnabled())
    assert(await inspector.evaluate(el=>el.scrollWidth<=el.clientWidth))
    await inspector.screenshot({path:'.tmp/inspector-'+width+'.png'})
    await preview.click()
    const {source,commands}=await page.evaluate(()=>window.preview)
    assert(source.includes(format==='2d'?'s.x=66;':'s.clock=66;'))
    assert(commands.some(c=>c.args.includes('#de3489')))
    assert.notEqual(await page.evaluate(()=>window.original),source)
    assert.deepEqual(errors,[])
    await page.close()
    console.log('Inspector passed for '+format+' at '+width+'px')
  }
}finally{
  await browser.close()
}
