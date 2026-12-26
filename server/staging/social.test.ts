import {test,expect} from 'vitest'
import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {creativeWorld} from '../../src/creative/project'
import {orbit} from '../../src/creative/free/examples'
test('social opt-in, private inbox, consent, group lists, Duo invitation and revocation',async()=>{
  const origin='https://staging.jotcade.com'
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],stdin:{resolveDir:process.cwd(),contents:[
    "import site,{StudioStore,DuoRoom} from './server/staging/site'",
    "export {StudioStore,DuoRoom}",
    "export default {fetch(req,env){",
    "const path=new URL(req.url).pathname;",
    "if(path==='/api/player/social'||path==='/api/duo')return site.fetch(req,env);",
    "return env.STUDIO.getByName('jotcade-staging-v1').fetch(req)}}",
  ].join('\n')}}).outputFiles[0].text
  const mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    durableObjects:{STUDIO:{className:'StudioStore',useSQLite:true,unsafeUniqueKey:'social-studio'},DUO:{className:'DuoRoom',useSQLite:true,unsafeUniqueKey:'social-duo'}}}))
  const post=(path:string,body:object,cookie='')=>mf.dispatchFetch(origin+path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)})
  async function player(username:string){
    const r=await post('/api/signup',{username,password:crypto.randomUUID()})
    const cookie=r.headers.get('Set-Cookie')!.split(';')[0]
    const {player}=await (await mf.dispatchFetch(origin+'/api/player/session',{headers:{Cookie:cookie}})).json() as {player:{id:string}}
    const call=(action:string,data:object={})=>post('/api/player/social',{action,playerId:player.id,...data},cookie)
    const read=async(action='list',data:object={})=>{
      const res=await call(action,data)
      expect(res.status).toBe(200)
      return await res.json() as {enabled:boolean;items:{id:string;kind:string;link:string;accepted:number}[]}
    }
    return {username,cookie,call,read}
  }
  try{
    const a=await player('duosociala'),b=await player('duosocialb'),c=await player('duosocialc')
    expect((await post('/api/player/social',{action:'list'})).status).toBe(401)
    expect((await a.read()).enabled).toBe(false)
    await a.read('enable')
    const target={username:b.username,kind:'friend'}
    expect((await a.call('invite',target)).status).toBe(400)
    await b.read('enable');await c.read('enable')
    expect((await a.call('invite',{...target,kind:'party'})).status).toBe(403)
    const invited=await a.read('invite',target)
    const id=invited.items[0].id
    expect((await c.call('accept',{id})).status).toBe(404)
    expect((await a.call('accept',{id})).status).toBe(403)
    await b.read('accept',{id})
    for(const kind of ['party','clan']){
      await a.read('invite',{...target,kind})
      const edge=(await b.read()).items.find(x=>x.kind===kind)!
      await b.read(kind==='clan'?'accept':'remove',{id:edge.id})
    }
    expect((await b.read()).items.map(i=>i.kind).sort()).toEqual(['clan','friend'])
    const config=creativeWorld(orbit)
    const created=await (await post('/api/games',{draft:{config,title:config.title,description:config.description,prompt:'Duo'}},a.cookie)).json() as {game:{id:string}}
    const published=await (await post('/api/games/'+created.game.id+'/publish',{version:1,expectedRelease:null,visibility:'unlisted'},a.cookie)).json() as {game:{live:{path:string;number:number}}}
    const {path,number}=published.game.live
    const badge=(cookie:string,mask?:number,release=number)=>post('/api/player/achievements',{slug:path.slice(6),release,mask},cookie)
    expect((await badge('',1)).status).toBe(401)
    expect((await badge(b.cookie,8)).status).toBe(400)
    expect((await badge(b.cookie,1,number+1)).status).toBe(409)
    expect(await (await badge(b.cookie,1)).json()).toEqual({mask:1})
    expect(await (await badge(b.cookie,4)).json()).toEqual({mask:5})
    expect(await (await badge(b.cookie)).json()).toEqual({mask:5})
    expect(await (await badge(c.cookie)).json()).toEqual({mask:0})
    const {code}=await (await post('/api/duo',{slug:path.slice(6),mode:'coop',version:number,guest:crypto.randomUUID()},a.cookie)).json() as {code:string}
    await a.read('invite',{...target,kind:'room',code})
    const req=(await b.read()).items.find(x=>x.kind==='room')!
    expect(req.link).toBe('')
    expect((await b.read('accept',{id:req.id})).items.find(x=>x.kind==='room')?.link).toBe(path+'?duo='+code)
    await b.read('block',{id})
    expect((await a.read()).items).toEqual([])
    expect((await a.call('invite',target)).status).toBe(400)
    const blocked=(await b.read()).items[0]
    await b.read('remove',{id:blocked.id})
    await a.read('invite',target)
    await b.read('disable')
    expect((await a.read()).items).toEqual([])
  }finally{await mf.dispose()}
},30000)
