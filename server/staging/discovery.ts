import type {SqlStorage} from '@cloudflare/workers-types'
import {galleryGames} from '../../src/catalog'
import {creatorHandle} from '../../src/creatorBrowse'
import {publicReviewGame} from './reviews'
import {liveCondition} from './releases'
import {community,initCommunity} from './community'

const day=86400000
const fail=(error:string,status=400)=>Response.json({error},{status})
// The only source of discoverable creator handles is a currently public game.
const visible=`FROM projects p JOIN game_identities i ON i.project=p.id
 JOIN game_releases g ON ${liveCondition} WHERE p.visibility='public'
 AND NOT EXISTS(SELECT 1 FROM blocked_games WHERE project=p.id)
 AND NOT EXISTS(SELECT 1 FROM project_lifecycle WHERE project=p.id AND trashed_at IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM user_limits WHERE username=p.owner AND suspended=1)`
export function initDiscovery(db:SqlStorage){
  initCommunity(db)
  db.exec(`CREATE TABLE IF NOT EXISTS discover_settings(
   project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
   release INTEGER NOT NULL, remix INTEGER NOT NULL, jam INTEGER)`)
  db.exec(`CREATE TABLE IF NOT EXISTS discover_origins(
   project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
   source TEXT REFERENCES projects(id) ON DELETE SET NULL, release INTEGER NOT NULL)`)
  db.exec(`CREATE TABLE IF NOT EXISTS discover_follows(
   viewer TEXT REFERENCES accounts(username) ON DELETE CASCADE,
   author TEXT REFERENCES accounts(username) ON DELETE CASCADE, PRIMARY KEY(viewer,author))`)
  db.exec('CREATE INDEX IF NOT EXISTS following_author ON discover_follows(author)')
  db.exec(`CREATE TABLE IF NOT EXISTS discover_entrants(
   username TEXT REFERENCES accounts(username) ON DELETE CASCADE, game TEXT NOT NULL,
   published TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE, PRIMARY KEY(username,game))`)
  db.exec(`CREATE TABLE IF NOT EXISTS discover_scores(
   username TEXT, game TEXT, release INTEGER, day INTEGER, score INTEGER, at INTEGER,
   PRIMARY KEY(username,game,release,day), FOREIGN KEY(username,game)
   REFERENCES discover_entrants(username,game) ON DELETE CASCADE)`)
  db.exec('CREATE INDEX IF NOT EXISTS score_game_day ON discover_scores(game,release,day,score DESC)')
  db.exec(`CREATE TABLE IF NOT EXISTS discover_rounds(
   game TEXT, published TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE,
   release INTEGER, day INTEGER, plays INTEGER, PRIMARY KEY(game,release,day))`)
}

// Only called after the existing replay, elapsed time and single-use ticket checks.
export function verifiedFinish(db:SqlStorage,user:string|null,game:string,release:number,score:number,now:number){
  const date=Math.floor(now/day)
  db.exec(`INSERT INTO discover_rounds VALUES(?,?,?,?,1)
   ON CONFLICT(game,release,day) DO UPDATE SET plays=plays+1`,game,game.startsWith('builtin-')?null:game,release,date)
  if(!user)return
  db.exec(`INSERT INTO discover_scores SELECT username,game,?,?,?,? FROM discover_entrants
   WHERE username=? AND game=? ON CONFLICT(username,game,release,day) DO UPDATE SET
   score=excluded.score,at=excluded.at WHERE score<excluded.score`,release,date,score,now,user,game)
}

