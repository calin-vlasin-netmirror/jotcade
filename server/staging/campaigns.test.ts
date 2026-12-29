import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {afterAll,beforeAll,expect,test} from 'vitest'
import {buildKit,starterSpec} from '../../src/kits'
import {playKit} from '../../src/kits/bots'
import {startingSettings,type Contest,type ContestEntry,type ContestSettings,type PublicContest} from '../../src/campaigns/spec'
import {resultsCsv} from '../../src/campaigns/csv'
import {encode} from '../../src/creative/tape'

// The complete store with real sessions. Only this bundle can move time.
let mf:Miniflare
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],stdin:{resolveDir:process.cwd(),contents:`
    import {StudioStore} from './server/staging/accounts'
    export class TestContests extends StudioStore{
      constructor(state,env){super(state,env);this.db=state.storage.sql}
      async fetch(req){
        const path=new URL(req.url).pathname
        if(path==='/test/age'){
          const {seconds}=await req.json()
          this.db.exec('UPDATE campaign_rounds SET started=started-?,expires=expires-?',seconds*1000,seconds*1000)
          return Response.json({})
        }
        if(path==='/test/shift'){
          // Pretend that this many days went by for every contest.
          const {days}=await req.json(),by=days*86400000
          for(const c of this.db.exec('SELECT id,settings FROM campaigns').toArray()){
            const s=JSON.parse(c.settings);s.opens-=by;s.closes-=by
            this.db.exec('UPDATE campaigns SET settings=?,ends=ends-?,published=published-? WHERE id=?',JSON.stringify(s),by,by,c.id)
          }
          await super.alarm()
          return Response.json({alarm:await this.state.storage.getAlarm()})
        }
        if(path==='/test/busy'){
          // As if this network had already made that many requests of every kind.
          this.db.exec('UPDATE attempts SET hits=?',(await req.json()).hits)
          return Response.json({})
        }
        if(path==='/test/raw')return Response.json(this.db.exec((await req.json()).sql).toArray())
        return super.fetch(req)
      }
    }
    export default {fetch:(req,env)=>env.STUDIO.getByName(new URL(req.url).hostname).fetch(req)}
  `}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    durableObjects:{STUDIO:{className:'TestContests',useSQLite:true,unsafeUniqueKey:'contests'}}}))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

const spec={...starterSpec('catch'),seconds:20}
const project=buildKit(spec)
const good=playKit('catch',project,{check:false}),lazy=playKit('catch',project,{idle:true,check:false})
// Same packing as the browser: four characters for every tick.
const tapeOf=(r:{tape:number[]})=>r.tape.map(encode).join('')

type Standing={name:string;best:number|null;place:number|null}
type Result={score:number;board:{name:string;score:number;you?:boolean}[];me:Standing|null;place?:number;player?:string}
function fixture(){
  const origin='https://'+crypto.randomUUID()+'.invalid/api/'
  const send=(path:string,body?:object,cookie='',visitor='192.0.2.1')=>mf.dispatchFetch(new URL(path,origin),{
    headers:{'Content-Type':'application/json','X-Visitor':visitor,Cookie:cookie},...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})})
  const signIn=async(username:string,path='signup')=>{
    const r=await send(path,{username,password:crypto.randomUUID()})
    expect(r.status).toBe(200)
    return r.headers.get('Set-Cookie')!.split(';')[0]
  }
  const json=async<T,>(r:Promise<{status:number;json():Promise<unknown>}>,status=200)=>{
    const response=await r,data=await response.json()
    expect({status:response.status,data}).toMatchObject({status})
    return data as T
  }
  const settings=(more:Partial<ContestSettings>={}):ContestSettings=>({...startingSettings(Date.now()-3600000),name:'Summer Catch',organiser:'Corner Bakery',
    rules:'Play as often as you like until the contest closes. The best score wins.',contact:'hello@example.com',email:'required',marketing:'Send me news',...more})
  const create=async(cookie:string,more:Partial<ContestSettings>={},game:object={kind:'kit',spec})=>
    (await json<{contest:Contest}>(send('campaigns',{action:'save',settings:settings(more),game},cookie))).contest
  const open=async(cookie:string,more:Partial<ContestSettings>={},game?:object)=>{
    const draft=await create(cookie,more,game)
    return (await json<{contest:Contest}>(send('campaigns',{action:'publish',id:draft.id,updated:draft.updated},cookie))).contest
  }
  const play=async(slug:string,run=good,player?:string,visitor?:string)=>{
    const {ticket}=await json<{ticket:string}>(send('c/'+slug,{action:'start'},'',visitor))
    await send('/test/age',{seconds:run.tick/30+1})
    const result=await json<Result>(send('c/'+slug,{action:'finish',ticket,tape:tapeOf(run),player},'',visitor))
    return {ticket,result}
  }
  const join=(slug:string,ticket:string,more:object={},visitor?:string)=>
    send('c/'+slug,{action:'join',ticket,name:'Ana',email:'ana@example.com',rules:true,age:true,marketing:true,...more},'',visitor)
  return {send,signIn,json,settings,create,open,play,join}
}

