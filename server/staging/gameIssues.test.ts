import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {beforeAll,afterAll,expect,test} from 'vitest'
import {baseConfig} from '../../src/game/engine'
import type {AdminData} from '../../src/admin-types'
import type {Project} from '../../src/projects'

// Only the local test harness bypasses sessions. Exercise the same SQLite
// schema, release checks and moderation actions as the owner dashboard.
let mf:Miniflare
beforeAll(async()=>{
  const script=buildSync({
    bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],
    stdin:{resolveDir:process.cwd(),contents:`
      import {StudioStore} from './server/staging/accounts'
      import {dashboard} from './server/staging/admin'
      import {submitIssue,initGameIssues} from './server/staging/gameIssues'
      import {games} from './server/staging/games'
      import {member,receiveMember} from './server/staging/billing'
      import {sponsorAction,sponsorReceipt} from './server/staging/sponsors'
      import {confirmCheckout} from './server/staging/connectRouting'
      export class TestStore extends StudioStore {
        constructor(ctx,env){
          super(ctx,env)
          this.sql.exec("INSERT OR IGNORE INTO accounts(username,salt,verifier) VALUES ('fox','',''),('lynx','',''),('badger','',''),('moderator','','')")
        }
        async fetch(req){
          const {user,path,body}=await req.json()
          return this.state.storage.transactionSync(()=>{
            const db=this.sql,now=Date.now()
            if(path==='admin')return dashboard(db,'moderator',now,body)
            if(path==='issue')return submitIssue(db,user,body.slug,body,now)
            if(path==='member')return member(db,user,body,now)
            if(path==='membershipEvent')return receiveMember(db,body)
            if(path==='receipt')return sponsorReceipt(db,body,'test')
            if(path==='issueCheckout')return confirmCheckout(db,body)
            if(path==='sponsor'){
              const ids=db.exec('SELECT game_id FROM game_identities').toArray()
              return sponsorAction(db,user,body,'test',JSON.stringify(Object.fromEntries(ids.map(g=>[g.game_id,'acct_creator']))),now+(body.advance||0))
            }
            if(path==='legacy'){
              db.exec('DROP TABLE game_issues')
              db.exec('CREATE TABLE game_issues(id TEXT PRIMARY KEY,request TEXT UNIQUE NOT NULL,game TEXT NOT NULL,published_game TEXT,slug TEXT NOT NULL,title TEXT NOT NULL,reporter TEXT,text TEXT NOT NULL,created INTEGER NOT NULL,resolved INTEGER)')
              db.exec("INSERT INTO game_issues SELECT 'old','request',game_id,game_id,?,'Old title',NULL,'Legacy message',?,NULL FROM game_identities",body.slug,now)
              initGameIssues(db)
              initGameIssues(db)
              return Response.json({ok:true})
            }
            if(path==='remove'){
              db.exec('DELETE FROM projects WHERE id=?',body.id)
              return Response.json({ok:true})
            }
            return games(db,body===undefined?'GET':'POST',path,body,user)
          })
        }
      }
      export default {fetch:(req,env)=>env.DB.getByName(new URL(req.url).pathname).fetch(req)}
    `},
  }).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({
    cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    durableObjects:{DB:{className:'TestStore',useSQLite:true,unsafeUniqueKey:'mod'}},
  }))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