export function discover(db:SqlStorage,user:string|null,b:Record<string,unknown>,now:number){
  const date=Math.floor(now/day),week=Math.floor((date+3)/7)
  const {action,slug}=b
  if(action==='feed'){
    const creator=b.creator
    if(creator!==undefined&&!creatorHandle(creator))return fail('Choose a valid creator handle.')
    const favorites=new Set(user?db.exec<{game:string}>(`SELECT l.game FROM player_library l JOIN players u ON u.id=l.player
      WHERE u.username=? AND l.favorited IS NOT NULL`,user).toArray().map(row=>row.game):[])
    const saved:string[]=[]
    const rows=db.exec<{slug:string;owner:string;game:string;release:number;published:number;id:string}>(
      'SELECT p.slug,p.owner,p.id,p.published,i.game_id game,g.number release '+visible+
      (creator?' AND p.owner=?':'')+' ORDER BY p.published DESC,p.id LIMIT 100',...(creator?[creator]:[])).toArray()
    const stats=db.exec<{game:string;release:number;plays:number;weekly:number}>(`SELECT game,release,sum(plays) plays,
     sum(CASE WHEN day>=? THEN plays ELSE 0 END) weekly FROM discover_rounds
     WHERE day>=? GROUP BY game,release`,week*7-3,date-6).toArray()
    const plays=new Map(stats.map(r=>[r.game+'_'+r.release,r.plays]))
    const jams=new Map(stats.map(r=>[r.game+'_'+r.release,r.weekly]))
    const weekly:Record<string,number>={}
    const ranked:Record<string,number>={}
    for(const game of galleryGames) {
      const info=publicReviewGame(db,game.slug)!
      if(favorites.has(info.gameId))saved.push(game.slug)
      ranked[game.slug]=plays.get(info.gameId+'_'+info.number)??0
    }
    const following=user?db.exec<{author:string}>('SELECT author FROM discover_follows WHERE viewer=?',user).toArray().map(a=>a.author):[]
    const authors:Record<string,number>=Object.create(null)
    const releases=rows.map(r=>{
      if(favorites.has(r.game))saved.push(r.slug)
      if(!Object.hasOwn(authors,r.owner))authors[r.owner]=db.exec<{n:number}>('SELECT count(*) n FROM discover_follows WHERE author=?',r.owner).one().n
      const flags=db.exec<{remix:number;jam:number}>('SELECT remix,jam FROM discover_settings WHERE project=? AND release=?',r.id,r.release).toArray()[0]
      const origin=db.exec<{slug:string;owner:string;version:number}>(
        'SELECT p.slug,p.owner,(SELECT release FROM discover_origins WHERE project=?) version '+visible+
        ' AND p.id=(SELECT source FROM discover_origins WHERE project=?)',r.id,r.id).toArray()[0]
      ranked[r.slug]=plays.get(r.game+'_'+r.release)??0
      weekly[r.slug]=jams.get(r.game+'_'+r.release)??0
      return {slug:r.slug,owner:r.owner,published:r.published,release:r.release,remix:!!flags?.remix,jam:flags?.jam===week,origin}
    })
    return Response.json({viewer:user,following,authors,releases,ranked,weekly,saved,today:galleryGames[date%galleryGames.length].slug})
  }
  if(typeof slug!=='string'||!/^[a-z0-9-]{1,64}$/.test(slug))return fail('Choose a public game.')
  const game=publicReviewGame(db,slug)
  if(!game||!game.gameId.startsWith('builtin-')&&!db.exec('SELECT 1 '+visible+' AND p.slug=?',slug).toArray().length)
    return fail('Game unavailable.',404)
  const {owner,gameId,number}=game
  if(typeof action==='string'&&['conversation','like','comment','removeComment','reportComment'].includes(action))
    return community(db,user,gameId,number,owner,b,now)
  if(action==='readSettings'){
    if(!user||user!==owner||gameId.startsWith('builtin-')||b.release!==number)return fail('Reload your release.',403)
    const row=db.exec<{remix:number;jam:number}>(`SELECT remix,jam FROM discover_settings WHERE
      project=(SELECT id FROM projects WHERE slug=?) AND release=?`,slug,number).toArray()[0]
    return Response.json({remix:!!row?.remix,jam:row?.jam===week})
  }
  if(action==='follow'){
    if(!user)return fail('Sign in to follow creators.',401)
    if(owner===user||gameId.startsWith('builtin-')||owner!==b.owner||typeof b.enabled!=='boolean')return fail('Choose another creator.')
    if(b.enabled)db.exec('INSERT OR IGNORE INTO discover_follows VALUES(?,?)',user,owner)
    else db.exec('DELETE FROM discover_follows WHERE viewer=? AND author=?',user,owner)
    return Response.json({ok:true})
  }
  if(action==='settings'){
    if(!user||user!==owner||gameId.startsWith('builtin-'))return fail('Creator access required.',403)
    if(b.release!==number||typeof b.remix!=='boolean'||typeof b.jam!=='boolean')return fail('Reload the current release.',409)
    db.exec(`INSERT OR REPLACE INTO discover_settings SELECT id,?,?,? FROM projects WHERE slug=? AND owner=?`,
      number,+b.remix,b.jam?week:null,slug,user)
    return Response.json({ok:true})
  }
  if(action==='join'){
    if(!user||user===owner)return fail('Sign in with a player account to compete.',403)
    if(typeof b.enabled!=='boolean'||b.viewer!==user)return fail('Reload to confirm your account.',409)
    if(b.enabled)db.exec('INSERT OR IGNORE INTO discover_entrants VALUES(?,?,?)',user,gameId,gameId.startsWith('builtin-')?null:gameId)
    else db.exec('DELETE FROM discover_entrants WHERE username=? AND game=?',user,gameId)
  }else if(action!=='board')return fail('Unknown request.')
  const joined=!!user&&!!db.exec('SELECT 1 FROM discover_entrants WHERE username=? AND game=?',user,gameId).toArray().length
  if(b.friends&&!user)return fail('Sign in to see friends.',401)
  const filter=b.friends?`AND (d.username=? OR EXISTS(
    SELECT 1 FROM social_edges e JOIN players me ON me.username=? JOIN players other ON other.username=d.username
    WHERE e.kind='friend' AND e.accepted=1 AND (e.sender=me.id AND e.recipient=other.id OR e.sender=other.id AND e.recipient=me.id)
    AND NOT EXISTS(SELECT 1 FROM social_edges b WHERE b.kind='block' AND
    (b.sender=me.id AND b.recipient=other.id OR b.sender=other.id AND b.recipient=me.id))))`:''
  const scores=db.exec(`SELECT username,max(score) score FROM discover_scores d WHERE game=? AND release=? AND day>=? ${filter}
   AND NOT EXISTS(SELECT 1 FROM user_limits WHERE username=d.username AND suspended=1)
   GROUP BY username ORDER BY score DESC,username LIMIT 20`,gameId,number,b.daily?date:0,...(b.friends?[user,user]:[])).toArray()
  return Response.json({viewer:user,joined,owner,number,scores})
}