test('a contest goes from a private draft to verified results without an account for players',async()=>{
  const {send,signIn,json,create,play,join}=fixture()
  const owner=await signIn('baker'),other=await signIn('someone')
  const draft=await create(owner)
  expect(draft).toMatchObject({status:'draft',title:project.title})
  expect((await send('c/'+draft.slug)).status).toBe(404)
  expect((await send('campaigns',{action:'get',id:draft.id},other)).status).toBe(404)
  expect((await send('campaigns',{action:'list'})).status).toBe(401)
  await json(send('campaigns',{action:'publish',id:draft.id,updated:draft.updated},owner))
  const view=await json<PublicContest>(send('c/'+draft.slug))
  expect(view).toMatchObject({status:'live',players:0,board:[],badge:true,settings:{name:'Summer Catch'}})
  expect(JSON.stringify(view)).not.toMatch(/baker|"owner"/)

  const first=await play(draft.slug)
  expect(first.result).toMatchObject({score:good.score,me:null,place:1,board:[]})
  const joined=await json<Result>(join(draft.slug,first.ticket))
  expect(joined).toMatchObject({me:{name:'Ana',best:good.score,place:1},board:[{name:'Ana',score:good.score,you:true}]})
  expect(joined.player).toMatch(/^[\w-]{43}$/)
  // A worse round counts as an attempt and keeps the best score.
  expect((await play(draft.slug,lazy,joined.player)).result.me).toMatchObject({best:good.score,place:1})
  const second=await play(draft.slug,lazy,undefined,'192.0.2.9')
  await json(join(draft.slug,second.ticket,{name:'Bob',email:'bob@example.com',marketing:false},'192.0.2.9'))

  const results=await json<{entries:ContestEntry[];next:null}>(send('campaigns',{action:'results',id:draft.id},owner))
  expect(results.entries).toMatchObject([
    {name:'Ana',email:'ana@example.com',marketing:true,score:good.score,plays:2,replay:true,note:''},
    {name:'Bob',email:'bob@example.com',marketing:false,score:lazy.score,plays:1}])
  expect((await send('campaigns',{action:'results',id:draft.id},other)).status).toBe(404)
  const detail=await json<{days:object[];live:number}>(send('campaigns',{action:'get',id:draft.id},owner))
  expect(detail).toMatchObject({live:1,days:[{starts:3,finishes:3,entries:2}]})
  // Players never see an address.
  expect(JSON.stringify(await json(send('c/'+draft.slug)))).not.toContain('@example.com"}')
  expect(JSON.stringify((await json<PublicContest>(send('c/'+draft.slug))).board)).not.toContain('@')
},60000)

