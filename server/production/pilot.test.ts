import {createHash} from 'node:crypto'
import {buildSync} from 'esbuild'
import {convertV4MiniflareOptions,Miniflare} from 'miniflare'
import {sha} from '../staging/providers'
import {baseConfig} from '../../src/game/engine'
import {afterAll,beforeAll,beforeEach,expect,test} from 'vitest'

// The production entry point with its real store, in memory. Only the AI
// service is a fixture. Nothing here can reach staging or a provider.
let mf:Miniflare
const activation='a'.repeat(32)
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],define:{__JOTCADE_PRODUCTION__:'true'},
    stdin:{resolveDir:process.cwd(),contents:`
    import site,{ProductionStudio} from './server/production/site'
    import {createInvite} from './server/staging/invites'
    export class Store extends ProductionStudio{
      constructor(state,env){
        super(state,{...env,GENERATOR:{fetch:async req=>Response.json({scores:(await req.json()).texts.map(()=>({sexual:0}))})}});this.raw=state.storage.sql}
      async fetch(req){
        const path=new URL(req.url).pathname
        if(path==='/test/invite')return Response.json({code:createInvite(this.raw,'Test',Date.now()+Number(new URL(req.url).searchParams.get('shift')))})
        if(path==='/test/sql')return Response.json(this.raw.exec(await req.text()).toArray())
        return super.fetch(req)
      }
    }
    export default {async fetch(req,env,ctx){
      const url=new URL(req.url),store=env.STUDIO.getByName('jotcade-production-v1')
      if(url.pathname.startsWith('/test/'))return store.fetch(req)
      return site.fetch(new Request('https://jotcade.com'+url.pathname+url.search,req),{...env,
        ASSETS:{fetch:async()=>new Response('page')},ARENA:{},DUO:{},ART_BUCKET:{},BACKUP_BUCKET:{},DRILL:{},GENERATOR:{fetch:async()=>Response.json({enabled:true,remaining:900})}},ctx)
    }}
  `}}).outputFiles[0].text
  const vars={JOTCADE_ENV:'production',AI_DAILY_MICROS:'10000000',AI_MONTHLY_MICROS:'40000000',AI_USER_DAILY_MICROS:'2500000',
    CREATOR_ACCESS:'invite',STUDIO_COINS:'on',MODERATION:'on',MINIMUM_AGE:'16',ASSETS:'x',GENERATOR:'x',ARENA:'x',DUO:'x',ART_BUCKET:'x',BACKUP_BUCKET:'x',DRILL:'x',
    PRODUCTION_ADMIN_BOOTSTRAP:JSON.stringify({digest:createHash('sha256').update(activation).digest('hex'),expiresAt:Date.now()+600000})}
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    bindings:vars,durableObjects:{STUDIO:{className:'Store',useSQLite:true,unsafeUniqueKey:'pilot'}}}))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

// Sign-ups are limited per address, so every test comes from its own.
let address=0
beforeEach(()=>{address++})
const send=(path:string,body?:object|string,cookie='')=>mf.dispatchFetch('https://pilot.invalid'+path,{
  headers:{origin:'https://jotcade.com',cookie,'CF-Connecting-IP':'192.0.2.'+address,'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
  ...(body?{method:'POST',body:typeof body==='string'?body:JSON.stringify(body)}:{}),
})
const json=async(r:Promise<{json():Promise<unknown>}>)=>await (await r).json() as Record<string,unknown>
const invite=async(shift=0)=>String((await json(send('/test/invite?shift='+shift,{}))).code)
const person=(username:string,invite?:string)=>({username,password:'a long test phrase '+username,invite,born:'2000-01-01'})

test('everyone can play, and creating takes one invitation per person',async()=>{
  expect((await send('/explore')).status).toBe(200)
  expect((await send('/studio')).status).toBe(200)
  expect(await json(send('/api/auth/options'))).toMatchObject({invite:true,age:16})

  const refused=await send('/api/signup',person('first_maker'))
  expect(refused.status).toBe(403)
  expect(await refused.json()).toMatchObject({invite:true,error:expect.stringContaining('invitation')})
  expect((await send('/api/signup',person('first_maker','ABCD-EFGH-JKLM'))).status).toBe(403)
  // A refused sign-up leaves no account behind.
  expect(await json(send('/test/sql','SELECT count(*) n FROM accounts'))).toEqual([{n:0}])

  const code=await invite()
  expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)
  // The database holds a digest, never the code.
  expect(JSON.stringify(await json(send('/test/sql','SELECT * FROM creator_invites')))).not.toContain(code.replaceAll('-',''))
  const joined=await send('/api/signup',person('first_maker',code.toLowerCase().replaceAll('-',' ')))
  expect(joined.status).toBe(200)
  expect((await send('/api/signup',person('second_maker',code))).status).toBe(403)
  // Later sign-ins need no code.
  expect((await send('/api/login',person('first_maker'))).status).toBe(200)
  expect((await send('/api/signup',person('late_maker',await invite(-61*86400000)))).status).toBe(403)
})

