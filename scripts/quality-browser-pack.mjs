// Representative desktop file:// compatibility check. Browser binaries from
// Playwright. No device or network access is necessary.
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {webkit,firefox} from 'playwright'
import {writeFileSync} from 'node:fs'
const dir='local-report/quality/'
const results=[]
for(const engine of [webkit,firefox]){
  const b=await engine.launch({timeout:12000})
  try{
    for(const game of ['smith','orbit']){
      const p=await b.newPage({offline:true,viewport:{width:980,height:760}})
      const errors=[]
      p.on('pageerror',e=>errors.push(e.name))
      p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('network')})
      p.setDefaultTimeout(9000)
      let loaded=false
      try{
        await p.goto(pathToFileURL(dir+'showcase/'+game+'.html').href)
        await p.getByRole('button',{name:'Play game'}).click()
        await p.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>=3)
        loaded=Number(await p.getByTestId('free-play').getAttribute('data-draw-calls'))>0
      }catch(e){errors.push(e.name)}
      const row={engine:engine.name(),game,loaded,errors}
      console.log(row)
      results.push(row)
      await p.close()
    }
  }finally{await b.close()}
}
writeFileSync(dir+'browser-pack.json',JSON.stringify(results,null,2))
assert(results.every(r=>r.loaded&&!r.errors.length))