test('rounds are replayed and cannot be invented, rushed, reused or moved to another contest',async()=>{
  const {send,signIn,json,open,play,join}=fixture()
  const owner=await signIn('referee')
  const one=await open(owner),two=await open(await signIn('referee2'))
  const start=async(slug=one.slug)=>(await json<{ticket:string}>(send('c/'+slug,{action:'start'}))).ticket
  const finish=(ticket:string,tape:unknown,slug=one.slug)=>send('c/'+slug,{action:'finish',ticket,tape})
  const ticket=await start()
  expect((await finish(ticket,tapeOf(good))).status).toBe(400)
  await send('/test/age',{seconds:60})
  expect((await finish('A'.repeat(43),tapeOf(good))).status).toBe(403)
  expect((await finish(ticket,tapeOf(good),two.slug)).status).toBe(403)
  expect((await finish(ticket,'nonsense!')).status).toBe(400)
  expect((await join(one.slug,ticket)).status).toBe(403)
  // A round that does not check out is replayed once and never again.
  for(const wrong of [tapeOf(good).slice(0,400),tapeOf(good)+tapeOf(good).slice(0,40)]){
    const other=await start()
    await send('/test/age',{seconds:60})
    expect((await finish(other,wrong)).status).toBe(400)
    expect((await finish(other,tapeOf(good))).status).toBe(403)
  }
  const checked=await json(finish(ticket,tapeOf(good)))
  // The first answer can get lost. Asking again returns the same score and nothing else.
  expect(await json(finish(ticket,tapeOf(lazy)))).toEqual(checked)
  await json(join(one.slug,ticket))
  expect((await join(one.slug,ticket,{name:'Again'})).status).toBe(403)
  // An expired round cannot be finished.
  const late=await start()
  await send('/test/age',{seconds:3600})
  expect((await finish(late,tapeOf(good))).status).toBe(403)
  // The leader's inputs cannot enter twice. Used later, they are pointed out to the organiser.
  const copy=await play(one.slug)
  expect(await json(join(one.slug,copy.ticket,{name:'Copycat'}),409)).toMatchObject({error:expect.stringContaining('Another player')})
  const idle=await play(one.slug,lazy)
  const {player}=await json<Result>(join(one.slug,idle.ticket,{name:'Copycat',email:'ana@example.com'}))
  await play(one.slug,good,player)
  const {entries}=await json<{entries:ContestEntry[]}>(send('campaigns',{action:'results',id:one.id},owner))
  expect(entries[1].note).toBe('Same inputs as another entry. Email used by 2 entries')
  expect(entries[0].note).toBe('Email used by 2 entries')
},60000)

test('a lost answer never costs a player their round or creates a second entry',async()=>{
  const {send,signIn,json,open,play,join}=fixture()
  const owner=await signIn('patient'),contest=await open(owner),player='p'.repeat(43)
  const {ticket}=await play(contest.slug)
  // A checked round waits longer than an unfinished one, for example while the player keeps playing.
  await send('/test/age',{seconds:3600})
  const first=await json<Result>(join(contest.slug,ticket,{player}))
  expect(first).toMatchObject({player,score:good.score,me:{name:'Ana',best:good.score,place:1}})
  expect(await json(join(contest.slug,ticket,{player}))).toEqual(first)
  // The same for a round of somebody who already entered.
  const again=await json<{ticket:string}>(send('c/'+contest.slug,{action:'start'}))
  await send('/test/age',{seconds:60})
  const finish=()=>json<Result>(send('c/'+contest.slug,{action:'finish',ticket:again.ticket,tape:tapeOf(lazy),player}))
  expect(await finish()).toEqual(await finish())
  expect(await json(send('campaigns',{action:'results',id:contest.id},owner))).toMatchObject({entries:[{name:'Ana',plays:2,score:good.score}]})
},60000)

test('one visitor can neither fill a contest nor keep the server busy',async()=>{
  const {send,signIn,json,open,play,join}=fixture()
  const contest=await open(await signIn('popular'))
  await send('/test/raw',{sql:`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<100)
    INSERT INTO campaign_entries(campaign,player,name,created,score,at) SELECT '${contest.id}','p'||i,'Player '||i,1,1,1 FROM n`})
  const {ticket}=await play(contest.slug)
  expect(await json(join(contest.slug,ticket),409)).toMatchObject({error:expect.stringContaining('number of players')})
  // Entries the organiser has hidden make room again.
  await send('/test/raw',{sql:"UPDATE campaign_entries SET hidden=1 WHERE player='p1'"})
  await json(join(contest.slug,ticket))
  await send('/test/raw',{sql:"DELETE FROM campaign_entries WHERE player LIKE 'p%'"})
  const second=await play(contest.slug,lazy)
  await send('/test/busy',{hits:50})
  expect(await json(join(contest.slug,second.ticket,{name:'Bob'}),429)).toMatchObject({error:expect.stringContaining('for today')})
  await json(join(contest.slug,second.ticket,{name:'Bob'},'192.0.2.7'))

  // Fourteen minutes of recorded controls cost far more than a normal round.
  const visitor='192.0.2.8',long='0000'.repeat(14*60*30),answers:number[]=[]
  for(let i=0;i<5;i++){
    const next=await json<{ticket:string}>(send('c/'+contest.slug,{action:'start'},'',visitor))
    await send('/test/age',{seconds:14*60})
    answers.push((await send('c/'+contest.slug,{action:'finish',ticket:next.ticket,tape:long},'',visitor)).status)
  }
  expect(answers).toEqual([400,400,400,400,429])
  expect((await play(contest.slug,lazy)).result.score).toBe(lazy.score)
},60000)

