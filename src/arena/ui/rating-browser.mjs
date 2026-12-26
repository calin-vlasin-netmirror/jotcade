// Local, deterministic network fixtures exercise the real player hook, renderer
// and real balance worker. Use the room integration tests for live matchmaking.
import {build} from 'esbuild'
import {chromium,webkit} from '@playwright/test'
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
const full=process.argv.includes('--full')

async function bundle(contents){
  return (await build({bundle:true,write:false,jsx:'automatic',format:'esm',loader:{'.css':'empty','.wav':'dataurl'},
    define:{'import.meta.env.MODE':'"staging"','process.env.NODE_ENV':'"production"'},
    stdin:{resolveDir:process.cwd(),loader:'tsx',contents}})).outputFiles[0].text
}
const js=await bundle(`
  import {createRoot} from 'react-dom/client'
  import {defaultArena,createArena} from './src/arena'
  import {ARENA_ENGINE} from './src/arena/net/protocol'
  import ArenaPlayer from './src/arena/ui/ArenaPlayer'
  import Director from './src/arena/studio/Director'
  const twoLanes=location.search==='?two-lanes'
  const spec=location.search==='?full'?defaultArena():twoLanes
    ? {...defaultArena(),minutes:5,teamSize:4,lanes:2,theme:'neon'}
    : {...defaultArena(),minutes:5,teamSize:2}
  window.fixture={engine:ARENA_ENGINE,state:createArena(spec,45,{0:spec.heroes[0]})}
  createRoot(document.getElementById('root')).render(location.search&&!twoLanes
    ? <Director spec={spec} close={()=>{}} simulations={location.search==='?full'?100:10} discuss={summary=>window.summary=summary} preview={()=>{}}/>
    : <ArenaPlayer spec={spec} title="Riftbound" release="sample" releaseNumber={3}/>)
`)
const worker=await bundle("import './src/arena/studio/balance.worker'")
const css=['style','arena/ui/arena','arena/ui/rating','arena/studio/director','arena/studio/balance'].map(n=>readFileSync('src/'+n+'.css','utf8')).join('\n')
for(const engine of [chromium,webkit]){
  const browser=await engine.launch()
  try{
    const page=await browser.newPage()
    const errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    page.setDefaultTimeout(12000)
    const code='ABCDEF234567'
    let socket,self=null
    await page.routeWebSocket('**/api/arena?*',ws=>{socket=ws})
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url())
      if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style><div id="root"></div><script type="module" src="play.js"></script>'})
      if(url.pathname==='/play.js')return route.fulfill({contentType:'text/javascript',body:js})
      if(url.pathname==='/balance.worker.ts')return route.fulfill({contentType:'text/javascript',body:worker})
      if(url.pathname==='/api/arena'){
        if(route.request().postDataJSON().mode==='rankings')return route.fulfill({json:{rankings:[],self}})
        return route.fulfill({json:{code,ticket:'fixture',engine:await page.evaluate(()=>window.fixture.engine)}})
      }
      if(url.pathname==='/api/play/sample')return route.fulfill({json:{ok:true}})
      return route.abort()
    })
    const id=k=>page.getByTestId('arena-'+k)
    const btn=k=>page.getByRole('button',{name:k,exact:true})
    async function shot(label){
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+label)
      if(engine===chromium)await page.screenshot({path:'.tmp/arena-'+label+'.png',fullPage:true})
    }
    for(const [width,height,eligible] of [[1180,960,true],[375,812,false],[320,720,true]]){
      await page.setViewportSize({width,height})
      socket=null
      self=eligible?{wins:3,losses:2,rating:1075}:null
      await page.goto('https://arena.test/'+(width===375?'?two-lanes':''))
      const state=await page.evaluate(()=>window.fixture.state)
      const side=state.spec.teamSize
      if(width===375)assert.match(await page.locator('.rf-head').textContent(),/4v4 · 2 lanes/)
      await id('rankings').click()
      if(eligible)assert((await id('self').textContent()).includes('1075'))
      await btn('Close').click()
      await id('quick').click()
      for(let i=0;!socket&&i<100;i++)await page.waitForTimeout(20)
      assert(socket)
      const players=[0,side].map(seat=>({seat,connected:true,hero:state.units[seat].hero}))
      const info={seconds:15,opponents:1,rating:self?.rating??1000,range:250,ranked:false,eligible}
      const lobby={type:'lobby',starts:Date.now()+15000,host:false,quick:true,code,seat:0,people:players,matchmaking:info}
      const send=msg=>socket.send(JSON.stringify(msg))
      send(lobby)
      await id('queue').waitFor()
      assert.equal(await page.locator('.rf-teams .rf-row').count(),side*2)
      assert.equal(await id('queue-rating').textContent(),String(info.rating))
      assert.equal(await id('queue-range').textContent(),'±250')
      assert.equal(await id('rating-status').textContent(),eligible?'Signed in':'Guest · Unranked')
      await shot('queue-'+width)
      info.range=400;info.seconds=10
      send(lobby)
      await page.getByText('±400',{exact:true}).waitFor()
      info.ranked=eligible;info.seconds=0
      send(lobby);send({type:'frame',state})
      await id('board').waitFor()
      assert.equal(await id('rating-status').textContent(),eligible?'Rated':'Guest · Unranked')
      await shot('rated-'+width)
      send({type:'frame',state:{...state,winner:0}})
      if(eligible){info.delta=14;info.rating=1089;send(lobby)}
      await id('rating-result').waitFor()
      if(eligible)assert.equal(await id('rating-delta').textContent(),'+14')
      else assert.equal(await id('rating-delta').count(),0)
      await shot('rating-result-'+width)
      await btn('Back to heroes').click()
      assert.deepEqual(errors,[])
      console.log(engine.name(),width,'quick match and results passed')
    }
    for(const width of [375,1180]){
      await page.setViewportSize({width,height:900})
      await page.goto('https://arena.test/?editor')
      await btn('Use results in chat').waitFor({timeout:50000})
      assert.equal(await page.getByTestId('balance-pairs').textContent(),'5 mirrored pairs')
      assert(await page.locator('.rd-content').evaluate(n=>n.scrollWidth<=n.clientWidth+1))
      await shot('report-'+width)
      await btn('Use results in chat').click()
      assert.match(await page.evaluate(()=>window.summary),/5 complete side-swapped/)
      await page.getByTestId('balance-100').click()
      await btn('Stop').click()
      await page.getByTestId('balance-1').click()
      await btn('Use results in chat').waitFor()
      assert.equal(await page.getByTestId('balance-pairs').textContent(),'0 mirrored pairs')
      assert.deepEqual(errors,[])
      console.log(engine.name(),width,'balance worker and chat passed')
    }
    if(full&&engine===chromium){
      const start=Date.now()
      await page.goto('https://arena.test/?full')
      await btn('Use results in chat').waitFor({timeout:240000})
      assert.equal(await page.getByTestId('balance-pairs').textContent(),'50 mirrored pairs')
      await shot('full-results')
      await page.getByLabel('Order hero results').selectOption('rate')
      await page.locator('.rb-line select').evaluate(el=>el.scrollIntoView({block:'start'}))
      await shot('full-roster')
      await btn('Use results in chat').click()
      const data=await page.evaluate(()=>window.summary)
      assert.match(data,/50 complete side-swapped/)
      assert(data.length<=2400)
      assert.deepEqual(errors,[])
      console.log(engine.name(),'Full balance report',Date.now()-start,'ms',data)
    }
  }finally{await browser.close()}
}