const root='/api/games'
const draft={title:'Foxy Run',description:'Jump over the gaps.',prompt:'Private',config:{...baseConfig,durationSeconds:30},art:2}
const reason='Checked this report'
async function fixture(){
  const url='https://fixture.invalid/'+crypto.randomUUID()
  const send=(user:string|null,path:string,body?:object)=>mf.dispatchFetch(url,{method:'POST',body:JSON.stringify({user,path,body})})
  const owner=(path:string,body?:object)=>send('fox',path,body)
  const game=async(path:string,body:object)=>{
    const res=await owner(path,body)
    expect(res.status).toBe(200)
    return (await res.json() as {game:Project}).game
  }
  const publish=async()=>{
    const {id}=await game(root,{draft})
    const live=(await game(root+'/'+id+'/publish',{visibility:'public',version:1})).live!
    return {id,slug:live.path.slice(6)}
  }
  const {id,slug}=await publish()
  const report=(topic='fraud',text='Missing level',user:string|null=null,target=slug)=>
    send(user,'issue',{slug:target,requestId:crypto.randomUUID(),text,topic})
  const admin=(change?:object)=>send('moderator','admin',change?{reason,...change}:undefined)
  const queue=async(change?:object)=>{
    const res=await admin(change)
    expect(res.status).toBe(200)
    return await res.json() as AdminData
  }
  return {send,owner,game,publish,id,slug,report,admin,queue}
}

test('normalized reports coalesce per reporter, release and topic. A report alone never blocks a listing',async()=>{
  const {report,queue,admin,send,slug}=await fixture()
  expect((await report('constructor')).status).toBe(400)
  expect((await report('play','\u202eabuse')).status).toBe(400)
  expect((await report()).status).toBe(200)
  expect((await report('fraud','  Ｍissing   LEVEL  ')).status).toBe(200)
  expect((await report('fraud','Missing level','lynx')).status).toBe(200)
  expect((await report('safety')).status).toBe(200)
  expect((await report('play','Broken',null,'rooftop-rush')).status).toBe(200)
  const {issues,games,tradeHolds}=await queue()
  expect(issues.map(v=>v.topic)).toEqual(['safety','fraud','fraud','play'])
  expect(issues[0]).toMatchObject({reporter:null,current:true,release:1})
  expect(issues[3].current).toBe(false)
  expect((await admin({action:'issueDecision',decision:'block',id:issues[3].id})).status).toBe(409)
  expect(games[0].blocked).toBe(false)
  expect(tradeHolds).toEqual([])
  expect(await (await send(null,'/api/play/'+slug)).text()).not.toContain('Missing level')
})

test('legacy reports remain readable. A stale release or a closed report cannot change a published game',async()=>{
  const {owner,game,id,slug,report,admin,queue,send}=await fixture()
  await owner('legacy',{slug})
  expect((await queue()).issues[0]).toMatchObject({id:'old',topic:'play',release:null,current:false})
  const block={action:'issueDecision',decision:'block',id:'old'}
  expect((await admin(block)).status).toBe(409)
  await report('safety')
  const stale=(await queue()).issues[0]
  await game(root+'/'+id,{draft:{...draft,title:'New run'},version:1})
  await game(root+'/'+id+'/publish',{visibility:'public',version:2})
  expect((await send(null,'issue',{slug,requestId:crypto.randomUUID(),text:'Old release',release:1})).status).toBe(409)
  expect((await admin({...block,id:stale.id})).status).toBe(409)
  expect((await admin({...block,id:stale.id,decision:'pauseSales'})).status).toBe(409)
  await report('safety')
  const fresh=(await queue()).issues.find(q=>q.current)!
  expect(fresh.release).toBe(2)
  expect((await admin({...block,id:fresh.id,reason:''})).status).toBe(400)
  const result=await queue({...block,id:fresh.id})
  expect(result.audit[0]).toMatchObject({reason,actor:'moderator',target:id,action:'Block reported game'})
  expect((await send(null,'/api/play/'+slug)).status).toBe(404)
  await queue({action:'resolveIssue',id:fresh.id})
  expect((await send(null,'/api/play/'+slug)).status).toBe(404)
  await queue({action:'block',id,blocked:false})
  expect((await send(null,'/api/play/'+slug)).status).toBe(200)
  expect((await admin({...block,id:fresh.id})).status).toBe(409)
})

