import type {SqlStorage} from '@cloudflare/workers-types'
import {randomBytes} from 'node:crypto'

export type QueueSeat={ticket:string;rating:number;joined:number}
type Entry=QueueSeat&{peer:string;code:string;capacity:number;account:number;game:string;version:number;starts:number;ready:number}
export const SEARCH_MS=20000
const LEASE=6500
export const ratingRange=(age:number)=>100+150*Math.min(3,Math.max(0,Math.floor(age/5000)))
export function initSearch(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS arena_queue (
    game TEXT NOT NULL,version INTEGER NOT NULL,peer TEXT NOT NULL,account INTEGER NOT NULL,
    code TEXT NOT NULL REFERENCES arena_rooms(code) ON DELETE CASCADE,
    ticket TEXT NOT NULL UNIQUE,rating INTEGER NOT NULL,capacity INTEGER NOT NULL,
    joined INTEGER NOT NULL,starts INTEGER NOT NULL,expires INTEGER NOT NULL,ready INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(game,version,peer))`)
  db.exec('CREATE INDEX IF NOT EXISTS arena_queue_pool ON arena_queue(game,version,account,rating,starts)')
  db.exec('CREATE INDEX IF NOT EXISTS arena_queue_rooms ON arena_queue(code)')
  db.exec('CREATE INDEX IF NOT EXISTS arena_queue_expiry ON arena_queue(expires)')
  db.exec(`CREATE TABLE IF NOT EXISTS arena_lineups (
    code TEXT NOT NULL REFERENCES arena_rooms(code) ON DELETE CASCADE,
    player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    team INTEGER NOT NULL, PRIMARY KEY(code,player))`)
  db.exec('CREATE INDEX IF NOT EXISTS arena_lineup_player ON arena_lineups(player)')
}

type Rated={rating:number;joined:number}
export function compatible(group:Rated[],now:number){
  const low=Math.min(...group.map(p=>p.rating)),high=Math.max(...group.map(p=>p.rating))
  return group.every(p=>Math.max(p.rating-low,high-p.rating)<=ratingRange(now-p.joined))
}

// Minimize the difference in expected team strength. Empty slots are filled
// by identical bots at the baseline rating. At most 2^10 partitions.
export function fairSeats(ratings:number[],side:number){
  const n=ratings.length
  let best=Infinity,chosen=1
  for(let mask=1;mask<(1<<n);mask+=2){
    let delta=0,left=0
    for(let i=0;i<n;i++){
      const sign=(mask&(1<<i))?1:-1
      if(sign===1)left++
      delta+=(ratings[i]-1000)*sign
    }
    if(Math.abs(2*left-n)>1||Math.abs(delta)>=best)continue
    best=Math.abs(delta)
    chosen=mask
  }
  let a=0,b=side
  return ratings.map((_,i)=>(chosen&(1<<i))?a++:b++)
}

function closest(db:SqlStorage,group:Entry[],now:number,merge:boolean){
  const {game,version,account,code,capacity,starts}=group[0]
  const low=Math.min(...group.map(p=>p.rating)),high=Math.max(...group.map(p=>p.rating))
  // Read whole candidate rooms. A rating filter on individual rows would
  // hide outliers or incorrectly count seats in a partially filled room.
  const list=db.exec<{code:string}>(`SELECT code FROM arena_queue
    WHERE game=? AND version=? AND account=? AND expires>? AND starts>? AND starts<=? AND code<>?
    GROUP BY code HAVING count(*)<=? AND min(rating)>=? AND max(rating)<=? AND min(ready)>=?
    ORDER BY starts,code LIMIT 64`,game,version,account,now,now+(merge?3500:2000),starts,code,
    capacity-group.length,high-550,low+550,Number(merge)).toArray()
  let best=Infinity,destination:Entry|undefined
  for(const row of list){
    const other=db.exec<Entry>('SELECT * FROM arena_queue WHERE code=? AND expires>?',row.code,now).toArray()
    if(!other.length||merge&&other[0].starts===starts&&row.code>=code)continue
    const combined=other.concat(group)
    if(!compatible(combined,now))continue
    const spread=Math.max(...combined.map(p=>p.rating))-Math.min(...combined.map(p=>p.rating))
    if(spread<best){best=spread;destination=other[0]}
    if(best===0)break
  }
  return destination
}

export function reserveSearch(db:SqlStorage,game:string,version:number,peer:string,player:string|null,capacity:number,now:number){
  db.exec('DELETE FROM arena_queue WHERE expires<=?',now)
  const previous=db.exec<Entry>('SELECT * FROM arena_queue WHERE game=? AND version=? AND peer=?',game,version,peer).toArray()[0]
  if(previous)return previous
  const rating=player?db.exec<{rating:number}>('SELECT rating FROM arena_ladder WHERE game=? AND version=? AND player=?',game,version,player).toArray()[0]?.rating??1000:1000
  const entry:Entry={game,version,peer,account:Number(!!player),capacity,code:'',joined:now,starts:now+SEARCH_MS,
    ticket:crypto.randomUUID(),rating,ready:0}
  const room=closest(db,[entry],now,false)
  if(room){
    entry.code=room.code
    entry.starts=room.starts
  }else{
    entry.code=randomBytes(6).toString('hex').toUpperCase()
    db.exec('INSERT INTO arena_rooms(code,game,version,expires,starts,seats) VALUES(?,?,?,?,?,0)',entry.code,game,version,now+6*3600_000,entry.starts)
  }
  db.exec(`INSERT INTO arena_queue(game,version,peer,account,code,ticket,rating,capacity,joined,starts,expires)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`,game,version,peer,entry.account,entry.code,entry.ticket,rating,capacity,now,entry.starts,now+LEASE)
  return entry
}

export function reservation(db:SqlStorage,code:string,peer:string,now:number){
  return db.exec<QueueSeat>('SELECT ticket,rating,joined FROM arena_queue WHERE code=? AND peer=? AND expires>?',code,peer,now).toArray()[0]
}

// Only invoked by a room, never via the public list of admission modes.
// SQL transaction ownership belongs to StudioStore.
export function syncSearch(db:SqlStorage,b:Record<string,unknown>,now:number){
  const {code,action,tickets}=b
  if(typeof code!=='string'||!/^[A-F0-9]{12}$/.test(code)||typeof action!=='string'||!['connect','sync','leave','start'].includes(action)
    ||!Array.isArray(tickets)||tickets.length>10||new Set(tickets).size!==tickets.length
    ||!tickets.every(k=>typeof k==='string'&&/^[a-f0-9-]{36}$/.test(k)))return Response.json({ok:false})
  if(action==='leave'){
    for(const ticket of tickets)db.exec('DELETE FROM arena_queue WHERE code=? AND ticket=?',code,ticket)
    return Response.json({ok:true})
  }
  db.exec('DELETE FROM arena_queue WHERE expires<=?',now)
  if(action==='start'){
    // Tickets are in final seat order. Derive participant IDs from live,
    // authenticated reservations instead of accepting a claimed roster.
    const seats=db.exec<{ticket:string;player:string}>(`SELECT q.ticket,p.id AS player FROM arena_queue q
      JOIN players p ON q.peer=('p'||p.id) WHERE q.code=? AND q.ready=1 AND q.account=1
      AND NOT EXISTS(SELECT 1 FROM user_limits u WHERE u.username=p.username AND u.suspended=1)`,code).toArray()
    const roster=tickets.map(t=>seats.find(s=>s.ticket===t)?.player)
    const ranked=roster.length>=2&&roster.length%2===0&&roster.every(Boolean)
    if(ranked)roster.forEach((player,i)=>db.exec('INSERT INTO arena_lineups VALUES(?,?,?)',code,player,Number(i>=roster.length/2)))
    db.exec('DELETE FROM arena_queue WHERE code=?',code)
    return Response.json({ok:true,ranked})
  }
  for(const ticket of tickets)db.exec('UPDATE arena_queue SET ready=1,expires=? WHERE code=? AND ticket=?',now+LEASE,code,ticket)
  const group=db.exec<Entry>('SELECT * FROM arena_queue WHERE code=?',code).toArray()
  const live=group.filter(row=>tickets.includes(row.ticket))
  if(action==='connect')return Response.json({ok:live.length===1})
  if(!live.length||live.length!==group.length||live.length===live[0].capacity)return Response.json({ok:true})
  // Move a smaller cohort as a whole into an older compatible room. The
  // lease protects their destination seats during the socket handoff.
  const target=closest(db,live,now,true)
  if(!target)return Response.json({ok:true})
  db.exec('UPDATE arena_queue SET code=?,starts=?,ready=0 WHERE code=?',target.code,target.starts,code)
  return Response.json({ok:true,transfer:target.code})
}
