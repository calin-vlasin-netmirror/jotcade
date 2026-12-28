import {createHash} from 'node:crypto'
import {buildSync} from 'esbuild'
import {convertV4MiniflareOptions,Miniflare} from 'miniflare'
import {afterAll,beforeAll,expect,test} from 'vitest'
import {spaceSample} from '../../src/game2d/samples'

// The real site Worker and StudioStore. Switching the gate restarts the store
// on the same database, as a deployment does. The AI service is a fixture.
let mf:Miniflare
const digest=createHash('sha256').update('fixture:local').digest('hex')
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],stdin:{resolveDir:process.cwd(),contents:`
    import site,{StudioStore} from './server/staging/site'
    let access
    export class TestStore{
      constructor(state,env){this.state=state;this.env=env}
      async fetch(req){
        const path=new URL(req.url).pathname
        if(!this.store||this.access!==access){
          this.access=access
          this.store=new StudioStore(this.state,{...this.env,STAGING_TEST_MODE:'open',STAGING_ACCESS:access})
        }
        if(path==='/test/sql')return Response.json(this.state.storage.sql.exec((await req.json()).sql).toArray())
        return this.store.fetch(req)
      }
    }
    export default {async fetch(req,env,ctx){
      const url=new URL(req.url),store=env.STUDIO.getByName(url.hostname)
      if(url.pathname==='/test/access'){access=(await req.json()).access;return Response.json({})}
      if(url.pathname.startsWith('/test/'))return store.fetch(req)
      return site.fetch(new Request('https://staging.jotcade.com'+url.pathname+url.search,req),{
        STAGING_TEST_MODE:'open',STAGING_ACCESS:access,
        STAGING_LOGIN:JSON.stringify({digest:'${digest}',expiresAt:Date.now()+60000}),
        ASSETS:{fetch:async()=>new Response('page')},STUDIO:{getByName:()=>store},
        BLENDER:{fetch:async()=>new Response(null,{status:429})},
        GENERATOR:{fetch:async input=>input.method==='GET'?Response.json({enabled:true,remaining:30}):
          Response.json({config:${JSON.stringify(spaceSample)},remaining:30},{headers:{'X-Jotcade-Metering':JSON.stringify({inputTokens:1000,outputTokens:100,cachedTokens:0})}})},
      },ctx)
    }}
  `}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    durableObjects:{STUDIO:{className:'TestStore',useSQLite:true,unsafeUniqueKey:'open-access'}}}))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

const gate='Basic '+btoa('fixture:local')
function fixture(){
  const base='https://'+crypto.randomUUID()+'.invalid'
  const send=(path:string,body?:object,cookie='',extra:Record<string,string>={})=>mf.dispatchFetch(base+path,{
    headers:{origin:'https://staging.jotcade.com',cookie,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID(),...extra},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{}),
  })
  const enter=async(username:string,path='/api/signup',extra:Record<string,string>={})=>{
    const r=await send(path,{username,password:'a long test phrase '+username},'',extra)
    expect(r.status,path+' '+username).toBe(200)
    return r.headers.get('set-cookie')!.split(';')[0]
  }
  const json=async(r:Promise<{json():Promise<unknown>}>)=>await (await r).json() as Record<string,unknown>
  const build=(cookie:string)=>send('/api/preview',{prompt:'Make a space game',mode:'world',dimension:'2d'},cookie)
  return {send,enter,json,build,open:(access?:string)=>send('/test/access',{access}),sql:(sql:string)=>json(send('/test/sql',{sql})) as unknown as Promise<Record<string,unknown>[]>}
}

