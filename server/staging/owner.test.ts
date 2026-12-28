import {buildSync} from 'esbuild'
import {createHash,randomBytes} from 'node:crypto'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {TOTP} from 'otpauth'
import {afterAll,beforeAll,expect,test} from 'vitest'

// Real accounts, sessions and authenticator checks in a new SQLite Durable
// Object per test. Only the provider's reply is simulated.
let mf:Miniflare
const invite=randomBytes(16).toString('hex')
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,platform:'browser',format:'esm',external:['node:crypto'],
    stdin:{resolveDir:process.cwd(),contents:`
      import {StudioStore} from './server/staging/accounts'
      export class Store extends StudioStore{
        constructor(ctx,env){super(ctx,env);this.db=ctx.storage.sql}
        async fetch(req){
          if(new URL(req.url).pathname==='/test/ledger')
            return Response.json(this.db.exec('SELECT success,held FROM ai_usage').toArray())
          return super.fetch(req)
        }
      }
      export default {fetch:(req,env)=>env.STUDIO.getByName(new URL(req.url).hostname).fetch(req)}
    `}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({
    cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    bindings:{ADMIN_MFA_KEY:randomBytes(32).toString('hex'),
      ADMIN_BOOTSTRAP:JSON.stringify({digest:createHash('sha256').update(invite).digest('hex'),expiresAt:Date.now()+3600000})},
    durableObjects:{STUDIO:{className:'Store',useSQLite:true,unsafeUniqueKey:'owner-tests'}},
  }))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

async function fixture(){
  const origin='https://'+crypto.randomUUID()+'.invalid/'
  const send=(path:string,cookie='',body?:object)=>mf.dispatchFetch(origin+path,{
    headers:{'Content-Type':'application/json','X-Visitor':'192.0.2.1',Cookie:cookie},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  const session=async(path:string,cookie:string,body:object)=>{
    const response=await send(path,cookie,body)
    expect(response.status,await response.clone().text()).toBe(200)
    return response.headers.get('Set-Cookie')!.split(';')[0]
  }
  const password=crypto.randomUUID()
  const signup=await session('api/signup','',{username:'boss',password})
  const {secret}=await (await send('api/admin/activate',signup,{password,code:invite})).json() as {secret:string}
  const otp=new TOTP({secret,period:30,digits:6,algorithm:'SHA1'})
  const owner=await session('api/admin/verify',signup,{password,token:otp.generate()})
  // The next code is inside the accepted window, so the test does not wait for it.
  const unlock=()=>session('api/admin/verify',owner,{password,token:otp.generate({timestamp:Date.now()+30000})})
  const ask=async(cookie:string,during:()=>Promise<unknown>)=>{
    const id=crypto.randomUUID(),chat={thread:crypto.randomUUID(),after:0,action:'discuss'},prompt='Plan a cave game'
    const reserved=await send('internal/reserve',cookie,{id,chat,dimension:'creative',prompt})
    expect(reserved.status,await reserved.clone().text()).toBe(200)
    await during()
    const settled=await send('internal/settle',cookie,{id,success:true,chat,prompt,reply:'Try glowing crystals.',
      usage:{inputTokens:1000,cachedTokens:0,outputTokens:100}})
    return {status:settled.status,thread:chat.thread,reply:await settled.json() as {messages?:unknown[];personalRemaining?:number}}
  }
  const ledger=async()=>(await send('test/ledger')).json()
  return {send,session,owner,unlock,ask,ledger}
}

test('unlocking the admin area keeps the owner\'s running answer',async()=>{
  const {send,owner,unlock,ask,ledger}=await fixture()
  let next=''
  const {status,reply,thread}=await ask(owner,async()=>{next=await unlock()})
  expect((await send('api/admin/session',owner)).status).toBe(200)
  expect(status).toBe(200)
  expect(reply.messages).toHaveLength(2)
  expect(reply.personalRemaining).toBeGreaterThan(0)
  expect(await (await send('api/studio-chat/'+thread,next)).json()).toMatchObject({messages:[{role:'user'},{role:'assistant',text:'Try glowing crystals.'}]})
  expect(await ledger()).toEqual([{success:1,held:0}])
})
test('a logout still discards the owner\'s answer and settles its cost',async()=>{
  const {send,owner,ask,ledger}=await fixture()
  const {status}=await ask(owner,async()=>expect((await send('api/logout',owner,{})).ok).toBe(true))
  expect(status).toBe(409)
  expect(await ledger()).toEqual([{success:0,held:0}])
})
test('another creator\'s ended session never recovers an answer',async()=>{
  const {send,session,ask}=await fixture()
  const password=crypto.randomUUID()
  const fox=await session('api/signup','',{username:'fox',password})
  await session('api/login','',{username:'fox',password})
  const {status}=await ask(fox,()=>send('api/logout',fox,{}))
  expect(status).toBe(409)
})
