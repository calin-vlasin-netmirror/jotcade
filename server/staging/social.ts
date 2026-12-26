import type {SqlStorage} from '@cloudflare/workers-types'
import {resolveRelease} from './games'
export function initSocial(db:SqlStorage){
  db.exec('CREATE TABLE IF NOT EXISTS social_members(player TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE)')
  db.exec('CREATE TABLE IF NOT EXISTS social_edges(id TEXT PRIMARY KEY,sender TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,recipient TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,kind TEXT NOT NULL, accepted INTEGER NOT NULL,link TEXT NOT NULL,expires INTEGER NOT NULL, UNIQUE(sender,recipient,kind))')
  db.exec('CREATE INDEX IF NOT EXISTS social_inbox ON social_edges(recipient)')
  db.exec('CREATE INDEX IF NOT EXISTS social_expiry ON social_edges(expires)')
}

const fail=(error:string,status=400)=>Response.json({error},{status})
type Edge={id:string;sender:string;recipient:string;kind:string;accepted:number;link:string;expires:number}
const pair='((sender=? AND recipient=?) OR (sender=? AND recipient=?))'
function roomLink(db:SqlStorage,code:unknown,now:number){
  if(typeof code!=='string'||!/^[A-F0-9]{12}$/.test(code))return null
  for(const [table,param] of [['duo_rooms','duo'],['arena_rooms','room']]){
    const found=db.exec<{slug:string;version:number;expires:number}>(`SELECT p.slug,r.version,r.expires FROM ${table} r JOIN game_identities i ON i.game_id=r.game JOIN projects p ON p.id=i.project WHERE r.code=? AND r.expires>? AND p.slug IS NOT NULL`,code,now).toArray()[0]
    if(found&&resolveRelease(db,found.slug)?.release.number===found.version)
      return {link:'/play/'+found.slug+'?'+param+'='+code,expires:found.expires}
  }
  return null
}

// One opt-in mailbox per player. No addresses, roster directory, push or email.
export function social(db:SqlStorage,me:string,b:Record<string,unknown>,now:number){
  if(b.playerId!==me)return fail('The active account changed. Reload this page.',409)
  const action=b.action
  const enabled=()=>!!db.exec('SELECT 1 FROM social_members WHERE player=?',me).toArray().length
  db.exec('DELETE FROM social_edges WHERE expires>0 AND expires<=?',now)
  if(action==='enable')db.exec('INSERT OR IGNORE INTO social_members VALUES(?)',me)
  else if(action==='disable'){
    db.exec('DELETE FROM social_members WHERE player=?',me)
    db.exec("DELETE FROM social_edges WHERE (sender=? OR recipient=?) AND kind!='block'",me,me)
  }else if(action!=='list'){
    if(!enabled())return fail('Enable invitations first.',403)
    if(action==='invite'){
      const name=typeof b.username==='string'?b.username.trim().toLowerCase().replace(/^@/,''):''
      const other=db.exec<{id:string}>('SELECT p.id FROM players p JOIN social_members s ON s.player=p.id WHERE p.username=? AND NOT EXISTS(SELECT 1 FROM user_limits u WHERE u.username=p.username AND u.suspended=1)',name).toArray()[0]?.id
      const kind=b.kind
      if(!other||other===me||typeof kind!=='string'||!['friend','party','clan','room'].includes(kind))return fail('Invite unavailable. Check the handle and that both accounts opted in.')
      const existing=db.exec<Edge>('SELECT * FROM social_edges WHERE '+pair,me,other,other,me).toArray()
      if(existing.some(x=>x.kind==='block'))return fail('Invite unavailable. Check the handle and that both accounts opted in.')
      if(kind!=='friend'&&!existing.some(x=>x.kind==='friend'&&x.accepted))return fail('Only accepted friends can join your group or room.',403)
      if(existing.some(x=>x.kind===kind&&(kind==='friend'||x.sender===me)&&kind!=='room'))return fail('Already invited or connected.',409)
      if(db.exec<{n:number}>('SELECT COUNT(*) n FROM social_edges WHERE sender=? OR recipient=?',me,me).one().n>=200||
        db.exec<{n:number}>('SELECT COUNT(*) n FROM social_edges WHERE recipient=? AND accepted=0',other).one().n>=40)return fail('Invitation limit reached.',429)
      const room=kind==='room'?roomLink(db,b.code,now):null
      if(kind==='room'&&!room)return fail('Enter an active Duo or Arena code from a published release.')
      db.exec('INSERT OR REPLACE INTO social_edges VALUES(?,?,?,?,0,?,?)',crypto.randomUUID(),me,other,kind,room?.link??'',room?.expires??now+7*86400_000)
    }else{
      if(typeof b.id!=='string')return fail('Select an invitation.')
      const row=db.exec<Edge>('SELECT * FROM social_edges WHERE id=? AND (sender=? OR recipient=?)',b.id,me,me).toArray()[0]
      if(!row||row.kind==='block'&&row.sender!==me)return fail('Invitation unavailable.',404)
      const other=row.sender===me?row.recipient:row.sender
      if(action==='accept'&&row.recipient===me&&!row.accepted){
        if(row.kind==='room'&&!roomLink(db,row.link.slice(-12),now))return fail('Room no longer available.')
        db.exec("UPDATE social_edges SET accepted=1,expires=CASE WHEN kind='room' THEN expires ELSE 0 END WHERE id=?",row.id)
      }else if(action==='block'||action==='remove'&&row.kind==='friend'){
        db.exec("DELETE FROM social_edges WHERE kind!='block' AND "+pair,me,other,other,me)
        if(action==='block')db.exec("INSERT OR IGNORE INTO social_edges VALUES(?,?,?,'block',1,'',0)",crypto.randomUUID(),me,other)
      }else if(action==='remove')db.exec('DELETE FROM social_edges WHERE id=?',row.id)
      else return fail('This action is unavailable.',403)
    }
  }
  if(!enabled())return Response.json({enabled:false,items:[]})
  const items=db.exec(`SELECT e.id,e.kind,e.accepted,p.username,e.sender=? AS outgoing,
    CASE WHEN e.accepted=1 THEN e.link ELSE '' END AS link FROM social_edges e
    JOIN players p ON p.id=CASE WHEN e.sender=? THEN e.recipient ELSE e.sender END
    WHERE (e.sender=? OR e.recipient=?) AND (e.kind!='block' OR e.sender=?) ORDER BY e.accepted,p.username`,me,me,me,me,me).toArray()
  return Response.json({enabled:true,items})
}
