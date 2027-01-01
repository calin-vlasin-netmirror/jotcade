import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {afterAll,beforeAll,expect,test} from 'vitest'
import {baseConfig as runner} from '../../src/game/engine'
import type {AdminData} from '../../src/admin-types'
import type {Project} from '../../src/projects'
import {startingSettings,type Contest} from '../../src/campaigns/spec'
import {starterSpec} from '../../src/kits'
import {heroes as roster} from '../../src/arena/catalog'
import {arenaWorld} from '../../src/arena/project'
import {defaultArena} from '../../src/arena/spec'
import {chunks} from './moderation'
import {publicStrings} from './safety'
import {screen,screenInput,screenLimits} from './screening'

// The complete store with the check switched on. The checking service is a
// fixture that reacts to marker words, so no text leaves this machine.
let mf:Miniflare
beforeAll(async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],stdin:{resolveDir:process.cwd(),contents:`
    import {StudioStore} from './server/staging/accounts'
    import {dashboard} from './server/staging/admin'
    const state={calls:[],down:false,picture:0,bytes:3,now:0,most:0}
    const GENERATOR={fetch:async req=>{
      if(new URL(req.url).pathname!=='/internal/screen')return Response.json({})
      const input=await req.json()
      state.calls.push(input.texts?input.texts.length:'picture')
      state.most=Math.max(state.most,++state.now)
      await new Promise(done=>setTimeout(done,4))
      state.now--
      if(state.down)return Response.json({},{status:503})
      return Response.json({scores:input.texts?input.texts.map(t=>({sexual:t.includes('REDTEXT')?.91:.01,violence:.99,harassment:t.includes('TAUNT')?.7:0})):[{sexual:state.picture}]})
    }}
    export class Store extends StudioStore{
      constructor(s){
        const bucket={get:async()=>({arrayBuffer:async()=>new Uint8Array(state.bytes).buffer})}
        super(s,{MODERATION:'on',GENERATOR,ART_BUCKET:bucket,STAGING_ACCESS:'public',STAGING_TEST_MODE:'open'});this.db=s.storage.sql
      }
      async fetch(req){
        const path=new URL(req.url).pathname
        if(path==='/test/service'){Object.assign(state,await req.json());const {calls,most}=state;state.calls=[];state.most=0;return Response.json({calls,most})}
        if(path==='/test/sql'){const {sql,args=[]}=await req.json();return Response.json(this.db.exec(sql,...args).toArray())}
        if(path==='/test/admin'){const body=await req.json();return dashboard(this.db,'boss',Date.now(),body.action?body:undefined)}
        return super.fetch(req)
      }
      async alarm(){}
    }
    export default {fetch:(req,env)=>env.STUDIO.getByName(new URL(req.url).hostname).fetch(req)}
  `}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    durableObjects:{STUDIO:{className:'Store',useSQLite:true,unsafeUniqueKey:'checks'}}}))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

