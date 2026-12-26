import {test,expect} from 'vitest'
import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {analyze} from '../../src/optimization'
import {publicRisk,releaseRisk} from './safety'
import {baseConfig} from '../../src/game/engine'

test('public copy safeguards exclude private prompts and block contact solicitation and credential leaks',()=>{
  const game={title:'New Game',description:'Jump into the sun',prompt:'ask me at test@example.com',config:baseConfig}
  expect(releaseRisk(game,'')).toBeUndefined()
  expect(releaseRisk({...game,title:'DM test@example.com'},'')).toBeTruthy()
  expect(releaseRisk(game,'Trimite-mi numărul tău')).toBeTruthy()
  expect(publicRisk('Free coins at www.test.invalid')).toBeTruthy()
  expect(publicRisk('Send me your password')).toBeTruthy()
  expect(publicRisk('Collect 10 coins, enter the tunnel and jump.')).toBeUndefined()
})
test('optimization recommendations use sufficient samples and separate unfinished plays',()=>{
  const g={release:2,device:'touch',arm:'A',starts:20,verified:16,wins:3,seconds:105}
  expect(analyze([],[]).prompt).toBeUndefined()
  expect(analyze([{...g,verified:1}],[]).prompt).toContain('first 10 seconds')
  expect(analyze([g],[{stage:2,cell:16,losses:4}]).prompt).toContain('stage 2 near 60–70%')
  expect(analyze([{...g,wins:16}],[]).prompt).toContain('optional')
})
test('SQLite labs isolate creators, split cohorts, aggregate valid results and constrain guest identities',async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],stdin:{resolveDir:process.cwd(),contents:`
    import {initExperiments,opening,finishSample,experiment} from './server/staging/experiments'
    import {initSignals,trackRepeat} from './server/staging/safety'
    export class Labs{
      constructor(state){
        const db=this.db=state.storage.sql
        for(const q of [
          "CREATE TABLE projects(id TEXT PRIMARY KEY,owner TEXT,visibility TEXT,live_version INTEGER)",
          "CREATE TABLE game_identities(game_id TEXT PRIMARY KEY,project TEXT)",
          "CREATE TABLE game_releases(project TEXT,number INTEGER,version INTEGER)",
          "CREATE TABLE blocked_games(project TEXT PRIMARY KEY)",
          "CREATE TABLE players(id TEXT PRIMARY KEY,username TEXT)",
          "CREATE TABLE review_rounds(ticket TEXT PRIMARY KEY)",
          "INSERT INTO projects VALUES ('p','boss','public',2)",
          "INSERT INTO game_identities VALUES ('g','p')",
          "INSERT INTO game_releases VALUES ('p',2,2)",
          "INSERT INTO players VALUES ('acct','visitor')"
        ])db.exec(q)
        initExperiments(db);initExperiments(db);initSignals(db)
      }
      async fetch(req){
        const db=this.db,b=await req.json()
        if(b.run){
          let hints=[]
          for(let i=0;i<12;i++){
            const ticket='a'+i
            const day=i===1?1:i===2?7:0
            db.exec('INSERT INTO review_rounds VALUES(?)',ticket)
            hints.push(opening(db,'g',2,ticket,i>8?'visitor':null,'key'+i,{device:'touch',visitor:i<3?'a'.repeat(36):null},day*86400000))
            finishSample(db,'g',2,ticket,false,20,3,{x:1.1,y:.42})
            finishSample(db,'g',2,ticket,true,42,1)
            trackRepeat(db,'browser','g',2,'12345678',100)
          }
          return Response.json({hints,signals:db.exec('SELECT repeats FROM replay_signal').one()})
        }
        if(b.block)db.exec("INSERT INTO blocked_games VALUES ('p')")
        return experiment(db,b.user,{...b,project:'p'},86400000*8)
      }
    }
    export default {fetch:(req,env)=>env.LABS.getByName('row').fetch(req)}
  `}}).outputFiles[0].text
  const mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    durableObjects:{LABS:{className:'Labs',useSQLite:true,unsafeUniqueKey:'playlab'}}}))
  try{
    const call=(body:object)=>mf.dispatchFetch('https://local.invalid/',{method:'POST',body:JSON.stringify({user:'boss',...body})})
    expect((await call({user:'other'})).status).toBe(404)
    expect((await call({mode:'test',release:1})).status).toBe(409)
    expect((await call({mode:'test',release:2})).status).toBe(200)
    const stats=await (await call({run:true})).json() as {hints:boolean[];signals:{repeats:number}}
    expect(stats.signals.repeats).toBe(12)
    expect(new Set(stats.hints.slice(0,3)).size).toBe(1)
    const lab=await (await call({})).json() as import('../../src/optimization').Experiment
    expect(lab.groups.reduce((n,g)=>n+g.verified,0)).toBe(12)
    expect(lab.groups.every(g=>g.wins===0&&g.starts===g.verified)).toBe(true)
    expect(lab.spots).toEqual([{stage:3,cell:49,losses:12}])
    expect(lab.retention).toEqual({guests:1,eligible1:2,returned1:1,eligible7:2,returned7:1})
    expect(JSON.stringify(lab)).not.toContain('visitor')
    expect((await call({block:true})).status).toBe(404)
  }finally{await mf.dispose()}
},30000)
