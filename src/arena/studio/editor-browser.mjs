// Checks the lane battle editor on its own. Nothing but the test page is loaded.
import {strict as assert} from 'node:assert'
import {mkdirSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'

const out='.tmp/arena-editor',lang=process.argv.includes('--ro')?'ro':'en'
mkdirSync(out,{recursive:true})
const bundle=buildSync({
  stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
    import {createRoot} from 'react-dom/client'
    import './src/style.css'
    import Director from './src/arena/studio/Director'
    import {arenaWorld} from './src/arena/project'
    import {useWords} from './src/i18n/translate'
    import play from './src/i18n/ro.json'
    import studio from './src/i18n/ro-studio.json'
    const spec=arenaWorld().arena
    window.spec=spec
    if(${lang==='ro'})useWords({...play,...studio})
    createRoot(document.querySelector('main')).render(<Director spec={spec} simulations={0} close={()=>{}} preview={s=>window.chosen=s}/>)
  `},
  outdir:out,bundle:true,jsx:'automatic',jsxImportSource:'@words',alias:{'@words/jsx-runtime':'./src/i18n/jsx-runtime.ts'},format:'iife',write:false,platform:'browser',
  define:{'import.meta.env':'{"MODE":"portable","SSR":false}','import.meta.url':'"http://127.0.0.1/"','process.env.NODE_ENV':'"production"'},
  loader:{'.webp':'dataurl','.svg':'dataurl','.png':'dataurl','.woff2':'dataurl'},external:['/brand/*','/art/*','/jotcade.svg'],
})
const get=ext=>bundle.outputFiles.find(f=>f.path.endsWith(ext)).text
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const near=(p,x,y)=>assert(Math.abs(p.x-x)<14&&Math.abs(p.y-y)<14,'The bend must be saved where the map was tapped: '+JSON.stringify(p))
try{
  for(const width of [1280,390]){
    const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<700,deviceScaleFactor:1})
    const issues=[]
    page.on('pageerror',err=>issues.push(String(err)))
    page.setDefaultTimeout(9000)
    await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html',
      body:'<!DOCTYPE html><meta name="viewport" content="width=device-width,initial-scale=1"><main></main>'}):r.abort())
    await page.goto('http://127.0.0.1/')
    await page.addStyleTag({content:get('.css')})
    await page.addScriptTag({content:get('.js')})
    const editor=page.getByTestId('director')
    const tab=name=>editor.locator('nav button',{hasText:name}).click()
    const set=async(label,value)=>{const field=editor.getByLabel(label,{exact:true});await field.fill(String(value));await field.press('Enter')}
    const choose=(label,value)=>editor.getByLabel(label,{exact:true}).selectOption(value)
    const open=title=>editor.locator('summary',{hasText:title}).click()
    const saved=async()=>{await page.getByTestId('director-preview').click();return page.evaluate(()=>window.chosen)}
    const snap=async name=>{
      assert(await editor.evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.querySelector('.rd-content').scrollWidth<=e.querySelector('.rd-content').clientWidth+1),name+' overflows at '+width)
      await page.screenshot({path:out+'/'+lang+'-'+name+'-'+width+'.png'})
    }
    const tall=async(name,height=2400)=>{
      await page.setViewportSize({width,height})
      await snap(name)
      await page.setViewportSize({width,height:900})
    }
    if(lang==='ro'){
      // Every tab in Romanian, with all groups open.
      for(const [i,name] of ['match','art','map','heroes','shop','files','balance'].entries()){
        await editor.locator('nav button').nth(i).click()
        await editor.locator('details').evaluateAll(all=>all.forEach(d=>{d.open=true}))
        if(width>700)console.log(name+': '+(await editor.locator('.rd-content').evaluate(root=>[...new Set([...root.querySelectorAll('*')].flatMap(e=>
          [...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim())).filter(t=>/[a-z]{3}/i.test(t)))].join(' | '))).slice(0,9000))
        await tall(name,name==='heroes'?5200:2600)
      }
      await page.close()
      continue
    }
    // Rules
    await snap('match')
    await set('Tower HP',9000)
    await set('Tower armor',9999)
    await editor.getByText('The limits are 0 to 300.').waitFor()
    await open('Soldiers')
    await set('Soldier damage (%)',250)
    await open('Names')
    await set('Blue side','Rangerii')
    let s=await saved()
    assert.deepEqual(s.rules,{towerHp:9000,towerArmor:300,creepDamage:250})
    assert.deepEqual(s.names,{blue:'Rangerii'})
    await tall('rules')
    await editor.getByRole('button',{name:'Use the usual values'}).first().click()
    assert.deepEqual((await saved()).rules,{creepDamage:250})
    // Lanes
    await tab('Map')
    await choose('Mid lane','winding')
    assert.deepEqual((await saved()).roads,['top','winding','bottom'])
    await editor.getByRole('button',{name:'Draw the mid lane'}).click()
    const map=editor.getByRole('img',{name:'Top-down arena map'}).or(editor.locator('.rd-map svg')).first()
    const box=await map.boundingBox()
    await map.click({position:{x:box.width*.36,y:box.height*.5}})
    await map.click({position:{x:box.width*.5,y:box.height*.64}})
    await snap('draw')
    await editor.getByRole('button',{name:'Use this route'}).click()
    s=await saved()
    const drawn=s.roads.find(r=>typeof r!=='string')
    assert.equal(drawn.length,2)
    near(drawn[0],360,500);near(drawn[1],500,640)
    await tall('lanes',1500)
    // Towers: three on each lane, then the middle one goes with a tap on the map.
    await editor.getByRole('button',{name:'3 towers on each lane'}).click()
    assert.equal((await saved()).rules.towersPerLane,3)
    await editor.getByRole('button',{name:'erase'}).click()
    await map.scrollIntoViewIfNeeded()
    const middle=await page.evaluate(()=>[...document.querySelectorAll('.rd-map rect title')].find(t=>/^Blue top inner tower$/.test(t.textContent)).parentElement.getBoundingClientRect().toJSON())
    await page.mouse.click(middle.x+middle.width/2,middle.y+middle.height/2)
    await editor.getByText('One tower fewer on every lane, for both sides.').waitFor()
    s=await saved()
    assert.equal(s.rules.towersPerLane,2)
    assert.equal(await editor.locator('.rd-map rect title').count(),2*s.lanes*2)
    assert.equal(await editor.getByRole('button',{name:'2 towers on each lane'}).getAttribute('aria-pressed'),'true')
    await tall('towers',1500)
    // Heroes
    await tab('Heroes')
    await choose('Hero to edit','sable')
    await set('Attack damage',140)
    await set('Armor value',60)
    await open('Weapon powers')
    await set('Critical hits (%)',35)
    await choose('Hit effect','poison')
    await open('Abilities')
    const first=editor.locator('.rd-spell').first()
    await first.getByLabel('What it does').selectOption('frost')
    await first.getByLabel('Slows by (%)').fill('80')
    await first.getByLabel('Slows by (%)').press('Enter')
    await first.getByLabel('Second effect').selectOption('push')
    await open('Portrait')
    await choose('Framing','face')
    await choose('Frame','gold')
    s=await saved()
    const hero=s.customHeroes.find(h=>h.id==='sable')
    assert.equal(hero.damage,140);assert.equal(hero.armor,60)
    assert.deepEqual(hero.attack,{crit:35,effect:'poison'})
    assert.equal(hero.abilities[0].kind,'frost');assert.equal(hero.abilities[0].strength,80);assert.equal(hero.abilities[0].also.kind,'push')
    assert.deepEqual(hero.portrait,{framing:'face',frame:'gold'})
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-testid=portrait-preview] canvas[data-drawn=sable]')].length===2)
    await tall('hero',4600)
    await editor.getByRole('button',{name:'Restore the original'}).click()
    assert(!(await saved()).customHeroes?.length)
    await editor.getByRole('button',{name:'New hero from this one'}).click()
    s=await saved()
    assert.equal(s.customHeroes.length,1);assert(s.heroes.includes('sable-2'))
    // Shop
    await tab('Shop')
    await editor.getByRole('button',{name:'New item'}).click()
    await editor.getByRole('button',{name:'Add a bonus'}).click()
    await choose('When used','shield')
    await set('Shield points',900)
    s=await saved()
    assert.deepEqual(s.customItems[0].extra,[{stat:'hp',amount:100}])
    assert.equal(s.customItems[0].power,900)
    await tall('shop',1900)
    // Files keep everything
    await tab('Files')
    await editor.getByRole('button',{name:'Load module'}).click()
    await editor.getByText(/Loaded into the editor/).waitFor()
    assert.deepEqual((await saved()).roads,s.roads)
    assert.deepEqual(issues,[])
    await page.close()
  }
  console.log('Lane battle editor checked at two sizes')
}finally{await browser.close()}
