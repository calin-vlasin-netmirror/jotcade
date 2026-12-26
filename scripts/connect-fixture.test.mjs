import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {buildSync} from 'esbuild'
import {Miniflare,Response,convertV4MiniflareOptions} from 'miniflare'
import {createFixture} from './connect-fixture.mjs'
import target from '../server/staging/stripeSandbox.json' with {type:'json'}

// Use the deployed route code and an ephemeral SQLite store. Any attempt to
// contact an external service must fail even if a local secret file is present.
test('only owner opt-in enables Club and sponsorships for that release, with no payment or grant',async()=>{
  const script=buildSync({entryPoints:['server/staging/site.ts'],bundle:true,write:false,format:'esm',
    platform:'browser',external:['node:*']}).outputFiles[0].text
  const login={username:'test',password:randomUUID()}
  let outbound=0,removed=0,playerHeaders
  const local=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',
    compatibilityFlags:['nodejs_compat'],durableObjects:{STUDIO:{className:'StudioStore',useSQLite:true,unsafeUniqueKey:'connect-fixture'}},
    bindings:{
      STAGING_LOGIN:JSON.stringify({expiresAt:Date.now()+120000,
        digest:createHash('sha256').update(login.username+':'+login.password).digest('hex')}),
      STRIPE_TEST_SECRET:'sk_test_mock',STRIPE_TEST_SIGNING:'whsec_club',STUDIO_TEST_SIGNING:'whsec_studio',
      STRIPE_TEST_DESTINATIONS:JSON.stringify({sandboxCreator:'acct_testSandbox'}),
      STRIPE_TEST_CATALOG:JSON.stringify({account:target.account,portal:'bpc_mock',
        prices:{pack:'price_pack',studio:'price_studio',creator:'price_creator',pro:'price_pro'}}),
    },outboundService:()=>{outbound++;return new Response(null,{status:403})}}))
  const send=async(url,options)=>{
    const {origin,pathname}=new URL(url)
    assert.equal(origin,target.site)
    assert.equal(options.redirect,'error')
    if(pathname.startsWith('/api/play'))assert.equal(options.headers.Authorization,undefined)
    if(pathname==='/api/player/sponsors')playerHeaders=options.headers
    const result=await local.dispatchFetch(url,options)
    if(pathname.endsWith('account/delete')&&result.ok)removed++
    return result
  }
  try{
    const fixture=await createFixture({send,login})
    assert.match(fixture.gameId,/^[a-f0-9-]{36}$/)
    const verify=async(f,enabled)=>{
      const club=await f.clubStatus()
      const sponsor=await f.sponsorStatus()
      assert.equal(club.enabled,enabled)
      assert.equal(club.active,false)
      assert.equal(sponsor.ready,enabled)
      assert.equal(sponsor.canBook,enabled)
      assert.equal(sponsor.active,null)
      assert.equal((await f.earnings()).rows.length,0)
    }
    await verify(fixture,false)
    const denied=await send(target.site+'/api/player/sponsors',{method:'POST',headers:playerHeaders,redirect:'error',
      body:JSON.stringify({action:'connect',slug:fixture.slug,release:1,enabled:true})})
    assert.equal(denied.status,403)
    await assert.rejects(fixture.clubCheckout(),/membership.*got 503/)
    await assert.rejects(fixture.sponsorCheckout(),/sponsors.*got 403/)
    assert.equal((await fixture.connect()).ok,true)
    await verify(fixture,true)
    const other=await createFixture({send,login})
    assert.notEqual(other.gameId,fixture.gameId)
    await verify(other,false)
    await other.cleanup()
    assert.equal((await fixture.connect(false)).ok,true)
    await verify(fixture,false)
    await fixture.cleanup()
    await fixture.cleanup()
    assert.equal(removed,4)
    await assert.rejects(createFixture({login,send:async(url,options)=>{
      if(url.endsWith('/games/exchange'))return new Response(null,{status:409})
      return send(url,options)
    }}),/games\/exchange.*got 409/)
    assert.equal(removed,6)
    assert.equal(outbound,0)
  }finally{await local.dispose()}
})