test('sales hold prevents new orders and checkout without locking existing buyers out of access or refunds',async()=>{
  const {owner,id,slug,report,admin,queue,send}=await fixture()
  const store=root+'/exchange'
  const list={action:'list',id,version:1,license:true,kind:'pass',price:100}
  expect((await owner(store,list)).status).toBe(200)
  const catalog=async(user:string)=>await (await send(user,store,{action:'browse'})).json() as {
    offers:{id:string;paused?:boolean;owned:boolean}[];settlementPaused?:boolean;cases:{id:string}[];wallet:{coins:number}
  }
  const pass=(await catalog('lynx')).offers[0]
  await catalog('badger')
  const buy={action:'buy',id:pass.id,price:100}
  expect((await send('lynx',store,buy)).status).toBe(200)
  expect((await owner('sponsor',{slug,action:'configure',enabled:true,release:1})).status).toBe(200)
  expect((await send('lynx','member',{slug,action:'checkout'})).status).toBe(200)
  await report()
  const issue=(await queue()).issues[0]
  const pause={action:'issueDecision',id:issue.id,decision:'pauseSales'}
  const held=await queue(pause)
  expect(held.issues[0].paused).toBe(true)
  expect(held.tradeHolds).toHaveLength(1)
  expect((await admin(pause)).status).toBe(409)
  expect((await send(null,'/api/play/'+slug)).status).toBe(200)
  expect((await catalog('badger')).offers).toEqual([])
  expect((await send('badger',store,buy)).status).toBe(409)
  expect((await send('badger',store,{action:'reward',id:pass.id})).status).toBe(409)
  expect((await owner(store,list)).status).toBe(409)
  expect((await catalog('fox')).settlementPaused).toBe(true)
  expect((await owner(store,{action:'settle',amount:80})).status).toBe(409)
  expect((await catalog('lynx')).offers[0]).toMatchObject({owned:true,paused:true})
  expect((await send('lynx',store,{action:'checkin',id:pass.id,slug})).status).toBe(200)
  expect((await send('lynx','member',{slug,action:'status'})).status).toBe(200)
  expect((await send('lynx','member',{slug,action:'portal'})).status).toBe(200)
  expect((await send('badger','member',{slug,action:'checkout'})).status).toBe(409)
  expect((await send('badger','sponsor',{slug,action:'book',viewer:'badger'})).status).toBe(403)
  expect(await (await owner('sponsor',{slug,action:'status'})).json()).toMatchObject({ready:false,paused:true})
  expect((await send('lynx',store,{action:'dispute',id:pass.id,reason:'Does not work'})).status).toBe(200)
  const claim=(await catalog('fox')).cases[0]
  expect((await owner(store,{action:'resolve',id:claim.id,refund:true})).status).toBe(200)
  expect((await catalog('lynx')).wallet.coins).toBe(1000)
  await queue({action:'resolveIssue',id:issue.id})
  expect((await send('badger',store,buy)).status).toBe(409)
  const resume={action:'resumeSales',id:held.tradeHolds[0].id}
  expect((await queue(resume)).tradeHolds).toEqual([])
  expect((await admin(resume)).status).toBe(409)
  expect((await send('badger',store,buy)).status).toBe(200)
  expect((await owner(store,{action:'settle',amount:80})).status).toBe(200)
  expect((await send('badger','member',{slug,action:'checkout'})).status).toBe(200)
  expect((await send('badger','sponsor',{slug,action:'book',viewer:'badger'})).status).toBe(200)
})

test('a club subscriber can still manage their subscription while pass sales are held',async()=>{
  const {report,queue,owner,id,send,slug}=await fixture()
  const store=root+'/exchange'
  await owner(store,{action:'list',id,version:1,license:true,kind:'pass',price:100})
  const {token}=await (await send('lynx','member',{slug,action:'checkout'})).json() as {token:string}
  await owner('membershipEvent',{token,customer:'cus_Buyer',subscription:'sub_Active',stamp:1,expires:Date.now()+60000,state:'active'})
  await report()
  const issue=(await queue()).issues[0]
  await queue({action:'issueDecision',id:issue.id,decision:'pauseSales'})
  expect(await (await send('lynx',store,{action:'browse'})).json()).toMatchObject({offers:[{kind:'pass',owned:false,paused:true}]})
  expect(await (await send('lynx','member',{slug,action:'portal'})).json()).toMatchObject({active:true,customer:'cus_Buyer'})
  expect((await send('lynx','member',{slug,action:'checkout'})).status).toBe(409)
})

