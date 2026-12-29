import {cancelInvite,createInvite,invites} from './invites'
import type { SqlStorage } from '@cloudflare/workers-types'
import {initSignals,serviceSignals} from './safety'
import {decideRequest,heldGame,reviewQueue} from './releases'
import {approveContent,releasePolicy,setApproval} from './moderation'
import {alertAddress,recentIncidents,setAlertAddress} from './alerts'
import {emailAddress} from './identity'
import type {Mail} from './email'
import {commentFlags,resolveComment} from './community'
import {contestFlags,resolveContest} from './campaigns'
import type { AdminData, AdminGame, Entry } from '../../src/admin-types'
import { policy, reconcile, setPolicy, summary, usedToday } from './usage'
import {finance} from './finance'
import { getAdminReviews, moderateReview } from './reviews'
import { actOnIssue, getIssues, resolveIssue } from './gameIssues'
import {activeHolds,resumeSales} from './gameTrade'

type Input = Record<string,unknown>
export function initAdmin(db:SqlStorage) {
  initSignals(db)
  db.exec(`CREATE TABLE IF NOT EXISTS user_limits (
    username TEXT PRIMARY KEY REFERENCES accounts(username) ON DELETE CASCADE,
    suspended INTEGER NOT NULL DEFAULT 0, allowance INTEGER)`)
  db.exec(`CREATE TABLE IF NOT EXISTS admin_audit (
    time INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL,
    reason TEXT NOT NULL, previous TEXT NOT NULL, current TEXT NOT NULL)`)
}

export function audit(db:SqlStorage,time:number,actor:string,action:string,target:string,reason:string,before:string,after:string) {
  db.exec('INSERT INTO admin_audit VALUES(?,?,?,?,?,?,?)',time,actor,action,target,reason,before,after)
}

export function userLimit(db:SqlStorage,username:string) {
  return db.exec<{suspended:number;allowance:number|null}>(
    'SELECT suspended,allowance FROM user_limits WHERE username=?',username,
  ).toArray()[0] ?? {suspended:0,allowance:null}
}

function overview(db:SqlStorage, username:string, now:number): Omit<AdminData,'provider'> {
  const people = db.exec<{username:string; suspended:number; allowance:number|null; games:number; creator:number}>(`
    SELECT a.username, COALESCE(l.suspended,0) suspended,l.allowance,COALESCE(pl.creator,1) creator,
      (SELECT count(*) FROM projects p WHERE p.owner=a.username) games
    FROM accounts a LEFT JOIN user_limits l ON l.username=a.username
    LEFT JOIN players pl ON pl.username=a.username ORDER BY a.username`).toArray()
  const published = db.exec<Omit<AdminGame,'blocked'> & {blocked:number}>(`
    SELECT p.id,coalesce(json_extract(r.contents,'$.title'),'Withdrawn game') title,
      p.owner creator, coalesce('/play/'||p.slug,'') path, COALESCE(p.visibility,b.visibility) visibility,
      (b.project IS NOT NULL) blocked,p.plays,COALESCE(p.live_version,b.version) version
    FROM projects p LEFT JOIN revisions r ON r.project=p.id AND r.version=p.live_version
    LEFT JOIN blocked_games b ON b.project=p.id
    WHERE p.live_version IS NOT NULL OR b.project IS NOT NULL ORDER BY p.published DESC`).toArray()
  return {
    username,updated:now,policy:policy(db),usage:summary(db,now),
    signals:serviceSignals(db,now),alerts:{email:alertAddress(db),incidents:recentIncidents(db,now)},
    commentFlags:commentFlags(db),
    contestFlags:contestFlags(db),invites:invites(db),releases:{...releasePolicy(db),waiting:reviewQueue(db)},
    users:people.map(u=>({...u,creator:!!u.creator,suspended:!!u.suspended,owner:u.username===username,used:u.creator?usedToday(db,u.username,now):0})),
    games:published.map(g=>({...g,blocked:!!g.blocked})),
    reviews:getAdminReviews(db),issues:getIssues(db),tradeHolds:activeHolds(db),
    audit:db.exec<Entry>('SELECT time,actor,action,target,reason,previous AS "before",current AS "after" FROM admin_audit ORDER BY rowid DESC LIMIT 100').toArray(),
  }
}

const int = (n:unknown,min:number,max:number): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n>=min && n<=max
const usd = (n:number) => '$'+ (n/1e6).toFixed(6).replace(/0+$/,'').replace(/\.$/,'')

