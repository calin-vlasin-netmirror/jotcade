import {createHash,randomBytes,randomInt} from 'node:crypto'
import type {SqlStorage} from '@cloudflare/workers-types'
import type {Bracket,CupRank,CupView} from '../../src/creative/duo/cup'
import {resolveRelease} from './games'
import {DUEL_SECONDS} from '../../src/creative/duo/protocol'
import {HZ} from '../../src/creative/tape'

type Cup={code:string;game:string;version:number;expires:number;season:string;finished:number}
type Round={cup:string;round:number;room:string;a:number;b:number;winner:number}
const fail=(error:string,status=400)=>Response.json({error},{status})
const code=()=>randomBytes(6).toString('hex').toUpperCase()
const season=(ms:number)=>new Date(ms).toISOString().slice(0,7)
const valid=(s:unknown):s is string=>typeof s==='string'&&/^[A-F0-9]{12}$/.test(s)
export const accountPeer=(player:string)=>createHash('sha256').update('account:'+player).digest('hex')

export function initCups(db:SqlStorage){
  db.exec('CREATE TABLE IF NOT EXISTS duo_cups(code TEXT PRIMARY KEY,game TEXT NOT NULL REFERENCES game_identities(game_id) ON DELETE CASCADE,version INTEGER NOT NULL,expires INTEGER NOT NULL,season TEXT NOT NULL,finished INTEGER NOT NULL DEFAULT 0)')
  db.exec('CREATE INDEX IF NOT EXISTS duo_cup_expiry ON duo_cups(expires)')
  db.exec('CREATE TABLE IF NOT EXISTS duo_entrants(cup TEXT NOT NULL REFERENCES duo_cups(code) ON DELETE CASCADE,slot INTEGER NOT NULL,player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,PRIMARY KEY(cup,slot),UNIQUE(cup,player))')
  db.exec('CREATE INDEX IF NOT EXISTS duo_entered ON duo_entrants(player)')
  db.exec('CREATE TABLE IF NOT EXISTS duo_rounds(cup TEXT NOT NULL REFERENCES duo_cups(code) ON DELETE CASCADE,round INTEGER NOT NULL,room TEXT UNIQUE NOT NULL,a INTEGER NOT NULL,b INTEGER NOT NULL,winner INTEGER NOT NULL DEFAULT -1,PRIMARY KEY(cup,round))')
  db.exec('CREATE TABLE IF NOT EXISTS duo_seasons(game TEXT NOT NULL REFERENCES game_identities(game_id) ON DELETE CASCADE,version INTEGER NOT NULL,season TEXT NOT NULL,player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,titles INTEGER NOT NULL,wins INTEGER NOT NULL,games INTEGER NOT NULL,PRIMARY KEY(game,version,season,player))')
  db.exec('CREATE INDEX IF NOT EXISTS duo_champions ON duo_seasons(game,version,season,titles DESC,wins DESC)')
}
const roster=(db:SqlStorage,cup:string)=>db.exec<{player:string;slot:number;username:string;blocked:number}>(
  'SELECT e.player,e.slot,p.username,coalesce(u.suspended,0) blocked FROM duo_entrants e JOIN players p ON p.id=e.player LEFT JOIN user_limits u ON u.username=p.username WHERE e.cup=? ORDER BY e.slot',cup).toArray()
const matches=(db:SqlStorage,cup:string)=>db.exec<Round>('SELECT * FROM duo_rounds WHERE cup=? ORDER BY round',cup).toArray()
function book(db:SqlStorage,cup:Cup,round:number,a:number,b:number){
  const room=code()
  db.exec('INSERT INTO duo_rooms VALUES(?,?,?,?)',room,cup.game,cup.version,cup.expires)
  db.exec('INSERT INTO duo_rounds(cup,round,room,a,b) VALUES(?,?,?,?,?)',cup.code,round,room,a,b)
}
export function cupSeat(db:SqlStorage,room:string,peer:string){
  const row=db.exec<Round>('SELECT * FROM duo_rounds WHERE room=?',room).toArray()[0]
  if(!row)return
  const entrants=roster(db,row.cup)
  if(row.winner!==-1||entrants.length!==4||entrants.some(r=>r.blocked))return fail('This cup match is closed.',409)
  const peers=[row.a,row.b].map(i=>accountPeer(entrants[i].player))
  return peers.includes(peer)?peers:fail('This tournament seat is reserved.',403)
}