test('the entry form follows the organiser settings and players can remove themselves',async()=>{
  const {send,signIn,json,open,play,join}=fixture()
  const contest=await open(await signIn('forms'),{age:18})
  const {ticket}=await play(contest.slug)
  const refuse=async(more:object,message:RegExp)=>{
    const r=await join(contest.slug,ticket,more)
    expect(r.status).toBe(400)
    expect((await r.json() as {error:string}).error).toMatch(message)
  }
  await refuse({age:true,rules:false},/rules/)
  await refuse({age:false},/age/)
  await refuse({age:true,email:''},/email/)
  await refuse({age:true,email:'nope'},/email/)
  await refuse({age:true,name:'x'},/name/)
  await refuse({age:true,name:'me@example.com'},/contact/)
  await refuse({age:true,name:'<b>Ana</b>'},/characters/)
  const {player}=await json<Result>(join(contest.slug,ticket,{age:true,email:'ANA@Example.com'}))
  expect(await json(send('c/'+contest.slug,{action:'me',player}))).toMatchObject({me:{name:'Ana',place:1}})
  expect((await send('c/'+contest.slug,{action:'leave',player:'B'.repeat(43)})).status).toBe(404)
  await json(send('c/'+contest.slug,{action:'leave',player}))
  expect(await json(send('c/'+contest.slug,{action:'me',player}))).toMatchObject({me:null,board:[]})
  expect(await json(send('/test/raw',{sql:'SELECT * FROM campaign_entries'}))).toEqual([])
  expect(await json(send('/test/raw',{sql:'SELECT * FROM campaign_tapes'}))).toEqual([])
},60000)

test('organisers can hide entries, edit only safe fields while live, end, duplicate and delete',async()=>{
  const {send,signIn,json,settings,open,play,join}=fixture()
  const owner=await signIn('organiser'),contest=await open(owner)
  const act=(action:string,more:object={})=>send('campaigns',{action,id:contest.id,...more},owner)
  const {ticket}=await play(contest.slug)
  const {player}=await json<Result>(join(contest.slug,ticket))
  const {entries:[{id:entry}]}=await json<{entries:ContestEntry[]}>(act('results'))
  await json(act('hide',{entry,hidden:true}))
  expect(await json(send('c/'+contest.slug,{action:'me',player}))).toMatchObject({me:{place:null},board:[]})
  // The evidence stays while the organiser checks a hidden entry and others keep playing.
  const other=await play(contest.slug,lazy)
  const bob=await json<Result>(join(contest.slug,other.ticket,{name:'Bob'}))
  await json(act('hide',{entry,hidden:false}))
  expect(await json(act('replay',{entry}))).toMatchObject({tape:tapeOf(good)})
  await json(send('c/'+contest.slug,{action:'leave',player:bob.player}))
  expect((await act('replay',{entry:entry+1})).status).toBe(404)

  const kept=contest.settings
  expect((await act('save',{updated:contest.updated,settings:{...kept,prize:'A car'}})).status).toBe(409)
  expect((await act('save',{updated:contest.updated,settings:{...kept,closes:kept.closes-3600000}})).status).toBe(409)
  expect((await act('save',{updated:contest.updated-1,settings:{...kept,intro:'Hello'}})).status).toBe(409)
  const saved=await json<{contest:Contest}>(act('save',{updated:contest.updated,settings:{...kept,intro:'Hello'}}))
  expect(saved.contest.settings.intro).toBe('Hello')
  expect(await json(send('c/'+contest.slug))).toMatchObject({extended:false})
  await json(act('save',{updated:saved.contest.updated,settings:{...saved.contest.settings,closes:kept.closes+3600000}}))
  expect(await json(send('c/'+contest.slug))).toMatchObject({extended:true})
  expect((await act('delete')).status).toBe(409)
  await json(act('end'))
  expect((await send('c/'+contest.slug,{action:'start'})).status).toBe(409)
  expect(await json(send('c/'+contest.slug))).toMatchObject({status:'ended',board:[{name:'Ana'}]})
  const copy=await json<{contest:Contest}>(act('duplicate'))
  expect(copy.contest).toMatchObject({status:'draft',settings:{name:'Summer Catch'}})
  expect(copy.contest.slug).not.toBe(contest.slug)
  await json(act('delete'))
  expect((await send('c/'+contest.slug)).status).toBe(404)
  // Text that asks for secrets never goes live.
  const r=await send('campaigns',{action:'save',settings:settings({intro:'Enter your card number to win'}),game:{kind:'kit',spec}},owner)
  expect(r.status).toBe(422)
},60000)

