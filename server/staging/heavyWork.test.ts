import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {afterAll,beforeAll,describe,expect,it} from 'vitest'
import {buildKit,starterSpec} from '../../src/kits'
import {playKit} from '../../src/kits/bots'
import {startingSettings,type Contest} from '../../src/campaigns/spec'
import {encode} from '../../src/creative/tape'
import {askStore,checkRound,doJob,freshSalt,hashPassword,isNeeded,mayBeHeavy,unpack,withOffer,type Done} from './heavyWork'

const project=buildKit({...starterSpec('catch'),seconds:20})
const good=playKit('catch',project,{check:false})
const tape=good.tape.map(encode).join('')

describe('work of the store',()=>{
  it('is done in place when nobody offers to do it',()=>{
    expect(hashPassword('a long password','00')).toMatch(/^[a-f0-9]{64}$/)
    expect(checkRound(project,tape)).toEqual({tick:good.tick,score:good.score,status:good.status})
    expect(checkRound(project,'####')).toBeNull()
  })
  it('stops the request, and goes on with the result of exactly this work',()=>{
    const done:Done={results:{}},before=hashPassword('one','aa')
    const first=withOffer(done,()=>hashPassword('one','aa'))
    if(!isNeeded(first))throw Error('The store did the work itself.')
    expect(first.job).toEqual({kind:'hash',password:'one',salt:'aa'})
    done.results[first.key]=doJob(first.job)
    expect(withOffer(done,()=>hashPassword('one','aa'))).toBe(before)
    // The result says nothing about another password, another salt or another round.
    for(const other of [():unknown=>hashPassword('two','aa'),()=>hashPassword('one','ab'),()=>checkRound(project,tape)?.score])
      expect(isNeeded(withOffer(done,other))).toBe(true)
    // An offer ends with its request.
    expect(hashPassword('one','aa')).toBe(before)
  })
  it('keeps the salt of a new password while the request is repeated',()=>{
    const first=withOffer({results:{}},()=>hashPassword('new',freshSalt()))
    if(!isNeeded(first))throw Error('The store did the work itself.')
    expect(first.salt).toMatch(/^[a-f0-9]{32}$/)
    const again=withOffer({results:{[first.key]:doJob(first.job)},salt:first.salt},()=>[freshSalt(),hashPassword('new',freshSalt())])
    expect(again).toEqual([first.salt,hashPassword('new',first.salt!)])
    expect(freshSalt()).not.toBe(first.salt)
  })
  it('passes every other error on and withdraws the offer',()=>{
    expect(()=>withOffer({results:{}},()=>{throw Error('broken')})).toThrow('broken')
    expect(hashPassword('x','00')).toMatch(/^[a-f0-9]{64}$/)
  })
  it('names the requests that may need it',()=>{
    for(const path of ['/api/login','/api/signup','/api/player/login','/api/account/delete','/api/player/account/delete','/api/auth/reset',
      '/api/reviews/rooftop-runner/finish','/api/player/progress/rooftop-runner','/api/player/progress/u/'+'a'.repeat(32),'/api/c/summer-1'])expect(mayBeHeavy(path),path).toBe(true)
    for(const path of ['/api/explore','/api/games','/api/builds','/api/auth/forgot','/internal/google','/api/play/x'])expect(mayBeHeavy(path),path).toBe(false)
  })
  it('refuses a body that is too large and a store that never gets enough',async()=>{
    const post=(body:string)=>new Request('https://x.invalid',{method:'POST',body})
    let asked=0
    const never=async()=>{asked++;return Response.json({key:String(asked),job:{kind:'hash',password:'x',salt:'00'}},{headers:{'X-Work':'needed'}})}
    expect((await askStore(post('x'.repeat(4_000_000)),never)).status).toBe(413)
    expect(asked).toBe(0)
    expect((await askStore(post('{}'),never)).status).toBe(503)
    expect(asked).toBe(4)
  })
  it('reads only a complete package',()=>{
    expect(unpack({body:'{}',done:{results:{}}})).toEqual({body:'{}',done:{results:{}}})
    for(const wrong of [null,{},{body:'{}'},{body:{},done:{results:{}}},{body:'{}',done:null},{body:'{}',done:{}}])expect(unpack(wrong)).toBeNull()
  })
})

// The real site in front of the real store. A store that hashes or replays by itself fails here.
let mf:Miniflare
const origin='https://heavy.invalid'
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],stdin:{resolveDir:process.cwd(),contents:`
    import site from './server/staging/site'
    import {StudioStore} from './server/staging/accounts'
    export class TestStore extends StudioStore{
      constructor(state,env){super(state,env);this.db=state.storage.sql;this.log=[]}
      async fetch(req){
        const path=new URL(req.url).pathname
        if(path==='/test/log')return Response.json(this.log.splice(0))
        if(path==='/test/hits')return Response.json(this.db.exec('SELECT hits FROM attempts').toArray().map(r=>r.hits))
        if(path==='/test/age'){this.db.exec('UPDATE campaign_rounds SET started=started-60000');return Response.json({})}
        const helper=req.headers.get('X-Work'),answer=await super.fetch(req)
        this.log.push([path,helper,answer.headers.get('X-Work')])
        return answer
      }
    }
    export default {fetch(req,env){
      const url=new URL(req.url)
      if(url.pathname.startsWith('/test/'))return env.STUDIO.getByName('private-v1').fetch(req)
      return site.fetch(req,{...env,STUDIO:{getByName:()=>env.STUDIO.getByName('private-v1')}})
    }}
  `}}).outputFiles[0].text.replaceAll('https://staging.jotcade.com',origin)
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    bindings:{STAGING_ACCESS:'public'},durableObjects:{STUDIO:{className:'TestStore',useSQLite:true,unsafeUniqueKey:'heavy'}}}))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

