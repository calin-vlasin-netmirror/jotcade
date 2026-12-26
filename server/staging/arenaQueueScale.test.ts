import {expect,test} from 'vitest'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {buildSync} from 'esbuild'

// A CPU/SQLite workload for the single match registry. This is a batch of
// outstanding reservations, independent of the end-to-end WebSocket load test.
test('one registry packs 1000 pending searches into 100 release-, pool- and rating-specific rooms',async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],
    stdin:{resolveDir:process.cwd(),contents:`
    import {initSearch,reserveSearch,syncSearch,fairSeats} from './server/staging/arenaQueue'
    export class Batch {
      constructor(ctx){this.db=ctx.storage.sql}
      async fetch(){
        const db=this.db
        db.exec("CREATE TABLE arena_rooms(code TEXT PRIMARY KEY,game TEXT,version INTEGER,expires INTEGER,starts INTEGER,seats INTEGER)")
        db.exec("CREATE TABLE arena_ladder(game TEXT,version INTEGER,player TEXT,rating INTEGER,PRIMARY KEY(game,version,player))")
        db.exec("CREATE TABLE players(id TEXT PRIMARY KEY,username TEXT)")
        db.exec("CREATE TABLE user_limits(username TEXT,suspended INTEGER)")
        initSearch(db)
        const now=Date.now()
        // Interleave five pools per release, one guest and four rated. Mix
        // the 1000-rated guests with signed-in players of similar skill.
        for(let n=0;n<1000;n++){
          const version=n%2+1,band=Math.floor(n/2)%5,id=String(n)
          const rating=800+band*200+Math.floor(n/10)%10
          const peer=(band?'p':'g')+id
          if(band){
            db.exec('INSERT INTO players VALUES(?,?)',id,'bot'+id)
            db.exec("INSERT INTO arena_ladder VALUES('local',?,?,?)",version,id,rating)
          }
          const enter=()=>reserveSearch(db,'local',version,peer,band?id:null,10,now+n)
          const seat=enter()
          if(seat.ticket!==enter().ticket||seat.rating!==(band?rating:1000))throw Error('Bad reservation')
          const response=syncSearch(db,{code:seat.code,action:'connect',tickets:[seat.ticket]},now+n)
          if(!(await response.json()).ok)throw Error('Lease failed')
        }
        const rooms=db.exec("SELECT DISTINCT code FROM arena_queue").toArray()
        let rated=0,maxDifference=0
        for(const {code} of rooms){
          const rows=db.exec('SELECT * FROM arena_queue WHERE code=?',code).toArray()
          if(rows.length!==10||rows.some(r=>r.version!==rows[0].version||r.account!==rows[0].account))throw Error('Mixed pool')
          const values=rows.map(r=>r.rating)
          if(Math.max(...values)-Math.min(...values)>9)throw Error('Bad spread')
          const seats=fairSeats(values,5)
          if(new Set(seats).size!==10)throw Error('Shared seats')
          const tickets=[]
          let difference=0
          seats.forEach((seat,i)=>{tickets[seat]=rows[i].ticket;difference+=values[i]*(seat<5?1:-1)})
          maxDifference=Math.max(maxDifference,Math.abs(difference))
          const reply=await syncSearch(db,{action:'start',code,tickets},now+1000).json()
          if(reply.ranked!==!!rows[0].account)throw Error('Wrong rating policy')
          if(reply.ranked)rated++
        }
        return Response.json({rooms:rooms.length,rated,maxDifference,
          lineups:db.exec('SELECT count(*) AS n FROM arena_lineups').one().n,
          pending:db.exec('SELECT count(*) AS n FROM arena_queue').one().n})
      }
    }
    export default {fetch(req,env){return env.BATCH.getByName('local').fetch(req)}}
    `}}).outputFiles[0].text
  const mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',
    compatibilityFlags:['nodejs_compat'],durableObjects:{BATCH:{className:'Batch',useSQLite:true}}}))
  try{
    const response=await mf.dispatchFetch('https://local.test/')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({rooms:100,rated:80,maxDifference:1,lineups:800,pending:0})
  }finally{await mf.dispose()}
},30000)
