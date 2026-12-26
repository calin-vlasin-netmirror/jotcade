// Two temporary player accounts, one guest, and a private, unlisted 1v1 QA release.
// Only the normal match server may settle the result. No seeded ratings or admin tools.
import assert from 'node:assert/strict'
import {arenaLab} from './arena-lab.mjs'
import {buildSync} from 'esbuild'

const live=process.argv.includes('--staging')
const pick=buildSync({entryPoints:['src/arena/catalog.ts'],bundle:true,format:'esm',write:false})
const {heroes}=await import('data:text/javascript;base64,'+Buffer.from(pick.outputFiles[0].contents).toString('base64'))
const image=label=>'.tmp/rating-'+(live?'staging-':'local-')+label+'.png'
const id=(p,n)=>p.getByTestId('arena-'+n)
const only=process.argv.includes('--queue-only')
await arenaLab(live,async({context,issues,publish,register,api})=>{
  // Make a short test match by using ordinary creator settings. A strong ranged
  // fighter takes the lane after a disconnect. This fixture is not a balance run.
  const {path,slug}=await publish({teamSize:1,lanes:1,minutes:5,fog:false,difficulty:'hard',startingGold:1800,
    waveSeconds:12,towerPower:50,rules:{creeps:8,towerHp:500,coreHp:1000},
    customHeroes:[{...heroes[1],hp:1800,damage:120,speed:85,range:155,armor:60,attackSpeed:2.5}]})
  const one=await register(),two=await register(),guest=await context()
  const pages=[]
  const standings=ctx=>api(ctx,'/api/arena',{slug,mode:'rankings'})
  const open=async(ctx,phone=false)=>{
    const page=await ctx.newPage()
    pages.push(page)
    page.setDefaultTimeout(14000)
    if(phone)await page.setViewportSize({width:390,height:844})
    page.on('pageerror',e=>issues.push(e.name))
    await page.goto(path)
    await id(page,'quick').waitFor()
    return page
  }
  let phase='initial'
  try{
    const [host,opponent,visitor]=await Promise.all([open(one),open(two),open(guest,true)])
    assert.deepEqual((await standings(one)).self,{rating:1000,wins:0,losses:0})
    assert.equal((await standings(guest)).self,null)
    phase='enrollment'
    await host.getByRole('button',{name:'Sable',exact:true}).click()
    await id(host,'quick').click()
    await id(host,'queue').waitFor()
    assert.equal(await id(host,'queue-rating').innerText(),'1000')
    assert.equal(await id(host,'queue-range').innerText(),'±100')
    await host.screenshot({path:image('queue')})
    await id(visitor,'quick').click()
    await id(visitor,'queue').waitFor()
    assert.match(await id(visitor,'rating-status').innerText(),/guest|unranked/i)
    await visitor.screenshot({path:image('guest')})
    phase='range'
    await host.getByText('±250',{exact:true}).waitFor()
    assert.equal(await id(host,'board').count(),0,'Guest must not occupy a rated seat')
    await visitor.close()
    phase='matching'
    await id(opponent,'quick').click()
    for(const p of [host,opponent]){
      await id(p,'board').waitFor()
      assert.equal(await id(p,'rating-status').getAttribute('data-rated'),'true')
    }
    await opponent.screenshot({path:image('playing')})
    console.log('Guest isolation, widening search and two authenticated opponents passed.')
    if(only)return
    phase='settlement'
    await host.close()
    // Disconnected seat is controlled by the bot. Wait for an actual server
    // outcome and the resulting rating delta (no direct server test hook).
    await id(opponent,'rating-delta').waitFor({timeout:145000})
    const first=await standings(one),second=await standings(two)
    assert.deepEqual(first.rankings,second.rankings)
    assert.equal(first.rankings.length,2)
    assert.deepEqual(first.rankings.map(r=>[r.rating,r.wins,r.losses]),[[1016,1,0],[984,0,1]])
    assert.equal(first.self.rating+second.self.rating,2000)
    assert.equal(Number(await id(opponent,'rating-delta').innerText()),second.self.rating-1000)
    await opponent.screenshot({path:image('result')})
    console.log('Standalone 1v1 settled, leaderboard updated once at 1016 and 984.')
    phase='requeue'
    await opponent.reload()
    await id(opponent,'quick').click()
    await id(opponent,'queue').waitFor()
    assert.equal(Number(await id(opponent,'queue-rating').innerText()),second.self.rating)
    await opponent.screenshot({path:image('requeue')})
    console.log('Persisted rating loaded into next queue.')
  }catch(error){
    console.log('Failed during',phase)
    for(const [n,page] of pages.entries())if(!page.isClosed())await page.screenshot({path:image('error-'+n)}).catch(()=>{})
    throw error
  }finally{
    for(const p of pages)if(!p.isClosed())await p.close()
  }
})