// Only private requests from the authoritative room reach this function.
// Compare-and-set prevents retries from advancing twice. All SQL operations
// run together inside the enclosing StudioStore transaction.
export function validDuelReceipt(seat:0|1,tick:unknown,scores:unknown){
  return typeof tick==='number'&&Number.isInteger(tick)&&tick>=1&&tick<=DUEL_SECONDS*HZ&&
    Array.isArray(scores)&&scores.length===2&&scores.every(n=>Number.isInteger(n)&&n>=0&&n<=100&&n%25===0&&n<=Math.ceil(tick/5)*25)&&
    scores[seat]>scores[1-seat]&&(scores[seat]===100||tick===DUEL_SECONDS*HZ)
}
export function cupResult(db:SqlStorage,receipt:Record<string,unknown>,now:number){
  const {code:room,winner:seat,tick,scores}=receipt
  if(!valid(room)||seat!==0&&seat!==1)return fail('Invalid result.')
  if(!validDuelReceipt(seat,tick,scores))return fail('Invalid round scores.')
  const row=db.exec<Round>('SELECT * FROM duo_rounds WHERE room=?',room).toArray()[0]
  if(!row)return fail('Unknown match.',404)
  const cup=db.exec<Cup>('SELECT * FROM duo_cups WHERE code=? AND expires>?',row.cup,now).toArray()[0]
  if(!cup)return fail('Cup expired.',409)
  const slug=db.exec<{slug:string}>('SELECT p.slug FROM game_identities i JOIN projects p ON p.id=i.project WHERE i.game_id=?',cup.game).toArray()[0]?.slug
  if(!slug||resolveRelease(db,slug)?.release.number!==cup.version)return fail('Release changed.',409)
  const winner=seat===0?row.a:row.b
  if(row.winner!==-1)return row.winner===winner?Response.json({ok:true}):fail('Already settled.',409)
  const entrants=roster(db,cup.code)
  if(entrants.length!==4||entrants.some(r=>r.blocked))return fail('Roster no longer available.',409)
  db.exec('UPDATE duo_rounds SET winner=? WHERE room=? AND winner=-1',winner,room)
  const rounds=matches(db,cup.code)
  if(rounds.length===2&&rounds.every(r=>r.winner>=0))book(db,cup,2,rounds[0].winner,rounds[1].winner)
  if(row.round===2){
    db.exec('UPDATE duo_cups SET finished=1 WHERE code=?',cup.code)
    for(const {player,slot} of entrants){
      const wins=rounds.filter(r=>r.winner===slot).length
      const games=rounds.filter(r=>r.a===slot||r.b===slot).length
      db.exec('INSERT INTO duo_seasons VALUES(?,?,?,?,?,?,?) ON CONFLICT(game,version,season,player) DO UPDATE SET titles=titles+excluded.titles,wins=wins+excluded.wins,games=games+excluded.games',
        cup.game,cup.version,cup.season,player,Number(slot===winner),wins,games)
    }
  }
  return Response.json({ok:true})
}

export function cupAction(db:SqlStorage,game:string,version:number,player:string|undefined,b:Record<string,unknown>,now:number){
  const current=season(now)
  db.exec('DELETE FROM duo_cups WHERE expires<=?',now)
  const leaders=(month:string)=>db.exec<CupRank>('SELECT p.username,s.titles,s.wins,s.games FROM duo_seasons s JOIN players p ON p.id=s.player LEFT JOIN user_limits u ON u.username=p.username WHERE s.game=? AND s.version=? AND s.season=? AND coalesce(u.suspended,0)=0 ORDER BY s.titles DESC,s.wins DESC,p.username LIMIT 25',game,version,month).toArray()
  if(b.op==='scores')return Response.json({season:current,leaders:leaders(current)})
  if(!player)return fail('Sign in to enter a cup.',401)
  const busy=()=>db.exec('SELECT 1 FROM duo_entrants e JOIN duo_cups c ON c.code=e.cup WHERE c.game=? AND c.version=? AND e.player=? AND c.finished=0',game,version,player).toArray().length
  let token=b.code
  if(b.op==='create'){
    if(busy())return fail('Finish or leave your active cup first.',409)
    token=code()
    db.exec('INSERT INTO duo_cups(code,game,version,expires,season) VALUES(?,?,?,?,?)',token as string,game,version,now+45*60000,current)
    db.exec('INSERT INTO duo_entrants VALUES(?,?,?)',token as string,0,player)
  }
  if(b.op==='mine')token=db.exec<{cup:string}>('SELECT e.cup FROM duo_entrants e JOIN duo_cups c ON c.code=e.cup WHERE c.game=? AND c.version=? AND e.player=? ORDER BY c.expires DESC LIMIT 1',game,version,player).toArray()[0]?.cup
  if(!valid(token))return fail('Enter a current tournament code.')
  const cup=db.exec<Cup>('SELECT * FROM duo_cups WHERE game=? AND version=? AND code=?',game,version,token).toArray()[0]
  if(!cup)return fail('Tournament not found for this release.',404)
  let people=roster(db,token)
  let seat=people.find(r=>r.player===player)?.slot
  if(b.op==='enter'&&seat===undefined){
    if(people.length>=4||matches(db,token).length||busy())return fail('Roster locked or you are already entered.',409)
    seat=[0,1,2,3].find(i=>!people.some(r=>r.slot===i))!
    db.exec('INSERT INTO duo_entrants VALUES(?,?,?)',token,seat,player)
    people=roster(db,token)
    if(people.length===4){
      const ids=[0,1,2,3]
      for(let i=ids.length-1;i>0;i--){
        const pick=randomInt(i+1),temp=ids[i]
        ids[i]=ids[pick];ids[pick]=temp
      }
      book(db,cup,0,ids[0],ids[1]);book(db,cup,1,ids[2],ids[3])
    }
  }
  if(seat===undefined)return fail('Join this tournament first.',403)
  const rounds=matches(db,token)
  if(b.op==='leave'){
    if(rounds.length)return fail('Bracket locked. Unfinished cups expire after 45 minutes.',409)
    if(seat===0)db.exec('DELETE FROM duo_cups WHERE code=?',token)
    else db.exec('DELETE FROM duo_entrants WHERE cup=? AND player=?',token,player)
    return Response.json({season:current,leaders:leaders(current)})
  }
  const names:string[]=[]
  for(const r of people)names[r.slot]=r.blocked?'Unavailable':r.username
  const bracket:Bracket={code:token,expires:cup.expires,names,seat,matches:rounds.map(({round,a,b,winner,room})=>({
    round,a,b,winner,room:winner===-1&&(seat===a||seat===b)?room:undefined}))}
  const result:CupView={season:cup.season,leaders:leaders(cup.season),bracket}
  return Response.json(result)
}
