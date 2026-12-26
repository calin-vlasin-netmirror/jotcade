import {useState} from 'react'
import {ChevronDown,RefreshCw,UserPlus,Users} from 'lucide-react'
import {api} from './projects'
import './social.css'

type Edge={id:string;kind:'friend'|'party'|'clan'|'block'|'room';accepted:number;username:string;outgoing:number;link:string}
type Mailbox={enabled:boolean;items:Edge[]}
export function SocialPanel({playerId}:{playerId:string}){
  const [box,update]=useState<Mailbox>()
  const [busy,wait]=useState(false),[error,alert]=useState('')
  const [username,edit]=useState(''),[friend,select]=useState(''),[code,room]=useState('')
  const [confirm,ask]=useState(false)
  const [notice,announce]=useState('')
  async function send(action:string,fields:object={}){
    if(busy)return
    wait(true);alert('');announce('')
    try{
      const result=await api<Mailbox>('/api/player/social',{action,playerId,...fields})
      update(result);ask(false)
      if(action==='invite'){edit('');room('');announce('Invitation sent. Check Sent for its status.')}
    }catch(e){alert((e as Error).message)}
    finally{wait(false)}
  }
  const all=box?.items??[]
  const friends=all.filter(x=>x.kind==='friend'&&x.accepted)
  const chosen=friends.find(x=>x.username===friend)?.username??friends[0]?.username
  const groups=[['Inbox',all.filter(x=>!x.outgoing&&!x.accepted)],['Sent',all.filter(x=>x.outgoing&&!x.accepted)],['Friends',friends],
    ['Party',all.filter(x=>x.kind==='party'&&x.accepted)],['Clans',all.filter(x=>x.kind==='clan'&&x.accepted)],
    ['Rooms',all.filter(x=>x.kind==='room'&&x.accepted)],['Blocked',all.filter(x=>x.kind==='block')]] as const
  return <details className="social-panel" onToggle={e=>{if(e.currentTarget.open)void send('list')}} data-testid="social-panel">
    <summary>
      <Users aria-hidden="true"/>
      <span>Friends &amp; invitations<small>Invite players and share a room</small></span>
      <ChevronDown aria-hidden="true"/>
    </summary>
    <p>You and your friends both need to enable invitations. Requests stay inside Jotcade and expire after seven days.</p>
    <fieldset disabled={busy} aria-busy={busy}>
      {!box?<button onClick={()=>void send('list')}>{busy?'Loading…':'Load invitations'}</button>:
        !box.enabled?<button className="primary" onClick={()=>void send('enable')}>Enable invitations</button>:<>
        <form onSubmit={e=>{e.preventDefault();void send('invite',{kind:'friend',username})}}>
          <label>Friend username<input required aria-label="Friend username" placeholder="@username" maxLength={40} value={username} onChange={e=>edit(e.target.value)}/></label>
          <button className="primary" disabled={!username.trim()}><UserPlus aria-hidden="true"/>Invite friend</button>
          <button type="button" onClick={()=>void send('list')}><RefreshCw aria-hidden="true"/>Refresh inbox</button>
        </form>
        {notice&&<p role="status">{notice}</p>}
        {chosen&&<div className="social-actions">
          <label>Select a friend<select aria-label="Select a friend" value={chosen} onChange={e=>select(e.target.value)}>
            {friends.map(f=><option key={f.id} value={f.username}>@{f.username}</option>)}
          </select></label>
          <button onClick={()=>void send('invite',{kind:'party',username:chosen})}>Invite to party</button>
          <button onClick={()=>void send('invite',{kind:'clan',username:chosen})}>Invite to clan</button>
          <label>Active room code<input aria-label="Active room code" maxLength={12} placeholder="Duo or Arena code" value={code} onChange={e=>room(e.target.value.trim().toUpperCase())}/></label>
          <button disabled={!/^[A-F0-9]{12}$/.test(code)} onClick={()=>void send('invite',{kind:'room',username:chosen,code})}>Share room</button>
          <p>To share a room, enter the 12-character code from a live Duo or Arena game. Room invitations expire when the room closes.</p>
        </div>}
        {!all.length&&<p>No invitations or connections yet. Enter a friend’s username to get started.</p>}
        {groups.map(([title,items])=>items.length>0&&<section key={title}>
          <h3>{title} <span>{items.length}</span></h3>
          {items.map(x=><div key={x.id} className="social-row">
            <span>@{x.username}{!x.accepted?' · '+x.kind:x.kind==='party'||x.kind==='clan'?x.outgoing?' · Member':' · Host':''}</span>
            {x.accepted===0&&!x.outgoing&&<button className="primary" onClick={()=>void send('accept',{id:x.id})}>Accept</button>}
            {x.link&&<a href={x.link}>Open room</a>}
            <button onClick={()=>void send('remove',{id:x.id})}>{x.kind==='block'?'Unblock':!x.accepted?x.outgoing?'Cancel':'Decline':'Remove'}</button>
            {x.kind!=='block'&&<button className="social-caution" onClick={()=>void send('block',{id:x.id})}>Block</button>}
          </div>)}
        </section>)}
        {confirm?<div className="social-actions"><p>This removes all connections and invitations. Blocks stay in place.</p>
          <button className="social-caution" onClick={()=>void send('disable')}>Remove connections & disable</button>
          <button onClick={()=>ask(false)}>Cancel</button>
        </div>:<button className="social-disable" onClick={()=>ask(true)}>Turn off invitations</button>}
      </>}
    </fieldset>
    {error&&<p role="alert">{error}</p>}
  </details>
}
