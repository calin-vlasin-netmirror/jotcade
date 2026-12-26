import {useState} from 'react'
import {ThumbsUp} from 'lucide-react'
import type {Game} from './catalog'
import type {ReviewPage} from './reviewTypes'
import {api} from './projects'

type Thread={viewer:string|null;release:number;likes:number;liked:number;owner:string;
  list:{id:string;author:string;body:string;release:number;created:number}[]}
export function Discussion({game,page,signIn}:{game:Game;page:ReviewPage;signIn:()=>void}){
  const [thread,update]=useState<Thread>()
  const [text,edit]=useState(''),[busy,wait]=useState(false),[error,fail]=useState('')
  async function send(action='conversation',fields:object={}){
    if(busy)return
    wait(true);fail('')
    try{
      const data=await api<Thread>('/api/player/discover',{action,slug:game.slug,viewer:page.username,release:game.release?.number??thread?.release,...fields})
      if(data.viewer!==page.username||game.release&&data.release!==game.release.number)throw Error('Reload to see the current release and account.')
      update(data)
      if(action==='comment')edit('')
    }catch(e){fail((e as Error).message)}finally{wait(false)}
  }
  return <details className="community-thread" onToggle={e=>{if(e.currentTarget.open)void send()}}>
    <summary>Likes & comments</summary>
    {thread&&<>
      <div className="review-controls">
        <button disabled={busy||page.owner} aria-pressed={!!thread.liked} onClick={()=>page.username?send('like',{enabled:!thread.liked}):signIn()}>
          <ThumbsUp aria-hidden size={16}/>{thread.liked?'Liked':'Like'} · {thread.likes}</button>
        <button disabled={busy} onClick={()=>send()}>Refresh</button>
      </div>
      {!page.username?<button className="outline" onClick={signIn}>Log in to join</button>:page.owner||page.eligibleRelease?
        <form onSubmit={e=>{e.preventDefault();void send('comment',{text})}}>
          <label>Comment publicly as @{page.username}
            <input aria-label="Game comment" value={text} placeholder="No links or personal details" maxLength={320} onChange={e=>edit(e.target.value)} disabled={busy}/>
          </label><button className="primary" disabled={busy||!text.trim()}>Post comment</button>
        </form>:<p className="review-muted">Finish a round to post a comment.</p>}
      {thread.list.length===0&&<p className="review-muted">No comments yet.</p>}
      {thread.list.map(c=><article key={c.id}>
        <strong>@{c.author}{c.author===thread.owner?' · Creator':''}</strong> <small>v{c.release} · {new Date(c.created).toLocaleDateString()}</small>
        <p className="review-copy" dir="auto">{c.body}</p>
        {page.username&&<div className="review-controls">{page.username===c.author?
          <button disabled={busy} onClick={()=>send('removeComment',{id:c.id})}>Delete comment</button>:
          <button disabled={busy} onClick={()=>send('reportComment',{id:c.id})}>Report & hide</button>}</div>}
      </article>)}
    </>}
    {busy&&<small role="status">Updating…</small>}{error&&<p role="alert">{error}</p>}
  </details>
}
