import type {SqlStorage} from '@cloudflare/workers-types'
import {createHash,randomBytes} from 'node:crypto'
import {resolveRelease} from './games'
import {profile} from './progress'
import {userLimit} from './admin'
import {initSearch,reservation,reserveSearch,syncSearch,type QueueSeat} from './arenaQueue'
import type {ArenaSpec} from '../../src/arena/types'
import {worldGame} from '../../src/catalog'
import {eloDelta,initSeasons,monthly,updateSeason} from './arenaSeasons'
import {productionBuild} from '../deploymentTarget'
import {frostSpec} from '../../src/arena/frostveil/spec'

// Room codes are unguessable invite links, never credentials for a seat.
export const roomCode=/^[A-F0-9]{12}$/
export const modes=['private','quick','join','watch','replay','rankings'] as const
export type Admission={mode:typeof modes[number];game:string;number:number;code:string;until:number;spec:ArenaSpec
  hero:string;peer:string;player:string|null;starts:number;quick:boolean;search?:QueueSeat}
const failure=(error:string,status=400)=>Response.json({error},{status})
export function initArena(db:SqlStorage){
  db.exec('CREATE TABLE IF NOT EXISTS arena_rooms (code TEXT PRIMARY KEY,game TEXT NOT NULL REFERENCES game_identities(game_id) ON DELETE CASCADE, version INTEGER NOT NULL, expires INTEGER NOT NULL, starts INTEGER NOT NULL, seats INTEGER NOT NULL, settled INTEGER NOT NULL DEFAULT 0)')
  db.exec('CREATE INDEX IF NOT EXISTS arena_match ON arena_rooms(game,version,starts)')
  db.exec('CREATE INDEX IF NOT EXISTS arena_expiry ON arena_rooms(expires)')
  db.exec('CREATE TABLE IF NOT EXISTS arena_ladder (game TEXT NOT NULL REFERENCES game_identities(game_id) ON DELETE CASCADE, version INTEGER NOT NULL, player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, wins INTEGER NOT NULL, losses INTEGER NOT NULL, rating INTEGER NOT NULL, PRIMARY KEY(game,version,player))')
  db.exec('CREATE INDEX IF NOT EXISTS arena_leaders ON arena_ladder(game,version,rating DESC)')
  initSearch(db)
  initSeasons(db)
}

// Only the match object can submit outcomes. Admission is called inside a
// StudioStore SQL transaction. Each room can settle once, even on retry.
function result(db:SqlStorage,b:Record<string,unknown>,now:number){
  const {code,teams,winner}=b
  if(typeof code!=='string'||!roomCode.test(code)||!Array.isArray(teams)||teams.length!==2||
    !teams.every(group=>Array.isArray(group)&&group.length<=5&&group.every(id=>typeof id==='string'))||
    new Set(teams.flat()).size!==teams.flat().length||(winner!==0&&winner!==1))return failure('Invalid result.')
  const match=db.exec<{game:string;version:number}>('UPDATE arena_rooms SET settled=1 WHERE code=? AND settled=0 AND starts>0 AND expires>? RETURNING game,version',code,now).toArray()[0]
  if(!match||!teams[0].length||teams[0].length!==teams[1].length)return Response.json({ranked:false})
  const roster=db.exec<{player:string;team:number}>('SELECT player,team FROM arena_lineups WHERE code=?',code).toArray()
  if(roster.length!==teams.flat().length||!roster.every(row=>teams[row.team].includes(row.player)))
    return Response.json({ranked:false})
  const {game,version}=match
  const sides=(teams as string[][]).map(ids=>ids.flatMap(id=>db.exec<{player:string;rating:number}>(
    'SELECT p.id AS player,coalesce(l.rating,1000) AS rating FROM players p LEFT JOIN arena_ladder l ON p.id=l.player AND l.game=? AND l.version=? WHERE p.id=? AND NOT EXISTS (SELECT 1 FROM user_limits u WHERE u.username=p.username AND u.suspended=1)',game,version,id).toArray()))
  if(sides.some((side,i)=>side.length!==teams[i].length))return Response.json({ranked:false})
  const ratings=sides.map(side=>side.reduce((sum,row)=>sum+row.rating,0)/side.length)
  const points=eloDelta(ratings,winner)
  updateSeason(db,game,version,now,teams,winner)
  const changes:{player:string;rating:number;delta:number}[]=[]
  sides.forEach((side,team)=>{
    const won=Number(team===winner)
    for(const {player,rating} of side){
      const next=Math.max(0,rating+(won?points:-points))
      changes.push({player,rating:next,delta:next-rating})
      db.exec('INSERT INTO arena_ladder VALUES (?,?,?,?,?,?) ON CONFLICT(game,version,player) DO UPDATE SET wins=wins+excluded.wins,losses=losses+excluded.losses,rating=excluded.rating',
        game,version,player,won,1-won,next)
    }
  })
  return Response.json({ranked:true,changes})
}