test('a player becomes a creator with a code, and keeps playing without one',async()=>{
  const player=await send('/api/player/signup',person('just_playing'))
  expect(player.status).toBe(200)
  expect((await send('/api/player/login',person('just_playing'))).status).toBe(200)
  expect((await send('/api/login',person('just_playing'))).status).toBe(403)
  expect((await send('/api/login',{...person('just_playing',await invite()),password:'a wrong test phrase here'})).status).toBe(401)
  expect((await send('/api/login',person('just_playing',await invite()))).status).toBe(200)
  expect((await send('/api/login',person('just_playing'))).status).toBe(200)
})

test('an account made from an email link plays, and still needs a code to create',async()=>{
  const token='t'.repeat(43)
  const sealed=sha(token)
  await send('/test/sql',`INSERT INTO email_actions VALUES('${sealed}','signup','pilot@example.invalid',NULL,${Date.now()+600000})`)
  expect((await send('/api/auth/verify',{token,...person('by_email')})).status).toBe(200)
  expect((await send('/api/player/login',person('by_email'))).status).toBe(200)
  expect((await send('/api/login',person('by_email'))).status).toBe(403)
  expect((await send('/api/login',person('by_email',await invite()))).status).toBe(200)
})

test('the owner activation code opens the door only while there is no owner',async()=>{
  expect((await send('/api/signup',person('the_owner',activation))).status).toBe(200)
  await send('/test/sql',"INSERT INTO owner_account VALUES(1,'the_owner','sealed',0)")
  expect((await send('/api/signup',person('not_the_owner',activation))).status).toBe(403)
})

test('coins, builds and contests work while everything that takes money is closed',async()=>{
  const signed=await send('/api/signup',person('pilot_maker',await invite()))
  const cookie=signed.headers.get('set-cookie')!.split(';')[0]
  const wallet=await json(send('/api/creator/plans',{action:'status'},cookie))
  expect(wallet).toMatchObject({mode:'off',unlimited:false,coins:{active:true,tester:false}})
  expect((await send('/api/creator/plans',{action:'checkout',sku:'pack'},cookie)).status).toBe(503)
  expect((await send('/api/builds',{action:'history'},cookie)).status).toBe(200)
  expect((await send('/api/campaigns',{action:'list'},cookie)).status).toBe(200)
  for(const path of ['/api/market','/api/games/exchange','/api/games/connect','/api/games/payouts','/api/player/store','/api/billing/webhook'])
    expect((await send(path,{},cookie)).status,path).toBe(404)
  expect((await send('/market')).status).toBe(404)
  // Closing the account also takes the name off its invitation.
  expect((await send('/api/account/delete',person('pilot_maker'),cookie)).status).toBe(200)
  expect(await json(send('/test/sql',"SELECT count(*) n FROM creator_invites WHERE username='pilot_maker'"))).toEqual([{n:0}])
})

test('an account needs a date of birth of someone old enough, on every way in',async()=>{
  const {born:_,...unknown}=person('no_birthday',await invite())
  expect((await send('/api/signup',unknown)).status).toBe(400)
  const child=await send('/api/player/signup',{...person('too_young'),born:new Date(Date.now()-10*365*86400000).toISOString().slice(0,10)})
  expect(child.status).toBe(403)
  const mark=child.headers.get('set-cookie')!.split(';')[0]
  expect((await send('/api/player/signup',person('too_young'),mark)).status).toBe(403)
  expect(await json(send('/test/sql',"SELECT count(*) n FROM accounts WHERE username IN('no_birthday','too_young')"))).toEqual([{n:0}])
})

test('a game is playable by link at once and reaches Explore only after a person approves it',async()=>{
  const cookie=(await send('/api/signup',person('explorer',await invite()))).headers.get('set-cookie')!.split(';')[0]
  const {game}=await json(send('/api/games',{draft:{title:'Foxy Run',description:'',prompt:'',config:baseConfig}},cookie)) as {game:{id:string}}
  const out=await json(send('/api/games/'+game.id+'/publish',{version:1,visibility:'public'},cookie)) as {game:{live:{visibility:string;path:string};review:object}}
  expect(out.game).toMatchObject({live:{visibility:'unlisted'},review:{state:'listing'}})
  expect((await send('/api'+out.game.live.path)).status).toBe(200)
  expect(await json(send('/api/explore'))).toEqual({games:[]})
})
