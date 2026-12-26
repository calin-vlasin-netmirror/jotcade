import type {SqlStorage} from '@cloudflare/workers-types'
import {publicRisk} from './safety'

export function initCommunity(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS play_likes(
    game TEXT NOT NULL,project_game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE,
    author TEXT REFERENCES accounts(username) ON DELETE CASCADE,PRIMARY KEY(game,author))`)
  db.exec(`CREATE TABLE IF NOT EXISTS play_comments(
    id TEXT PRIMARY KEY,game TEXT NOT NULL,project_game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE,
    author TEXT REFERENCES accounts(username) ON DELETE CASCADE,release INTEGER,created INTEGER,body TEXT,hidden INTEGER DEFAULT 0)`)
  db.exec('CREATE INDEX IF NOT EXISTS visible_comments ON play_comments(game,hidden,created DESC)')
  db.exec('CREATE INDEX IF NOT EXISTS authored_comments ON play_comments(author,created)')
  db.exec(`CREATE TABLE IF NOT EXISTS comment_reports(comment TEXT REFERENCES play_comments(id) ON DELETE CASCADE,
    author TEXT REFERENCES accounts(username) ON DELETE CASCADE,PRIMARY KEY(comment,author))`)
}

export function community(db:SqlStorage,user:string|null,game:string,release:number,owner:string,b:Record<string,unknown>,now:number){
  const fail=(status:number,error:string)=>Response.json({error},{status})
  const project=game.startsWith('builtin-')?null:game
  if(b.action!=='conversation'){
    if(!user)return fail(401,'Sign in to participate.')
    if(user!==b.viewer||b.release!==release)return fail(409,'The account or game changed. Reopen the discussion.')
    if(b.action==='like'&&typeof b.enabled==='boolean'){
      if(user===owner)return fail(403,'You cannot like your own release.')
      if(b.enabled)db.exec('INSERT OR IGNORE INTO play_likes VALUES(?,?,?)',game,project,user)
      else db.exec('DELETE FROM play_likes WHERE game=? AND author=?',game,user)
    }else if(b.action==='comment'){
      const text=typeof b.text==='string'?b.text.trim():''
      if(!text||text.length>320||/[<>\p{Cc}\p{Cf}]/u.test(text)||/(?:https?:\/\/|www\.)/i.test(text))return fail(400,'Write one line of up to 320 characters without links.')
      const warning=publicRisk(text)
      if(warning)return fail(422,warning)
      if(user!==owner&&!db.exec('SELECT 1 FROM review_eligibility WHERE username=? AND game=?',user,game).toArray().length)
        return fail(403,'Finish a verified round before commenting.')
      if(db.exec('SELECT 1 FROM play_comments WHERE author=? AND created>?',user,now-15000).toArray().length)return fail(429,'Wait 15 seconds before posting again.')
      db.exec('INSERT INTO play_comments(id,game,project_game,author,release,created,body) VALUES(?,?,?,?,?,?,?)',
        crypto.randomUUID(),game,project,user,release,now,text)
    }else if(b.action==='removeComment'&&typeof b.id==='string'){
      db.exec('DELETE FROM play_comments WHERE id=? AND game=? AND author=?',b.id,game,user)
    }else if(b.action==='reportComment'&&typeof b.id==='string'){
      db.exec('INSERT OR IGNORE INTO comment_reports SELECT id,? FROM play_comments WHERE id=? AND game=? AND author<>? AND hidden=0',user,b.id,game,user)
    }else return fail(400,'Unknown action.')
  }
  const list=db.exec(`SELECT c.id,c.author,c.release,c.body,c.created FROM play_comments c
    WHERE c.game=? AND c.hidden=0 AND NOT EXISTS(SELECT 1 FROM user_limits WHERE username=c.author AND suspended=1)
    AND NOT EXISTS(SELECT 1 FROM comment_reports WHERE comment=c.id AND author=?)
    AND NOT EXISTS(SELECT 1 FROM players a JOIN players b ON b.username=c.author JOIN social_edges e ON
      ((e.sender=a.id AND e.recipient=b.id) OR (e.sender=b.id AND e.recipient=a.id))
      WHERE e.kind='block' AND a.username=?)
    ORDER BY c.created DESC LIMIT 40`,game,user,user).toArray()
  const totals=db.exec('SELECT count(*) likes,coalesce(max(author=?),0) liked FROM play_likes l WHERE game=? AND NOT EXISTS(SELECT 1 FROM user_limits WHERE username=l.author AND suspended=1)',user,game).one()
  return Response.json({viewer:user,owner,release,...totals,list})
}
export function commentFlags(db:SqlStorage){
  return db.exec<{id:string;author:string;body:string;created:number;release:number;reports:number}>(`SELECT c.id,c.author,c.body,c.created,c.release,count(*) reports FROM play_comments c
    JOIN comment_reports r ON c.id=r.comment WHERE c.hidden=0 GROUP BY c.id ORDER BY reports DESC,c.created LIMIT 100`).toArray()
}
export function resolveComment(db:SqlStorage,id:string,hide:boolean){
  if(!db.exec('DELETE FROM comment_reports WHERE comment=?',id).rowsWritten)return false
  if(hide)db.exec('UPDATE play_comments SET hidden=1 WHERE id=?',id)
  return true
}
