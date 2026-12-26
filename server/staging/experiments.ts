import type {SqlStorage} from '@cloudflare/workers-types'
import {sha} from './providers'
import {liveCondition} from './releases'

const DAY=86400000
export function initExperiments(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS opening_tests(
    game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE, release INTEGER, mode TEXT, PRIMARY KEY(game,release))`)
  db.exec(`CREATE TABLE IF NOT EXISTS opening_tickets(
    ticket TEXT PRIMARY KEY REFERENCES review_rounds(ticket) ON DELETE CASCADE, arm TEXT, device TEXT)`)
  db.exec(`CREATE TABLE IF NOT EXISTS opening_groups(
    game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE, release INTEGER, arm TEXT, device TEXT,
    starts INTEGER DEFAULT 0, verified INTEGER DEFAULT 0, wins INTEGER DEFAULT 0, seconds INTEGER DEFAULT 0,
    PRIMARY KEY(game,release,arm,device))`)
  db.exec(`CREATE TABLE IF NOT EXISTS loss_grid(
    game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE, release INTEGER, stage INTEGER, cell INTEGER, losses INTEGER,
    PRIMARY KEY(game,release,stage,cell))`)
  db.exec(`CREATE TABLE IF NOT EXISTS first_plays(
    game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE, token TEXT, player TEXT REFERENCES players(id) ON DELETE CASCADE,
    start INTEGER, d1 INTEGER DEFAULT 0, d7 INTEGER DEFAULT 0, PRIMARY KEY(game,token))`)
  db.exec('CREATE INDEX IF NOT EXISTS plays_age ON first_plays(start)')
  db.exec('CREATE INDEX IF NOT EXISTS plays_person ON first_plays(player)')
  db.exec(`CREATE TABLE IF NOT EXISTS play_sources(
    game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE, release INTEGER, channel TEXT,
    starts INTEGER DEFAULT 0, verified INTEGER DEFAULT 0, PRIMARY KEY(game,release,channel))`)
  db.exec(`CREATE TABLE IF NOT EXISTS source_tickets(
    ticket TEXT PRIMARY KEY REFERENCES review_rounds(ticket) ON DELETE CASCADE, channel TEXT)`)
}
function mode(db:SqlStorage,game:string,release:number){
  return db.exec<{mode:string}>('SELECT mode FROM opening_tests WHERE game=? AND release=?',game,release).toArray()[0]?.mode??'off'
}
// One assignment per player and release. Without consent a guest assignment lasts one browser session.
export function opening(db:SqlStorage,game:string,release:number,ticket:string,user:string|null,key:string,body:Record<string,unknown>,now:number){
  if(game.startsWith('builtin-'))return false
  const device=body.device==='touch'?'touch':body.device==='desktop'?'desktop':'unknown'
  const player=user?db.exec<{id:string}>('SELECT id FROM players WHERE username=?',user).toArray()[0]?.id:null
  const guest=!user&&typeof body.visitor==='string'&&/^[a-f0-9-]{36}$/.test(body.visitor)?body.visitor:null
  const token=sha(game+'|'+(player?'p'+player:'g'+(guest||key)))
  if(player||guest){
    const date=Math.floor(now/DAY)
    db.exec('DELETE FROM first_plays WHERE rowid IN (SELECT rowid FROM first_plays WHERE start<? LIMIT 32)',date-34)
    db.exec(`INSERT INTO first_plays(game,token,player,start) VALUES(?,?,?,?)
      ON CONFLICT(game,token) DO UPDATE SET d1=max(d1,excluded.start=start+1),d7=max(d7,excluded.start=start+7)`,
      game,token,player??null,date)
  }
  const strategy=mode(db,game,release)
  const arm=strategy==='test'?(sha(token+'|'+release).charCodeAt(0)%2?'A':'B'):strategy
  db.exec('INSERT INTO opening_tickets VALUES(?,?,?)',ticket,arm,device)
  const channel=typeof body.channel==='string'&&['discord','tiktok','youtube','challenge','newsletter','community'].includes(body.channel)?body.channel:'direct'
  db.exec('INSERT INTO source_tickets VALUES(?,?)',ticket,channel)
  db.exec(`INSERT INTO play_sources(game,release,channel,starts) VALUES(?,?,?,1)
    ON CONFLICT(game,release,channel) DO UPDATE SET starts=starts+1`,game,release,channel)
  db.exec(`INSERT INTO opening_groups(game,release,arm,device,starts) VALUES(?,?,?,?,1)
    ON CONFLICT(game,release,arm,device) DO UPDATE SET starts=starts+1`,game,release,arm,device)
  return arm==='hint'||arm==='B'
}
export function finishSample(db:SqlStorage,game:string,release:number,ticket:string,won:boolean,seconds:number,stage:number,position?:{x:number;y:number}){
  const sample=db.exec<{arm:string;device:string}>('SELECT arm,device FROM opening_tickets WHERE ticket=?',ticket).toArray()[0]
  if(!sample)return
  db.exec('DELETE FROM opening_tickets WHERE ticket=?',ticket)
  db.exec('UPDATE play_sources SET verified=verified+1 WHERE game=? AND release=? AND channel=(SELECT channel FROM source_tickets WHERE ticket=?)',game,release,ticket)
  db.exec('DELETE FROM source_tickets WHERE ticket=?',ticket)
  db.exec(`UPDATE opening_groups SET verified=verified+1,wins=wins+?,seconds=seconds+?
    WHERE game=? AND release=? AND arm=? AND device=?`,+won,Math.round(seconds),game,release,sample.arm,sample.device)
  if(won)return
  const coord=(v:number)=>Math.min(9,Math.max(0,Math.floor(v*10)))
  const cell=position&&Number.isFinite(position.x)&&Number.isFinite(position.y)?coord(position.x)+coord(position.y)*10:-1
  db.exec(`INSERT INTO loss_grid VALUES(?,?,?,?,1) ON CONFLICT(game,release,stage,cell)
    DO UPDATE SET losses=losses+1`,game,release,stage,cell)
}
export function experiment(db:SqlStorage,user:string,body:Record<string,unknown>,now:number){
  const bad=(status:number,error:string)=>Response.json({error},{status})
  if(typeof body.project!=='string'||!user)return bad(403,'Sign in with your creator account.')
  const row=db.exec<{game:string;release:number}>(`SELECT i.game_id game,g.number release FROM projects p
    JOIN game_identities i ON i.project=p.id JOIN game_releases g ON ${liveCondition}
    WHERE p.id=? AND p.owner=? AND p.visibility='public' AND NOT EXISTS(SELECT 1 FROM blocked_games WHERE project=p.id)`,body.project,user).toArray()[0]
  if(!row)return bad(404,'No current public release.')
  const {game,release}=row
  if(body.mode!==undefined){
    if(!['off','hint','test'].includes(String(body.mode))||typeof body.mode!=='string'||body.release!==release)return bad(409,'Reload this release.')
    db.exec('INSERT OR REPLACE INTO opening_tests VALUES(?,?,?)',game,release,body.mode)
  }
  const today=Math.floor(now/DAY)
  const retention=db.exec(`SELECT count(*) FILTER (WHERE player IS NULL) guests,
    count(*) FILTER(WHERE start<?1-1) eligible1,count(*) FILTER(WHERE start<?1-1 AND d1=1) returned1,
    count(*) FILTER(WHERE start<?1-7) eligible7,count(*) FILTER(WHERE start<?1-7 AND d7=1) returned7
    FROM first_plays WHERE game=?2 AND start>=?1-28`,today,game).one()
  const groups=db.exec('SELECT release,arm,device,starts,verified,wins,seconds FROM opening_groups WHERE game=? AND release=?',game,release).toArray()
  const spots=db.exec('SELECT stage,cell,losses FROM loss_grid WHERE game=? AND release=? ORDER BY stage,cell',game,release).toArray()
  const channels=db.exec('SELECT channel,starts,verified FROM play_sources WHERE game=? AND release=? ORDER BY verified DESC,starts DESC',game,release).toArray()
  return Response.json({mode:mode(db,game,release),release,retention,groups,spots,channels})
}