test('without the gate anyone can enter, and only invited creators keep unlimited AI',async()=>{
  const {send,enter,json,build,open,sql}=fixture()
  await open()
  for(const path of ['/','/my-games','/studio','/api/preview','/api/session','/campaigns/new'])expect((await send(path)).status,path).toBe(401)
  const invited=await enter('early_creator','/api/signup',{authorization:gate})
  // A public player account existed before, but it was never invited to create.
  await enter('early_player','/api/player/signup')
  expect(await json(send('/api/preview',undefined,invited,{authorization:gate}))).toMatchObject({unlimited:true})

  await open('public')
  for(const path of ['/','/my-games','/studio','/campaigns/new','/api/preview','/api/session','/admin'])expect((await send(path)).status,path).toBe(200)
  expect((await send('/.dev.vars')).status).toBe(404)
  // Every account check stays in place.
  expect((await send('/api/games')).status).toBe(401)
  expect((await send('/api/admin')).status).not.toBe(200)
  expect((await build('')).status).toBe(401)
  expect((await send('/api/games',{},'',{origin:'https://example.org'})).status).toBe(403)

  // An expired or wrong staging login is ignored instead of locking people out.
  expect((await send('/','' as never,'',{authorization:'Basic '+btoa('old:login')})).status).toBe(200)
  expect(await json(send('/api/preview',undefined,invited))).toMatchObject({unlimited:true})
  expect((await build(invited)).status).toBe(200)

  const stranger=await enter('new_creator')
  const promoted=await enter('early_player','/api/login')
  for(const cookie of [stranger,promoted,'']){
    const state=await json(send('/api/preview',undefined,cookie))
    expect(state.unlimited).toBeUndefined()
  }
  expect(await json(send('/api/preview',undefined,stranger))).toMatchObject({enabled:true,personalRemaining:5})
  const first=await json(build(stranger))
  expect(first).toMatchObject({personalRemaining:4});expect(first.unlimited).toBeUndefined()

  // Everybody shares one budget. It never stops an invited creator.
  await sql('UPDATE ai_policy SET daily=5000')
  const refused=await build(stranger)
  expect(refused.status).toBe(429)
  expect(await refused.json()).toEqual({error:'The staging budget cannot cover another generation.'})
  expect((await build(promoted)).status).toBe(429)
  expect((await build(invited)).status).toBe(200)

  // The header is only trusted from the site, which checks the login first.
  await enter('pretender','/api/signup',{'X-Tester':'1'})
  await enter('wrong_login','/api/signup',{authorization:'Basic '+btoa('fixture:wrong')})
  const tester=await enter('new_tester','/api/signup',{authorization:gate})
  expect(await json(send('/api/preview',undefined,tester))).toMatchObject({unlimited:true})
  expect(await sql('SELECT username FROM open_testers ORDER BY username')).toEqual([{username:'early_creator'},{username:'new_tester'}])

  // Reopening or restarting never promotes accounts that were made since.
  await open();await send('/explore');await open('public')
  expect((await json(send('/api/preview',undefined,stranger))).unlimited).toBeUndefined()

  // A freed name does not hand its access to the next person.
  expect((await send('/api/account/delete',{password:'a long test phrase early_creator'},invited)).status).toBe(200)
  const next=await enter('early_creator')
  expect((await json(send('/api/preview',undefined,next))).unlimited).toBeUndefined()
},30000)

test('strangers get the free contest plan and a few file conversions',async()=>{
  const {send,enter,json,open}=fixture()
  await open()
  const invited=await enter('early_host','/api/signup',{authorization:gate})
  await open('public')
  const stranger=await enter('new_host')
  const plan=async(cookie:string)=>JSON.stringify(await json(send('/api/campaigns',{action:'list'},cookie)))
  expect(await plan(invited)).toContain('50000')
  expect(await plan(stranger)).not.toContain('50000')
  const convert=async(cookie:string)=>{
    const r=await send('/api/blender',{},cookie)
    return r.status+' '+(await r.json() as {error:string}).error
  }
  expect(await convert('')).toBe('401 Sign in to export.')
  const answers=[];for(let i=0;i<7;i++)answers.push(await convert(stranger))
  expect(answers.slice(0,6).every(a=>!a.startsWith('429'))).toBe(true)
  expect(answers[6]).toContain('429 You have reached the export limit')
  for(let i=0;i<8;i++)expect(await convert(invited)).not.toContain('export limit')
},30000)

test('one network cannot create creator accounts without end',async()=>{
  const {send,enter,open}=fixture()
  await open('public')
  for(let i=0;i<8;i++)await enter('bulk_'+i)
  expect((await send('/api/signup',{username:'bulk_8',password:'a long test phrase'})).status).toBe(429)
},30000)
