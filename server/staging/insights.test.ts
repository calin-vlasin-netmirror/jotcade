import {test,expect} from 'vitest'
import {buildSync} from 'esbuild'
import {convertV4MiniflareOptions,Miniflare} from 'miniflare'

test('creator insights verify ownership, isolate guests and count each signed-in return on closed UTC days',async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',
    stdin:{resolveDir:process.cwd(),contents:`
      import {initInsights,recordFinish,creatorInsights} from './server/staging/insights'
      export class Stats {
        constructor(state){
          const db=this.db=state.storage.sql
          for(const statement of [
            "CREATE TABLE projects(id TEXT PRIMARY KEY, owner TEXT, plays INTEGER)",
            "CREATE TABLE project_lifecycle(project TEXT PRIMARY KEY,trashed_at INTEGER)",
            "CREATE TABLE game_identities(game_id TEXT PRIMARY KEY,project TEXT)",
            "CREATE TABLE game_releases(project TEXT,number INTEGER)",
            "CREATE TABLE play_starts(project TEXT,release_number INTEGER)",
            "CREATE TABLE players(id TEXT PRIMARY KEY,username TEXT UNIQUE)",
            "INSERT INTO projects VALUES('demo','owner',8)",
            "INSERT INTO game_identities VALUES('test-game','demo')",
            "INSERT INTO game_releases VALUES('demo',1),('demo',2)",
            "INSERT INTO play_starts VALUES('demo',1),('demo',2),('demo',2)",
            "INSERT INTO players VALUES('private-id','amy'),('other-id','beth')"
          ])db.exec(statement)
          initInsights(db);initInsights(db)
          const record=(user,day,status,release=1)=>recordFinish(db,user,'test-game',release,status,day*86400000+1000)
          record(null,0,'won');record(null,0,'lost')
          record('amy',0,'won');record('beth',0,'lost')
          record('amy',1,'won',2);record('amy',1,'lost',2);record('beth',2,'lost',2)
        }
        async fetch(req){
          const {day,user,action}=await req.json()
          if(action==='day7')recordFinish(this.db,'amy','test-game',2,'won',7*86400000)
          if(action==='remove')this.db.exec("DELETE FROM players WHERE username='amy'")
          if(action==='trash')this.db.exec("INSERT INTO project_lifecycle VALUES('demo',12345)")
          return creatorInsights(this.db,user,'demo',day*86400000)
        }
      }
      export default {fetch:(req,env)=>env.STATS.getByName('fixture').fetch(req)}
    `}}).outputFiles[0].text
  const mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',
    durableObjects:{STATS:{className:'Stats',useSQLite:true,unsafeUniqueKey:'insights'}}}))
  try{
    await mf.ready
    const call=(day:number,user:string|null='owner',action='')=>mf.dispatchFetch('https://example.invalid/',{
      method:'POST',body:JSON.stringify({day,user,action})})
    expect((await call(1,null)).status).toBe(401)
    expect((await call(1,'other')).status).toBe(404)
    expect(await (await call(1)).json()).toMatchObject({players:2,eligible1:0,returned1:0})
    expect(await (await call(7,'owner','day7')).json()).toMatchObject({eligible1:2,returned1:1,eligible7:0,returned7:0})
    expect(await (await call(8)).json()).toEqual({
      starts:8,finishes:8,wins:4,players:2,eligible1:2,returned1:1,eligible7:2,returned7:1,
      releases:[{number:2,starts:2,finishes:4,wins:2},{number:1,starts:1,finishes:4,wins:2}],
    })
    expect(await (await call(8,'owner','remove')).json()).toMatchObject({players:1,finishes:8,returned1:0,returned7:0})
    expect((await call(8,'owner','trash')).status).toBe(404)
  }finally{await mf.dispose()}
},30000)