test('deleting a reported project cannot clear the test wallet hold',async()=>{
  const {report,queue,owner,id}=await fixture()
  await report()
  const issue=(await queue()).issues[0]
  await queue({action:'issueDecision',id:issue.id,decision:'pauseSales'})
  expect((await owner('remove',{id})).status).toBe(200)
  const hold=(await queue()).tradeHolds[0]
  expect(hold).toMatchObject({removed:true,owner:'fox'})
  expect((await queue({action:'resumeSales',id:hold.id})).tradeHolds).toEqual([])
})

test('sponsorship retries are idempotent, conflicting tokens and duplicate payments cannot add earnings',async()=>{
  const {publish,owner,slug,send}=await fixture()
  const book=async(target:string)=>{
    await owner('sponsor',{slug:target,action:'configure',enabled:true,release:1})
    const res=await send('lynx','sponsor',{slug:target,action:'book',viewer:'lynx'})
    expect(res.status).toBe(200)
    return (await res.json() as {token:string}).token
  }
  const token=await book(slug)
  const second=await book((await publish()).slug)
  const paid={token,payment:'pi_first',at:Date.now(),amount:2500,destination:'acct_creator',transfer:'tr_first'}
  const receipt=(data:object)=>owner('receipt',{...paid,...data})
  expect((await receipt({destination:'acct_other'})).status).toBe(409)
  expect((await receipt({})).status).toBe(200)
  expect((await receipt({})).status).toBe(200)
  expect((await receipt({token:second})).status).toBe(409)
  expect((await receipt({payment:'pi_other'})).status).toBe(409)
  expect((await receipt({token:crypto.randomUUID()})).status).toBe(409)
  const earnings=await (await owner('sponsor',{action:'earnings'})).json() as {rows:unknown[]}
  expect(earnings.rows).toHaveLength(1)
  expect((await receipt({token:second,payment:'pi_other'})).status).toBe(409)
  expect((await receipt({token:second,payment:'pi_other',transfer:'tr_other'})).status).toBe(200)
  expect((await receipt({refunded:true})).status).toBe(200)
  expect((await receipt({})).status).toBe(200)
  expect(await (await owner('sponsor',{action:'earnings'})).json()).toMatchObject({rows:[{gross:2500,creator:2000,platform:500}]})
})

test('only an unpaid expired reservation frees a sponsor slot and a retry keeps the original booking',async()=>{
  const {owner,slug,send}=await fixture()
  const configure={slug,action:'configure',enabled:true,release:1}
  expect((await owner('sponsor',configure)).status).toBe(200)
  const book=(viewer:string)=>send(viewer,'sponsor',{slug,action:'book',viewer,destination:'acct_other',amount:1})
  const original=await (await book('lynx')).json() as {token:string}
  expect(original).toMatchObject({destination:'acct_creator'})
  expect(await (await book('lynx')).json()).toEqual(original)
  expect((await book('badger')).status).toBe(409)
  const expire=(token:string)=>owner('receipt',{action:'sponsorExpire',token})
  expect((await owner('issueCheckout',{token:original.token,session:'cs_test_42'})).status).toBe(200)
  expect((await send('badger','sponsor',{slug,action:'book',viewer:'badger',advance:3700000})).status).toBe(409)
  await expire(original.token)
  const next=await (await book('badger')).json() as {token:string}
  expect(next.token).not.toBe(original.token)
  await expire(original.token)
  expect((await owner('receipt',{token:next.token,at:Date.now(),payment:'pi_B',amount:2500,
    destination:'acct_creator',transfer:'tr_B'})).status).toBe(200)
  await expire(next.token)
  expect(await (await owner('sponsor',{slug,action:'status'})).json()).toMatchObject({active:'badger'})
  expect((await book('lynx')).status).toBe(409)
})