test('publishing needs the draft the organiser is looking at, and old contests have to make room',async()=>{
  const {send,signIn,json,settings,create}=fixture()
  const owner=await signIn('twotabs'),draft=await create(owner,{prize:'A mug'})
  const other=await json<{contest:Contest}>(send('campaigns',{action:'save',id:draft.id,updated:draft.updated,settings:settings({prize:'A car'}),game:draft.game},owner))
  for(const updated of [draft.updated,undefined])
    expect(await json(send('campaigns',{action:'publish',id:draft.id,updated},owner),409)).toMatchObject({error:expect.stringContaining('another tab')})
  await json(send('campaigns',{action:'publish',id:draft.id,updated:other.contest.updated},owner))
  await send('/test/raw',{sql:`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<149)
    INSERT INTO campaigns(id,owner,slug,settings,game,play,created,updated,published,closed,ends) SELECT 'c'||i,owner,'c'||i,settings,game,play,created,updated,1,1,ends FROM campaigns,n`})
  for(const body of [{action:'duplicate',id:draft.id},{action:'save',settings:settings(),game:draft.game}])
    expect(await json(send('campaigns',body,owner),409)).toMatchObject({error:expect.stringContaining('150 contests')})
  await json(send('campaigns',{action:'delete',id:'c1'},owner))
  await json(send('campaigns',{action:'duplicate',id:draft.id},owner))
},60000)

test('plans limit live contests, scheduled contests wait and personal data is removed after 90 days',async()=>{
  const {send,signIn,json,create,open,play,join}=fixture()
  const owner=await signIn('planner'),contest=await open(owner)
  const next=await create(owner,{name:'Second'})
  const refused=await send('campaigns',{action:'publish',id:next.id,updated:next.updated},owner)
  expect(refused.status).toBe(409)
  expect((await refused.json() as {error:string}).error).toContain('one contest at a time')
  const early=await open(await signIn('early'),{opens:Date.now()+3600000,closes:Date.now()+86400000})
  expect(await json(send('c/'+early.slug))).toMatchObject({status:'scheduled'})
  expect((await send('c/'+early.slug,{action:'start'})).status).toBe(409)

  const {ticket}=await play(contest.slug)
  await json(join(contest.slug,ticket))
  const {alarm}=await json<{alarm:number}>(send('/test/shift',{days:20}))
  expect(alarm).toBeGreaterThan(Date.now())
  expect(await json(send('campaigns',{action:'results',id:contest.id},owner))).toMatchObject({wiped:false,entries:[{email:'ana@example.com'}]})
  await json(send('/test/shift',{days:90}))
  const after=await json<{wiped:boolean;entries:ContestEntry[]}>(send('campaigns',{action:'results',id:contest.id},owner))
  expect(after).toMatchObject({wiped:true,entries:[{name:'Player',email:'',marketing:false,score:good.score}]})
},60000)

test('results open safely in a spreadsheet',()=>{
  const base={marketing:false,at:0,plays:1,created:0,hidden:false,note:'',replay:false}
  const csv=resultsCsv([{...base,id:1,name:'=HYPERLINK("x")',email:'a@example.com',score:9},{...base,id:2,name:'Ion, "Vali"',email:'',score:5,hidden:true}],1)
  const lines=csv.trim().split('\r\n')
  expect(lines[1]).toMatch(/^1,yes,"'=HYPERLINK\(""x""\)",a@example.com,no,9,1970/)
  expect(lines[2]).toMatch(/^,,"Ion, ""Vali""",,no,5/)
})