const send=(path:string,body?:object,headers:Record<string,string>={})=>mf.dispatchFetch(origin+path,{
  headers:{'Content-Type':'application/json',Origin:origin,...headers},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
const log=async()=>await (await send('/test/log')).json() as [string,string|null,string|null][]
const password='a password for tests'

describe('site and store together',()=>{
  it('creates an account, signs in and refuses a wrong password without work in the store',async()=>{
    const made=await send('/api/signup',{username:'heavy_one',password})
    expect(made.status).toBe(200)
    expect(made.headers.get('X-Work')).toBeNull()
    expect(await log()).toEqual([['/api/signup','ask','needed'],['/api/signup','done',null]])
    expect((await send('/api/login',{username:'heavy_one',password})).status).toBe(200)
    expect(await log()).toEqual([['/api/login','ask','needed'],['/api/login','done',null]])
    for(const wrong of [{username:'heavy_one',password:password+'!'},{username:'nobody_here',password}]){
      const refused=await send('/api/login',wrong)
      expect([refused.status,await refused.json()]).toEqual([401,{error:'Incorrect username or password.'}])
      // Both take the same way, so the answer does not tell which names exist.
      expect(await log()).toEqual([['/api/login','ask','needed'],['/api/login','done',null]])
    }
    // A request that is refused before that point needs no work.
    expect((await send('/api/signup',{username:'heavy_one',password})).status).toBe(409)
    expect(await log()).toHaveLength(1)
  })
  it('counts each attempt once and does not listen to a visitor who claims to have done the work',async()=>{
    const before=await (await send('/test/hits')).json() as number[]
    await send('/api/login',{username:'heavy_one',password:'something else here'})
    const after=await (await send('/test/hits')).json() as number[]
    expect(after.reduce((a,b)=>a+b,0)-before.reduce((a,b)=>a+b,0)).toBeLessThanOrEqual(2)
    await log()
    const packed={body:JSON.stringify({username:'heavy_one',password:'wrong'}),done:{results:{}}}
    expect((await send('/api/login',packed,{'X-Work':'done'})).status).not.toBe(200)
    expect((await log()).every(([,helper])=>helper==='ask')).toBe(true)
  })
  it('checks a finished contest round outside the store and saves the same score',async()=>{
    const cookie=(await send('/api/signup',{username:'heavy_host',password})).headers.get('Set-Cookie')!.split(';')[0]
    const json=async<T,>(answer:ReturnType<typeof send>)=>{const r=await answer,data=await r.json();expect({status:r.status,data}).toMatchObject({status:200});return data as T}
    const settings={...startingSettings(Date.now()-3600000),name:'Summer Catch',organiser:'Corner Bakery',rules:'Play as often as you like until the contest closes. The best score wins.',contact:'hello@example.com'}
    const {contest:draft}=await json<{contest:Contest}>(send('/api/campaigns',{action:'save',settings,game:{kind:'kit',spec:{...starterSpec('catch'),seconds:20}}},{Cookie:cookie}))
    const {contest}=await json<{contest:Contest}>(send('/api/campaigns',{action:'publish',id:draft.id,updated:draft.updated},{Cookie:cookie}))
    const start=()=>json<{ticket:string}>(send('/api/c/'+contest.slug,{action:'start'}))
    const {ticket}=await start(),{ticket:other}=await start()
    await send('/test/age',{})
    await log()
    expect(await json(send('/api/c/'+contest.slug,{action:'finish',ticket,tape}))).toMatchObject({score:good.score})
    expect(await log()).toEqual([['/api/c/'+contest.slug,'ask','needed'],['/api/c/'+contest.slug,'done',null]])
    // A tape that was changed is refused, and only once.
    const wrong=await send('/api/c/'+contest.slug,{action:'finish',ticket:other,tape:tape.slice(0,-40)})
    expect(wrong.status).toBe(400)
    expect((await send('/api/c/'+contest.slug,{action:'finish',ticket:other,tape})).status).toBe(403)
  },30000)
  it('stops guessing after the same number of attempts, also when they come at once',async()=>{
    await send('/api/signup',{username:'heavy_two',password})
    const codes=(await Promise.all(Array.from({length:40},()=>send('/api/login',{username:'heavy_two',password:'a wrong guess of mine'})))).map(r=>r.status)
    expect(new Set(codes)).toEqual(new Set([401,429]))
    expect(codes.filter(c=>c===401).length).toBeLessThanOrEqual(20)
  },30000)
})
