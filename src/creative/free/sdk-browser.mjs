import {buildSync} from 'esbuild'
import {chromium} from '@playwright/test'
import {mkdirSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const code=buildSync({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
  import {createRoot} from 'react-dom/client'
  import {useState} from 'react'
  import ModuleTools from './src/creative/free/ModuleTools'
  import {orbit} from './src/creative/free/examples'
  import {expeditionDrive} from './src/creative/free/expeditionDrive'
  function Demo(){
    const [p,save]=useState(window.dim==='2d'?orbit:expeditionDrive)
    window.current=p.scripts
    return <div className="project-browser"><ModuleTools project={p} apply={save}/></div>
  }
  createRoot(document.querySelector('main')).render(<Demo/>)
`},bundle:true,write:false,jsx:'automatic',loader:{'.css':'empty'},format:'iife',
  define:{'import.meta.env':'{}','import.meta.url':'"file:///offline/sdk.js"'}}).outputFiles[0].text
const css=['project-panel','free/module-tools'].map(name=>readFileSync('src/creative/'+name+'.css','utf8')).join('\n')
const browser=await chromium.launch()
mkdirSync('.tmp',{recursive:true})
try{
  for(const [width,dim] of [[390,'2d'],[768,'3d']]){
    const page=await browser.newPage({viewport:{width,height:960},offline:true})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(5000)
    await page.setContent('<style>*{box-sizing:border-box}body{margin:0;padding:8px;font:16px Arial;background:#0d0f19;color:white;--box:#23253b;--white:white;--edge:#393e56;--muted:#b6bdd3;--lime:#d5fa58}svg{width:18px;height:18px}button{background:#1a1a29;color:white;font:inherit;border-radius:8px;border:1px solid var(--edge);min-height:44px}'+css+'</style><main></main>')
    await page.evaluate(dim=>window.dim=dim,dim)
    await page.addScriptTag({content:code})
    await page.locator('.module-tools').first().locator('summary').first().click()
    const button=name=>page.getByRole('button',{name,exact:true})
    await button('Score streak').click()
    await button('Review hooks').click()
    await button('Install & connect').click()
    await button('Remove streak.js').waitFor()
    assert(await page.evaluate(()=>window.current[1].source.includes('countStreak()')))
    const pending=page.waitForEvent('download')
    await button('Export streak.js with dependencies').click()
    const data=await (await pending).path()
    const pack=JSON.parse(readFileSync(data,'utf8'))
    assert.deepEqual(pack.files.map(f=>f.id),['streak'])
    await button('Remove streak.js').click()
    assert(!(await page.evaluate(()=>window.current[1].source.includes('countStreak()'))))
    await page.locator('input[type=file]').first().setInputFiles(data)
    await button('Install & connect').waitFor()
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.screenshot({path:'.tmp/sdk-'+dim+'.png',fullPage:true})
    await button('Install & connect').click()
    await button('Remove streak.js').waitFor()
    assert(await page.evaluate(()=>window.current[0].source.includes('startStreak()')))
    assert.deepEqual(errors,[])
    console.log(dim+' SDK preview, installation, export, removal and reimport passed at '+width+' px.')
    await page.close()
  }
}finally{await browser.close()}
