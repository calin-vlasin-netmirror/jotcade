import {test,expect} from 'vitest'
import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'

test('comments require a verified round or ownership, do not change ratings and support a moderator decision',async()=>{
  const script=buildSync({bundle:true,write:false,platform:'browser',format:'esm',external:['node:crypto'],stdin:{resolveDir:process.cwd(),contents:`
    import {community,initCommunity,commentFlags,resolveComment} from './server/staging/community'
    export class Threads{
      constructor(ctx){
        const db=this.db=ctx.storage.sql
        for(const sql of ["CREATE TABLE accounts(username TEXT PRIMARY KEY)","CREATE TABLE players(id TEXT,username TEXT)",
          "CREATE TABLE game_identities(game_id TEXT PRIMARY KEY)","CREATE TABLE user_limits(username TEXT,suspended INTEGER)",
          "CREATE TABLE social_edges(sender TEXT,recipient TEXT,kind TEXT)","CREATE TABLE review_eligibility(game TEXT,username TEXT)",
          "INSERT INTO accounts VALUES ('a'),('b'),('creator')","INSERT INTO players VALUES('1','a'),('2','b')",
          "INSERT INTO review_eligibility VALUES('builtin-x','a')"])db.exec(sql)
        initCommunity(db)
      }
      async fetch(req){
        const db=this.db,b=await req.json()
        if(b.action==='flags')return Response.json(commentFlags(db))
        if(b.action==='resolve')return Response.json(resolveComment(db,b.id,true))
        if(b.action==='block')db.exec("INSERT INTO social_edges VALUES('1','2','block')")
        return community(db,b.user,'builtin-x',1,'creator',{...b,viewer:b.user,release:1},500000)
      }
    }
    export default {fetch:(req,env)=>env.T.getByName('t').fetch(req)}
  `}}).outputFiles[0].text
  const mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    durableObjects:{T:{className:'Threads',useSQLite:true,unsafeUniqueKey:'threads'}}}))
  try{
    const send=(user:string|null,action:string,data:object={})=>mf.dispatchFetch('https://example.invalid',{method:'POST',body:JSON.stringify({user,action,...data})})
    expect((await send(null,'like',{enabled:true})).status).toBe(401)
    expect((await send('b','comment',{text:'great'})).status).toBe(403)
    expect((await send('a','comment',{text:'email me at me@example.org'})).status).toBe(422)
    const {list:[{id}]}=await (await send('a','comment',{text:'The final pathway looks great.'})).json() as {list:{id:string}[]}
    expect((await send('a','comment',{text:'more'})).status).toBe(429)
    expect(await (await send('b','removeComment',{id})).json()).toMatchObject({list:[{id}]})
    for(let i=0;i<2;i++)expect(await (await send('b','like',{enabled:true})).json()).toMatchObject({likes:1,liked:1})
    expect(await (await send('b','reportComment',{id})).json()).toMatchObject({list:[]})
    expect(await (await send(null,'conversation')).json()).toMatchObject({list:[{id}]})
    expect(await (await send('creator','flags')).json()).toMatchObject([{id,reports:1}])
    expect(await (await send('creator','resolve',{id})).json()).toBe(true)
    expect(await (await send('creator','resolve',{id})).json()).toBe(false)
    expect(await (await send(null,'conversation')).json()).toMatchObject({list:[],likes:1})
  }finally{await mf.dispose()}
},30000)