const draft={title:'Foxy Run',description:'Jump over the gaps.',prompt:'REDTEXT stays private',config:{...runner,durationSeconds:30},art:2}
async function fixture(){
  const origin='https://'+crypto.randomUUID()+'.invalid'
  const send=(path:string,body?:object,cookie='')=>mf.dispatchFetch(origin+path,{headers:{cookie,'X-Visitor':'test','Content-Type':'application/json'},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  const read=async<T>(r:ReturnType<typeof send>,status=200)=>{const x=await r;const body=await x.json();expect([x.status,body]).toEqual([status,body]);return body as T}
  const join=async(username:string)=>(await send('/api/signup',{username,password:'a long test phrase '+username})).headers.get('set-cookie')!.split(';')[0]
  const fox=await join('fox')
  const game=async(path:string,body?:object,cookie=fox)=>(await read<{game:Project}>(send('/api/games'+path,body,cookie))).game
  const sql=(sql:string,...args:(string|number)[])=>read<Record<string,unknown>[]>(send('/test/sql',{sql,args}))
  const checks=(change={})=>read<{calls:(number|string)[];most:number}>(send('/test/service',{down:false,picture:0,bytes:3,...change}))
  const service=async(change={})=>(await checks(change)).calls
  const admin=(body={})=>read<AdminData>(send('/test/admin',{reason:'Looks fine to me',...body}))
  const waiting=async()=>(await admin()).releases!.waiting
  const explore=async()=>(await read<{games:{title:string}[]}>(send('/api/explore'))).games.map(g=>g.title)
  await service()
  return {send,read,join,fox,game,sql,service,checks,admin,waiting,explore}
}

test('a clean public game is live by link at once and joins Explore after an approval, with the same link',async()=>{
  const f=await fixture()
  const {id,joinsAfterReview}=await f.game('',{draft})
  expect(joinsAfterReview).toBe(true)
  const live=await f.game('/'+id+'/publish',{version:1,visibility:'public'})
  expect(live.live).toMatchObject({visibility:'unlisted',path:expect.stringMatching(/^\/play\/u\//)})
  expect(live.review).toEqual({state:'listing',version:1,visibility:'public',topics:[]})
  const link='/api'+live.live!.path
  expect((await f.send(link)).status).toBe(200)
  expect(await f.explore()).toEqual([])
  const [request]=await f.waiting()
  expect(request).toMatchObject({id,title:'Foxy Run',creator:'fox',held:false,path:live.live!.path,findings:[]})
  await f.admin({action:'releaseDecision',id,version:1,approve:true})
  expect(await f.explore()).toEqual(['Foxy Run'])
  const now=await f.game('/'+id)
  expect(now.live).toMatchObject({visibility:'public',number:1,path:expect.stringMatching(/^\/play\/foxy-run-/)})
  expect(now.review).toBeUndefined()
  // The link shared before the approval opens the same game at its new address.
  const old=await f.read<{game:{slug:string}}>(f.send(link))
  expect('/play/'+old.game.slug).toBe(now.live!.path)
  // Later clean versions of an approved game do not wait.
  await f.game('/'+id,{version:1,draft:{...draft,description:'More gaps.'}})
  const second=await f.game('/'+id+'/publish',{version:2,visibility:'public'})
  expect(second.live).toMatchObject({visibility:'public',number:2})
  expect(await f.waiting()).toEqual([])
  // Leaving Explore stops the first link too.
  await f.game('/'+id+'/unpublish',{version:2,expectedRelease:2})
  expect((await f.send(link)).status).toBe(404)
})

test('what the check notices is never live before a person approves it, not even by link',async()=>{
  const f=await fixture()
  const {id}=await f.game('',{draft:{...draft,description:'A REDTEXT description'}})
  for(const visibility of ['unlisted','public']){
    const held=await f.game('/'+id+'/publish',{version:1,visibility})
    expect(held.live).toBeNull()
    expect(held.review).toEqual({state:'held',version:1,visibility,topics:['sexual']})
  }
  const [request]=await f.waiting()
  expect(request).toMatchObject({held:true,path:null,visibility:'public',findings:[{topic:'sexual',score:.91,sample:'A REDTEXT description'}]})
  // The reviewer can play it. The creator's prompt is not part of what they see.
  const seen=await f.read<{game:object}>(f.send('/test/admin',{action:'heldGame',id}))
  expect(seen.game).toMatchObject({title:'Foxy Run',creator:'fox'})
  expect(JSON.stringify(seen)).not.toContain('stays private')
  await f.admin({action:'releaseDecision',id,version:1,approve:true})
  expect((await f.game('/'+id)).live).toMatchObject({visibility:'public',number:1})
  expect(await f.explore()).toEqual(['Foxy Run'])
})

test('a noticed update keeps the approved release online, and a declined version cannot come back',async()=>{
  const f=await fixture()
  const {id}=await f.game('',{draft})
  await f.game('/'+id+'/publish',{version:1,visibility:'unlisted'})
  await f.game('/'+id,{version:1,draft:{...draft,title:'REDTEXT Run'}})
  const held=await f.game('/'+id+'/publish',{version:2,visibility:'unlisted'})
  expect(held).toMatchObject({live:{version:1,number:1},review:{state:'held',version:2}})
  await f.admin({action:'releaseDecision',id,version:2,approve:false,reason:'Remove the adult title'})
  const declined=await f.game('/'+id)
  expect(declined).toMatchObject({live:{version:1},review:{state:'declined',version:2,reason:'Remove the adult title'}})
  await f.read(f.send('/api/games/'+id+'/publish',{version:2,visibility:'unlisted'},f.fox),409)
  await f.read(f.send('/test/admin',{action:'releaseDecision',id,version:2,approve:true,reason:'Changed my mind'}),409)
  await f.game('/'+id,{version:2,draft:{...draft,title:'Clean Run'}})
  expect(await f.game('/'+id+'/publish',{version:3,visibility:'unlisted'})).toMatchObject({live:{version:3,number:2}})
  expect((await f.game('/'+id)).review).toBeUndefined()
  const entries=await f.sql("SELECT action,target,current FROM admin_audit")
  expect(entries).toEqual([{action:'Decline release',target:'REDTEXT Run v2 by @fox',current:'Not published'}])
})

test('declining a place in Explore keeps the link, and that version stays out of Explore',async()=>{
  const f=await fixture()
  const {id}=await f.game('',{draft})
  const first=await f.game('/'+id+'/publish',{version:1,visibility:'public'})
  await f.admin({action:'releaseDecision',id,version:1,approve:false,reason:'Add a goal first'})
  expect(await f.game('/'+id)).toMatchObject({live:{path:first.live!.path},review:{state:'declined',reason:'Add a goal first'}})
  await f.read(f.send('/api/games/'+id+'/publish',{version:1,visibility:'public'},f.fox),409)
  expect((await f.game('/'+id+'/publish',{version:1,visibility:'unlisted'})).live!.path).toBe(first.live!.path)
  await f.read(f.send('/api/games/'+id+'/publish',{version:1,visibility:'public'},f.fox),409)
  // A new version may ask again. After its approval the declined one cannot be restored.
  await f.game('/'+id,{version:1,draft:{...draft,description:'Reach the flag.'}})
  await f.game('/'+id+'/publish',{version:2,visibility:'public'})
  await f.admin({action:'releaseDecision',id,version:2,approve:true})
  await f.read(f.send('/api/games/'+id+'/rollback',{version:2,expectedRelease:2,number:1},f.fox),409)
})

test('nothing is published while the check is down, and one check serves the same content',async()=>{
  const f=await fixture()
  const {id}=await f.game('',{draft})
  await f.service({down:true})
  expect(await f.read(f.send('/api/games/'+id+'/publish',{version:1,visibility:'unlisted'},f.fox),503)).toMatchObject({error:expect.stringContaining('Nothing was published')})
  expect((await f.game('/'+id)).live).toBeNull()
  await f.service()
  await f.game('/'+id+'/publish',{version:1,visibility:'unlisted'})
  expect((await f.service()).length).toBe(1)
  await f.game('/'+id+'/publish',{version:1,visibility:'public'})
  expect(await f.service()).toEqual([])
  // Another person can neither publish it nor start a check of it.
  const owl=await f.join('owl')
  await f.read(f.send('/api/games/'+id+'/publish',{version:1,visibility:'public'},owl),404)
  expect(await f.service()).toEqual([])
})

test('pictures are checked, and only the site owner can see one that is held',async()=>{
  const f=await fixture(),art=crypto.randomUUID()
  await f.sql("INSERT INTO art_assets VALUES(?,'fox','background','a prompt','a style',1,1)",art)
  const {id}=await f.game('',{draft:{...draft,artwork:{background:art}}})
  await f.service({picture:.8})
  const held=await f.game('/'+id+'/publish',{version:1,visibility:'unlisted'})
  expect(held.review).toMatchObject({state:'held',topics:['sexual']})
  expect((await f.waiting())[0].findings).toEqual([{topic:'sexual',score:.8,picture:true}])
  const boss=await f.join('boss'),owl=await f.join('owl')
  expect((await f.send('/api/artwork/'+art,undefined,boss)).status).toBe(404)
  await f.sql("INSERT INTO owner_account VALUES(1,'boss','sealed',0)")
  expect((await f.send('/api/artwork/'+art,undefined,boss)).status).toBe(200)
  expect((await f.send('/api/artwork/'+art,undefined,owl)).status).toBe(404)
  await f.admin({action:'releaseDecision',id,version:1,approve:false,reason:'Change the cover'})
  expect((await f.send('/api/artwork/'+art,undefined,boss)).status).toBe(404)
})

test('a painted roster is checked a few pictures at a time, and each picture only once',async()=>{
  const f=await fixture(),heroes=roster.slice(0,15).map(h=>h.id),artwork:Record<string,string>={}
  for(const hero of heroes)for(const shelf of ['splash','skills']){
    artwork[shelf+'-'+hero]=crypto.randomUUID()
    await f.sql("INSERT INTO art_assets VALUES(?,'fox',?,'a prompt','a style',1,1)",artwork[shelf+'-'+hero],shelf)
  }
  const painted=(story:string)=>({...draft,art:undefined,config:arenaWorld({...defaultArena(),heroes,cast:{[heroes[0]]:{story}}}),artwork})
  const {id}=await f.game('',{draft:painted('He held the gate.')})
  const publish=(version:number)=>f.game('/'+id+'/publish',{version,visibility:'unlisted'})
  await publish(1)
  const {calls,most}=await f.checks()
  expect(calls.filter(c=>c==='picture')).toHaveLength(30)
  expect(most).toBeGreaterThan(3)
  // One more for the texts, which are read at the same time.
  expect(most).toBeLessThanOrEqual(9)
  // The next version shows the same paintings with other words.
  await f.game('/'+id,{draft:painted('She held the gate.'),version:1})
  expect((await publish(2)).review).toBeFalsy()
  expect((await f.service()).filter(c=>c==='picture')).toEqual([])
  // What was noticed once is noticed again, and a file that is too large waits for a person.
  const large=crypto.randomUUID()
  await f.sql("INSERT INTO art_assets VALUES(?,'fox','splash','a prompt','a style',1,1)",large)
  artwork['splash-'+heroes[1]]=large
  await f.game('/'+id,{draft:painted('They held the gate.'),version:2})
  await f.service({bytes:screenLimits.imageBytes+1})
  expect((await publish(3)).review).toMatchObject({state:'held',topics:['size']})
  expect((await f.service()).filter(c=>c==='picture')).toEqual([])
  await f.game('/'+id,{draft:painted('Nobody held the gate.'),version:3})
  expect((await publish(4)).review).toMatchObject({state:'held',topics:['size']})
})

test('the owner can let clean games join at once, and edits or deletion end a request',async()=>{
  const f=await fixture()
  const a=(await f.game('',{draft})).id,b=(await f.game('',{draft:{...draft,title:'Second'}})).id
  await f.game('/'+a+'/publish',{version:1,visibility:'public'})
  await f.admin({action:'approval',approval:'flagged'})
  expect((await f.game('/'+b+'/publish',{version:1,visibility:'public'})).live).toMatchObject({visibility:'public'})
  expect(await f.explore()).toEqual(['Second'])
  // A newer version published by link replaces what waits.
  await f.game('/'+a,{version:1,draft:{...draft,title:'Other'}})
  await f.game('/'+a+'/publish',{version:2,visibility:'unlisted'})
  expect(await f.waiting()).toEqual([])
  await f.read(f.send('/test/admin',{action:'releaseDecision',id:a,version:1,approve:true,reason:'Too late now'}),409)
  // The queue survives many newer drafts.
  await f.game('/'+a,{version:2,draft:{...draft,title:'REDTEXT'}})
  await f.game('/'+a+'/publish',{version:3,visibility:'unlisted'})
  for(let version=3;version<40;version++)await f.game('/'+a,{version,draft:{...draft,title:'Draft '+version}})
  expect(await f.waiting()).toMatchObject([{title:'REDTEXT',version:3}])
  const {games}=await f.read<{games:{id:string;token:string}[]}>(f.send('/api/games/manage',undefined,f.fox))
  const {token}=games.find(g=>g.id===a)!
  await f.read(f.send('/api/games/manage',{action:'trash',targets:[{id:a,token}]},f.fox))
  expect(await f.waiting()).toEqual([])
})

test('contest text and comments are checked too, and private reports are not',async()=>{
  const f=await fixture()
  const settings={...startingSettings(Date.now()),name:'Summer quiz',organiser:'Shop',intro:'REDTEXT intro',prize:'A mug',rules:'Play as often as you like until the contest closes. The best score wins.',contact:'shop@example.com'}
  const post=(body:object,status=200)=>f.read<{contest:Contest;error:string}>(f.send('/api/campaigns',body,f.fox),status)
  const {contest}=await post({action:'save',settings,game:{kind:'kit',spec:starterSpec('catch')}})
  const refused=await post({action:'publish',id:contest.id,updated:contest.updated},422)
  expect(refused.error).toContain('sexual content in “REDTEXT intro”')
  const fixed=await post({action:'save',id:contest.id,updated:contest.updated,settings:{...settings,intro:'Play and win'},game:{kind:'kit',spec:starterSpec('catch')}})
  const live=await post({action:'publish',id:contest.id,updated:fixed.contest.updated})
  await post({action:'save',id:contest.id,updated:live.contest.updated,settings:{...settings,intro:'REDTEXT again'}},422)
  expect((await f.read<{error:string}>(f.send('/api/player/discover',{action:'comment',text:'REDTEXT'},f.fox),422)).error).toContain('Rewrite this')
  await f.service()
  await f.send('/api/reviews/some-game/issue',{topic:'safety',text:'REDTEXT in this game'},f.fox)
  expect(await f.service()).toEqual([])
})

test('the check reads every visible line and none of the private ones',()=>{
  const lines=publicStrings({title:'Ｆull width',description:'Two\nlines',prompt:'secret prompt',artwork:{cover:'some id text'},
    config:{creative:{memory:'secret memory',scripts:[{source:"const speed=12;text('Hello there '+name);text(`Level ${n} done`) // hidden note"}],scenes:[{name:'Forest'}]}}},'What changed')
  expect(lines).toEqual(['Full width','Two','lines','Hello there','Level','done','Forest','What changed'])
  expect(publicStrings({config:{creative:{scripts:[{source:'this is not code but words'}]}}})).toEqual(['this is not code but words'])
  const long=chunks([...Array(500).fill('word word'),'x'.repeat(4500)])
  expect(long.every(t=>t.length<=screenLimits.characters)).toBe(true)
  expect(long.join('').replaceAll('\n','').length).toBe(500*9+4500)
})

test('the AI service sends one request per batch, repeats a busy answer and refuses other shapes',async()=>{
  const seen:{url:string;body:{model:string;input:unknown}}[]=[]
  const answers=[new Response('',{status:429}),Response.json({results:[{category_scores:{sexual:.2,odd:'x'}},{category_scores:{sexual:.1}}]})]
  const send=(async(url:string,init:RequestInit)=>{seen.push({url,body:JSON.parse(init.body as string)});return answers.shift()!}) as unknown as typeof fetch
  expect(await screen({texts:['a b','c d']},'key',send,async()=>{})).toEqual([{sexual:.2},{sexual:.1}])
  expect(seen).toHaveLength(2)
  expect(seen[1]).toEqual({url:'https://api.openai.com/v1/moderations',body:{model:'omni-moderation-latest',input:['a b','c d']}})
  const one=(async()=>Response.json({results:[]})) as unknown as typeof fetch
  await expect(screen({texts:['a']},'key',one,async()=>{})).rejects.toThrow('Invalid content check')
  const down=(async()=>new Response('',{status:500})) as unknown as typeof fetch
  await expect(screen({image:'data:image/webp;base64,AAAA'},'key',down,async()=>{})).rejects.toThrow('unavailable: 500')
  // Half of an emoji, as left behind when a text is cut to its length.
  let asked=''
  const note:typeof fetch=async(_url,options)=>{asked=String(options?.body);return Response.json({results:[{category_scores:{sexual:0}},{category_scores:{sexual:0}}]})}
  await screen({texts:['On fire! \ud83d','Whole \u{1F525}'],},'key',note,async()=>{})
  expect(JSON.parse(asked).input).toEqual(['On fire! \ufffd','Whole \u{1F525}'])
  for(const bad of [null,{},{texts:[]},{texts:['']},{texts:['a'],image:'x'},{image:'https://example.com/a.png'},{image:'data:text/html;base64,AAAA'},
    {texts:Array(33).fill('a')},{texts:['a'.repeat(2001)]}])expect(screenInput(bad)).toBe(false)
  expect(screenInput({image:'data:image/webp;base64,AAAA'})).toBe(true)
})