export function dashboard(db:SqlStorage,username:string,now:number,changes?:Input,queue?:(mail:Mail)=>void) {
  if (!changes) return Response.json(overview(db,username,now))
  const {action,reason} = changes
  // Owner grant has already been verified. The on-demand report is read-only.
  if(action==='finance')return finance(db,now,changes.period)
  if(action==='heldGame'){
    const game=typeof changes.id==='string'?heldGame(db,changes.id):null
    return game?Response.json({game}):Response.json({error:'This version is no longer waiting for a review.'},{status:409})
  }
  const bad = (error='Invalid administrative action.',status=400) => Response.json({error},{status})
  if (typeof reason!=='string' || reason.trim().length<4 || reason.length>180 || /[\x00-\x1f<>]/.test(reason)) {
    return bad('Enter a short reason of 4–180 characters.')
  }
  function record(label:string,target:string,before:string,after:string) {
    audit(db,now,username,label,target,(reason as string).trim(),before,after)
  }
  const previous=policy(db)
  let inviteCode:string|undefined
  switch (action) {
    case 'commentDecision': {
      if(typeof changes.id!=='string'||typeof changes.hide!=='boolean')return bad()
      if(!resolveComment(db,changes.id,changes.hide))return bad('Comment already handled.',409)
      record('Comment moderation',changes.id,'Reported',changes.hide?'Hidden':'Dismissed')
      break
    }
    case 'invite': {
      const note=typeof changes.note==='string'?changes.note.trim():''
      if(note.length>60||/[\x00-\x1f<>]/.test(note))return bad('Use up to 60 characters for the name.')
      const code=createInvite(db,note,now)
      if(!code)return bad('Too many unused invitations. Cancel some first.',409)
      inviteCode=code
      record('Create invitation',note||'No name','','Valid for 60 days')
      break
    }
    case 'cancelInvite': {
      if(typeof changes.id!=='string'||!cancelInvite(db,changes.id))return bad('This invitation was already used or cancelled.',409)
      record('Cancel invitation',changes.id,'Unused','Cancelled')
      break
    }
    case 'alertAddress': {
      const email=changes.email===''?null:emailAddress(changes.email)
      if(changes.email!==''&&!email)return bad('Enter a valid email address.')
      const before=alertAddress(db)
      setAlertAddress(db,email)
      record('Change alert address','Alerts',before?'On':'Off',email?'On':'Off')
      if(email)queue?.({kind:'alert',to:email,lines:['This is a test. Alerts will come to this address.']})
      break
    }
    case 'approval': {
      const {approval}=changes
      if(approval!=='all'&&approval!=='flagged')return bad()
      const label={all:'Every new game',flagged:'Only games the check noticed'}
      const before=releasePolicy(db).approval
      setApproval(db,approval)
      record('Change release reviews','Explore',label[before],label[approval])
      break
    }
    case 'releaseDecision': {
      const {id,version,approve}=changes
      if(typeof id!=='string'||!int(version,1,Number.MAX_SAFE_INTEGER)||typeof approve!=='boolean')return bad()
      const decided=decideRequest(db,id,version,approve,reason.trim(),now)
      if(decided==='gone')return bad('The creator changed this game in the meantime. Refresh the list.',409)
      if(approve)approveContent(db,decided.hash)
      const to=db.exec<{email:string}>('SELECT email FROM identities WHERE username=?',decided.owner).toArray()[0]?.email
      if(to)queue?.(approve?{kind:'approved',to,title:decided.title,path:decided.path}:
        {kind:'declined',to,title:decided.title,project:id,version,reason:reason.trim(),listing:!decided.held})
      record(approve?'Approve release':'Decline release',decided.title+' v'+version+' by @'+decided.owner,'Waiting',
        approve?'Published':decided.held?'Not published':'Kept out of Explore')
      break
    }
    case 'contestDecision': {
      if(typeof changes.id!=='string'||typeof changes.hide!=='boolean')return bad()
      if(!resolveContest(db,changes.id,changes.hide,now))return bad('Contest report already handled.',409)
      record('Contest moderation',changes.id,'Reported',changes.hide?'Closed and hidden':'Dismissed')
      break
    }
    case 'pause': {
      if (typeof changes.paused!=='boolean') return bad()
      if (changes.paused!==previous.paused) {
        setPolicy(db,{...previous, paused:changes.paused})
        record(changes.paused?'Pause generation':'Resume generation','AI service',previous.paused?'Paused':'Active',changes.paused?'Paused':'Active')
      }
      break
    }
    case 'budget': {
      const {dailyMicros, monthlyMicros,defaultAllowance} = changes
      if (!int(dailyMicros,5000,100000000) || !int(monthlyMicros,dailyMicros,1000000000) || !int(defaultAllowance,0,20)) return bad('Check both budgets and the default allowance.')
      const next={...previous,dailyMicros,monthlyMicros,defaultAllowance}
      setPolicy(db,next)
      const label=(p:typeof previous)=>usd(p.dailyMicros)+'/day, '+usd(p.monthlyMicros)+'/month, '+p.defaultAllowance+' per creator'
      record('Change limits','AI service',label(previous),label(next))
      break
    }
    case 'suspend':
    case 'allowance': {
      const target=changes.username
      if(typeof target!=='string' || !db.exec('SELECT 1 FROM accounts WHERE username=?',target).toArray().length) return bad('Account not found.',404)
      const old=userLimit(db,target)
      if(action==='suspend') {
        if (target===username) return bad('The owner cannot be suspended.',403)
        if (typeof changes.suspended!=='boolean') return bad()
        db.exec('INSERT INTO user_limits(username,suspended) VALUES(?,?) ON CONFLICT(username) DO UPDATE SET suspended=excluded.suspended',target,Number(changes.suspended))
        if(changes.suspended) db.exec('DELETE FROM sessions WHERE username=?',target)
        record(changes.suspended?'Suspend user':'Reactivate user',target,old.suspended?'Suspended':'Active',changes.suspended?'Suspended':'Active')
      } else {
        const n=changes.allowance
        if(n!==null && !int(n,0,20)) return bad()
        db.exec('INSERT INTO user_limits(username,allowance) VALUES(?,?) ON CONFLICT(username) DO UPDATE SET allowance=excluded.allowance',target,n)
        record('Set allowance',target,String(old.allowance ?? 'Default'),String(n ?? 'Default'))
      }
      break
    }
    case 'block': {
      const {id,blocked}=changes
      if(typeof id!=='string'||typeof blocked!=='boolean')return bad()
      const game=db.exec<{title:string;blocked:number;version:number|null}>(`
        SELECT COALESCE(json_extract(r.contents,'$.title'),'Withdrawn game') title,
        (b.project IS NOT NULL) blocked,p.live_version version FROM projects p
        LEFT JOIN revisions r ON r.project=p.id AND r.version=p.live_version
        LEFT JOIN blocked_games b ON p.id=b.project WHERE p.id=?`,id).toArray()[0]
      if(!game || (!game.version && !game.blocked))return bad('Release not found.',404)
      if(!!game.blocked!==blocked){
        if(blocked) db.exec('INSERT INTO blocked_games SELECT id,visibility,live_version FROM projects WHERE id=?',id)
        else db.exec('DELETE FROM blocked_games WHERE project=?',id)
        record(blocked?'Block game':'Restore game',game.title+' ('+id.slice(0,8)+')',game.blocked?'Blocked':'Available',blocked?'Blocked':game.version?'Available':'Withdrawn')
      }
      break
    }
    case 'moderateReview': {
      const {id,revision,decision}=changes
      if(typeof id!=='string' || !int(revision,1,Number.MAX_SAFE_INTEGER) ||
        (decision!=='dismiss' && decision!=='hide' && decision!=='restore')) return bad()
      if(!moderateReview(db,id,revision,decision,now)) {
        return bad('This review changed or is no longer available. Refresh the dashboard and try again.',409)
      }
      // Keep player comments and private reports out of the audit trail.
      const target=id+' · revision '+revision
      if(decision==='dismiss') record('Dismiss review reports',target,'Reported','Reports closed')
      else if(decision==='hide') record('Hide review',target,'Included in ratings','Hidden')
      else record('Restore review',target,'Hidden','Included in ratings')
      break
    }
    case 'issueDecision': {
      const {id,decision}=changes
      if(typeof id!=='string'||(decision!=='block'&&decision!=='pauseSales'))return bad()
      const target=actOnIssue(db,id,decision,now)
      if(!target)return bad('The report, release or sales status changed. Refresh the dashboard.',409)
      if(decision==='block')record('Block reported game',target,'Public','Blocked')
      else record('Pause game sales',target,'Available','On hold')
      break
    }
    case 'resumeSales': {
      const {id}=changes
      if(typeof id!=='string')return bad()
      if(!resumeSales(db,id))return bad('This hold is no longer active. Refresh the dashboard.',409)
      record('Release sales hold',id,'On hold','Released')
      break
    }
    case 'resolveIssue': {
      const {id}=changes
      if(typeof id!=='string')return bad()
      if(!resolveIssue(db,id,now))return bad('This issue has already been resolved or removed. Refresh the dashboard.',409)
      record('Resolve game issue',id,'Open','Resolved')
      break
    }
    case 'reconcile': {
      const {id,actualMicros}=changes
      if(typeof id!=='string'||!int(actualMicros,0,1000000000))return bad()
      if(!reconcile(db,id,actualMicros))return bad('This request is not awaiting review.',409)
      record('Reconcile cost',id,'Held for review',usd(actualMicros))
      break
    }
    default:return bad()
  }
  return Response.json({...overview(db,username,now),...(inviteCode?{inviteCode}:{})})
}
