// Real local Studio, exchange, license checks and private drafts. Ephemeral SQLite.
// No external API, card, Stripe session or creator account is used.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

const source=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  export {creativeWorld} from './src/creative/project'
  export {rally} from './src/creative/free/examples'
  export {newNode,defaultScene,writeScene} from './src/studio3d/scene'
`},bundle:true,write:false,format:'esm'})
const {creativeWorld,rally,newNode,defaultScene,writeScene}=await import('data:text/javascript;base64,'+Buffer.from(source.outputFiles[0].contents).toString('base64'))
const issues=[]
const {local,origin,login}=await creativeLocal(()=>assert.fail('Unexpected generation'),issues,{
  assetDirectory:process.env.JOTCADE_MARKET_ASSETS,siteBundle:process.env.JOTCADE_MARKET_SITE,
})
let browser
const button=(scope,name)=>scope.getByRole('button',{name,exact:true})
const post=async(page,path,data)=>{
  const response=await page.request.post(path,{headers:{Origin:origin},data})
  assert.equal(response.status(),200,response.ok()?'':await response.text())
  return response.json()
}
async function create(username,nodes){
  const page=await browser.newPage({baseURL:origin,ignoreHTTPSErrors:true,httpCredentials:{...login,origin,send:'always'},
    serviceWorkers:'block',viewport:{width:1420,height:930}})
  page.setDefaultTimeout(16000)
  page.on('pageerror',err=>issues.push(err.message))
  await post(page,'/api/signup',{username,password:randomUUID()})
  const config=writeScene(creativeWorld(rally),{...defaultScene(),nodes})
  const {game}=await post(page,'/api/games',{draft:{title:username+' canyon',description:'Drive to the finish.',config,prompt:''}})
  return {page,id:game.id}
}
async function market({page,id}){
  await page.goto('/studio/'+id)
  await page.getByTestId('studio3d-open').click()
  const editor=page.locator('.j3-editor')
  await editor.getByTestId('market-open').click()
  const dialog=page.getByRole('dialog',{name:'3D marketplace'})
  await button(dialog,'Browse').waitFor()
  await page.keyboard.press('Escape')
  await dialog.waitFor({state:'hidden'})
  await editor.getByTestId('market-open').click()
  await button(dialog,'Browse').waitFor()
  return dialog
}
try{
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  const seller=await create('dusk_team',[{...newNode('tower','spire'),name:'Twilight spire'},{...newNode('light','torch'),parent:'spire'}])
  await post(seller.page,'/api/games/'+seller.id+'/publish',{visibility:'public',version:1})
  const store=await market(seller)
  await button(store,'List').click()
  await store.getByLabel('Object and children').selectOption('spire')
  await store.getByLabel(/I own the rights/).check()
  await button(store,'List on staging').click()
  await store.getByText('Listing saved. Check Browse.').waitFor()
  await seller.page.close()
  const buyer=await create('valley_team',[newNode('tree','spire')])
  const {page}=buyer
  const browse=await market(buyer)
  await browse.getByLabel('Product type').selectOption('prefab')
  await browse.getByRole('searchbox').fill('twilight')
  await browse.getByText(/Includes.*Twilight spire/).waitFor()
  await page.setViewportSize({width:390,height:844})
  assert(await browse.evaluate(d=>d.scrollWidth<=d.clientWidth+2))
  await page.screenshot({path:'.tmp/studio-market-mobile.png'})
  await browse.getByRole('button',{name:/^(Buy|Unlock) for 100 coins/}).click()
  await button(browse,'Add object').waitFor()
  await button(browse,'Library').click()
  await button(browse,'Add object').click()
  await browse.waitFor({state:'hidden'})
  await page.setViewportSize({width:1420,height:930})
  await page.getByTestId('studio3d-preview').click()
  await button(page,'Apply changes').click()
  await page.getByText('Changes saved to your private draft.').waitFor()
  const saved=await (await page.request.get('/api/games/'+buyer.id)).json()
  const nodes=saved.game.config.creative.studio.nodes
  assert.equal(nodes.length,3)
  assert.notEqual(nodes[0].id,nodes[1].id)
  assert.equal(nodes[1].name,'Twilight spire')
  assert.equal(nodes[1].id,nodes[2].parent)
  assert(nodes[1].license&&nodes[1].license===nodes[2].license)
  const wallet=await post(page,'/api/games/exchange',{action:'browse'})
  assert.equal(wallet.wallet.coins,900)
  assert.equal(wallet.studioPacks[0].offer,nodes[1].license)
  assert.deepEqual(issues,[])
  console.log('3D marketplace passed. Published hierarchy, mobile search, test coins, licensed library, ID remap and applied private revision.')
}catch(error){
  for(const [i,page] of browser?.contexts().flatMap(c=>c.pages()).entries()??[])
    await page.screenshot({path:'.tmp/studio-market-error-'+i+'.png'}).catch(()=>{})
  console.error(issues)
  throw error
}finally{
  await browser?.close()
  await local.dispose()
}