function roomSource(db:SqlStorage,slug:string){
  if(!productionBuild&&slug==='frostveil'){
    // A built-in has no creator project, revision, payment or publication.
    // game_identities.project is nullable in this SQLite rowid table. Use the
    // unique game_id as the conflict key. User games always use UUIDs.
    const game='builtin:frostveil'
    db.exec('INSERT INTO game_identities(project,game_id) VALUES(NULL,?) ON CONFLICT(game_id) DO NOTHING',game)
    return {game,number:1,spec:frostSpec}
  }
  const source=resolveRelease(db,slug)
  if(source&&worldGame(source.config)&&source.config.arena)
    return {game:source.release.gameId,number:source.release.number,spec:source.config.arena}
}
export function arenaAdmission(db:SqlStorage,username:string|undefined,b:Record<string,unknown>,now:number){
  if(b.mode==='result')return result(db,b,now)
  if(b.mode==='queue')return syncSearch(db,b,now)
  if(username&&userLimit(db,username).suspended)return failure('Account unavailable.',403)
  if(typeof b.slug!=='string'||!/^(?:[a-z0-9-]{1,64}|u\/[a-f0-9]{32})$/.test(b.slug)||
    !modes.some(mode=>mode===b.mode))return failure('Invalid room request.')
  const source=roomSource(db,b.slug)
  if(!source)return failure('This arena is unavailable.',404)
  const {game,number,spec}=source
  db.exec('DELETE FROM arena_rooms WHERE expires<=?',now)
  const player=username?profile(db,username).id:null
  if(b.mode==='rankings'){
    const self=player?(db.exec('SELECT rating,wins,losses FROM arena_ladder WHERE game=? AND version=? AND player=?',game,number,player).toArray()[0]??{rating:1000,wins:0,losses:0}):null
    return Response.json({self,season:monthly(db,game,number,player,now),rankings:db.exec(
      'SELECT p.username AS name,l.wins,l.losses,l.rating FROM arena_ladder l JOIN players p ON l.player=p.id WHERE game=? AND version=? AND NOT EXISTS (SELECT 1 FROM user_limits u WHERE u.username=p.username AND u.suspended=1) ORDER BY rating DESC,wins DESC,p.username LIMIT 30',
      game,number).toArray()})
  }
  if(typeof b.guest!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(b.guest))return failure('Missing browser identity.')
  const hero=typeof b.hero==='string'?b.hero:''
  if(b.mode!=='watch'&&b.mode!=='replay'&&!spec.heroes.includes(hero))return failure('Choose an available hero.')
  const peer=player?'p'+player:'g'+createHash('sha256').update(b.guest).digest('hex')
  let code=b.code
  if(b.mode==='quick'){
    code=reserveSearch(db,game,number,peer,player,spec.teamSize*2,now).code
  }else if(b.mode==='private'){
    code=randomBytes(6).toString('hex').toUpperCase()
    db.exec('INSERT INTO arena_rooms (code,game,version,expires,starts,seats) VALUES(?,?,?,?,0,1)',code as string,game,number,now+6*3600_000)
  }
  if(typeof code!=='string'||!roomCode.test(code))return failure('Use a 12-character room code.')
  const row=db.exec<{starts:number;expires:number}>('SELECT starts,expires FROM arena_rooms WHERE code=? AND game=? AND version=?',code,game,number).toArray()[0]
  if(!row)return failure('Room unavailable for this release. Codes expire after six hours.',404)
  const search=row.starts?reservation(db,code,peer,now):undefined
  const response:Admission={mode:b.mode as Admission['mode'],game,number,code,spec,hero,player,peer,until:row.expires,quick:!!row.starts,starts:row.starts,search}
  return Response.json(response)
}
