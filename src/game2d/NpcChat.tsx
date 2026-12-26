import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUp, CheckCircle2, Coins, LockKeyhole, MessageCircle, ScrollText, Sparkles, Star, Trash2 } from 'lucide-react'
import { GuidePortrait } from './GuidePortrait'
import type { StageSpec } from './stages'
import { questOptions, type Quest, type QuestGoal } from './quests'
import { QuestChain, questPath, sameGoals, type QuestPath } from './QuestChain'
import type { QuestState } from './QuestPanel'
import './npc-chat.css'

export type ChatTarget={projectId:string;version:number}|{slug:string;release:number}|'guest'|'preview'
type Turn={stage:number;prompt:string;reply:string;variant:number|null;chain?:unknown}
type Conversation={cursor:string;turns:Turn[];offer:number|null;chain?:unknown}
type Action='read'|'send'|'forget'
type Props={
  target:ChatTarget;stage:StageSpec;number:number;guide:Quest;state:QuestState
  panel:string;active:boolean;pending:boolean;accept:(choice:number|QuestGoal[])=>boolean;talk:()=>void
  path?:QuestPath;remember:(value?:QuestPath)=>void;recover:boolean
}

// Mounted for one saved version and stage. Changing dialogue tabs keeps a draft
// and an in-flight reply. A restored chain can also request its saved names.
export function NpcChat({target,stage,number,guide,state,panel,active,pending,accept,talk,path,remember,recover}:Props){
  const [conversation,setConversation]=useState<Conversation>()
  const [busy,setBusy]=useState<Action>()
  const [issue,setIssue]=useState<{message:string;blocked?:boolean}>()
  const [draft,setDraft]=useState('')
  const [confirm,setConfirm]=useState(false)
  const [forgot,setForgot]=useState(false)
  const request=useRef<AbortController|undefined>(undefined)
  const transcript=useRef<HTMLDivElement>(null)
  const input=useRef<HTMLTextAreaElement>(null)
  const disclosure=useId()
  const prompt=draft.trim()
  const turns=conversation?.turns??[]
  const locked=state.quest!==0
  const canOffer=!locked && !busy && !issue && !confirm
  const chain=canOffer && conversation?.chain!=null
    ? questPath(conversation.chain,stage,number,guide.coins>0):undefined
  const proposal=canOffer && conversation?.chain==null && conversation?.offer!=null
    ? questOptions(stage,number,guide.coins>0).find(option=>option.variant===conversation.offer)
    : undefined

  async function run(action:Action){
    if(request.current || typeof target==='string' || (action!=='read' && !conversation))return
    if(action==='send' && (!prompt || prompt.length>300 || pending))return
    const controller=new AbortController()
    request.current=controller
    const timer=window.setTimeout(()=>controller.abort(),45000)
    setBusy(action)
    setIssue(undefined)
    setConfirm(false)
    setForgot(false)
    try{
      const {quest,questVariant,questStep,questDone}=state
      const progress={quest,questVariant,questStep,questDone,...(path?{goals:path.goals,index:state.questIndex}:{})}
      const response=await fetch('/api/npc',{
        method:'POST',cache:'no-store',redirect:'error',signal:controller.signal,
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...target,stage:number,action,
          ...(action==='read'?{}:{cursor:conversation!.cursor}),
          ...(action==='send'?{id:crypto.randomUUID(),prompt,state:progress}:{}),
        }),
      })
      const data=await response.json().catch(()=>undefined)
      if(request.current!==controller)return
      if(!response.ok){
        const code=response.status
        const blocked=code===401 || code===403
        if(blocked || code===409)setConversation(undefined)
        if(blocked)remember()
        setIssue({blocked,message:code===401?'Choose Log in on the game page to use AI chat.':
          code===403?'AI chat requires private access. You can still use Talk.':
          code===409?'This chat or game has changed. Reload the conversation before continuing.':
          typeof data?.error==='string'?data.error:'Could not load the guide. Try again or use Talk.'})
        return
      }
      if(typeof data?.cursor!=='string' || !Array.isArray(data.turns))throw Error()
      setConversation(data)
      if(action==='forget')remember()
      else if(path){
        const {chain,turns}=data as Conversation
        const candidates=[chain,...turns.filter(turn=>turn.stage===number).reverse().map(turn=>turn.chain)]
        const saved=candidates.map(value=>questPath(value,stage,number,guide.coins>0))
          .find(candidate=>candidate && sameGoals(candidate.goals,path.goals))
        if(saved || action==='read')remember(saved)
      }
      if(action==='send')setDraft('')
      if(action==='forget')setForgot(true)
    }catch{
      if(request.current===controller)setIssue({message:'Connection lost. Reload chat to check for a reply before sending again.'})
    }finally{
      window.clearTimeout(timer)
      if(request.current===controller){request.current=undefined;setBusy(undefined)}
    }
  }
  useEffect(()=>()=>{
    request.current?.abort()
    request.current=undefined
  },[])
  useEffect(()=>{
    if((active || recover) && !conversation && !issue && !request.current)void run('read')
  },[active,recover,conversation,issue])
  useLayoutEffect(()=>{
    const box=transcript.current
    if(!active || !box)return
    const offer=box.querySelector('[data-testid=npc-proposal][data-chain]')
    const focus=offer??box.querySelector('[aria-current=step]')
    if(focus && !busy && !confirm){
      const margin=offer?Math.min(54,Math.max(6,box.clientHeight-offer.clientHeight-8)):54
      box.scrollTop+=focus.getBoundingClientRect().top-box.getBoundingClientRect().top-margin
    }else box.scrollTop=box.scrollHeight
  },[active,conversation,busy,issue,confirm,locked,state.questIndex])

  if(!active)return null
  return <div className="npc-chat" id={panel} role="tabpanel" aria-label="AI chat">
    <div className="npc-header">
      <div><GuidePortrait region={guide.guide}/></div>
      <h2>{guide.name}<small>{guide.role} · Stage {number}</small></h2>
      {!!turns.length && !confirm && <button type="button" data-testid="npc-forget"
        disabled={!!busy} onClick={()=>setConfirm(true)}><Trash2/>Forget</button>}
    </div>
    {typeof target==='string' || issue?.blocked ? <div className="npc-blocked">
      <LockKeyhole aria-hidden="true"/>
      <p>{issue?.message || (target==='guest'?'Choose Log in on the game page to chat with '+guide.name+'. AI chat requires private access.':
        'Apply changes and save the game to use AI chat in Studio.')}</p>
      <button type="button" onClick={talk}><MessageCircle/>Use built-in dialogue</button>
    </div> : <>
      <div className="npc-history" data-testid="npc-history" role="log" aria-label="Conversation" ref={transcript} tabIndex={0}>
        {turns.map((turn,index)=><div className="npc-exchange" key={index}>
          {(index>0 || turn.stage!==number) && turns[index-1]?.stage!==turn.stage && <small>Stage {turn.stage}</small>}
          <p className="npc-user"><b>You</b>{turn.prompt}</p>
          <p><b>{guide.name}</b>{turn.reply}</p>
        </div>)}
        {!turns.length && conversation && !busy && <div className="npc-empty">
          <p>{forgot?'Conversation cleared. ':''}Ask {guide.name} about this world{locked?' or how to finish the stage.':' or request a different quest.'}</p>
          {!locked && <button type="button" onClick={()=>{setDraft('Can you give me an easier quest?');input.current?.focus()}}>
            <Sparkles/>Ask for an easier quest
          </button>}
          {!locked && <button type="button" onClick={()=>{setDraft('Give me a story with three linked quests for this stage.');input.current?.focus()}}>
            <ScrollText/>Ask for a quest chain
          </button>}
        </div>}
        {busy==='send' && <p className="npc-user"><b>You</b>{prompt}</p>}
        {busy && <p role="status">{busy==='read'?'Loading conversation…':busy==='forget'?'Clearing conversation…':guide.name+' is thinking…'}</p>}
        {locked && <section className="npc-card" data-testid="npc-locked">
          <p><CheckCircle2/>{state.quest===2?'Quest claimed':'Quest accepted'} · {path?'Step '+(state.questIndex+1)+' of '+state.questCount:state.questStep+'/'+guide.goal}</p>
          {path?<QuestChain path={path} state={state}/>:<><h3>{guide.title}</h3><p>{guide.objective}</p></>}
        </section>}
        {chain && <section className="npc-card" data-testid="npc-proposal" data-chain={chain.steps.length}>
          <p><ScrollText/>{chain.steps.length===1?'Optional quest':chain.steps.length+' linked quests'}</p>
          <QuestChain path={chain}/>
          <button type="button" data-testid="npc-accept" disabled={pending}
            onClick={()=>{if(accept(chain.goals))remember(chain)}}>
            {chain.steps.length===1?'Accept quest':'Accept quest chain'}
          </button>
        </section>}
        {proposal && <section className="npc-card" data-testid="npc-proposal" data-variant={proposal.variant}>
          <p><ScrollText/>Optional quest</p>
          <h3>{proposal.title}</h3>
          <p>{proposal.objective}</p>
          <div className="npc-rewards"><b><Star fill="currentColor"/>+{proposal.points} points</b>
            {proposal.coins>0 && <b><Coins/>+{proposal.coins} coins</b>}
          </div>
          <button type="button" data-testid="npc-accept" disabled={pending} onClick={()=>accept(proposal.variant)}>Accept quest</button>
        </section>}
      </div>
      {issue && <div role="alert" className="npc-warning">{issue.message}
        <button type="button" disabled={!!busy} onClick={()=>void run('read')}>Reload chat</button>
      </div>}
      {confirm ? <div className="npc-confirm" role="group" aria-label="Clear conversation">
        <p>Forget your saved exchanges with {guide.name} across this game’s stages? Your quest progress stays.</p>
        <div>
          <button type="button" onClick={()=>setConfirm(false)}>Cancel</button>
          <button type="button" data-testid="npc-forget-confirm" onClick={()=>void run('forget')}>Forget conversation</button>
        </div>
      </div> : <form className="npc-compose" onSubmit={event=>{event.preventDefault();void run('send')}}>
        <div>
          <textarea ref={input} data-testid="npc-input" aria-label={'Message '+guide.name} aria-describedby={disclosure}
            maxLength={300} rows={2} placeholder={'Message '+guide.name+'…'} value={draft} readOnly={!!busy}
            onChange={event=>setDraft(event.target.value)} onKeyDown={event=>{
              event.stopPropagation()
              if(event.key==='Enter' && !event.shiftKey && !event.nativeEvent.isComposing){
                event.preventDefault()
                event.currentTarget.form?.requestSubmit()
              }
            }}/>
          <button type="submit" aria-label="Send message" data-testid="npc-send"
            disabled={!!busy || pending || !conversation || !prompt}><ArrowUp/></button>
        </div>
        <p id={disclosure}>Messages go to OpenAI. Jotcade keeps your last 10 exchanges with {guide.name} for this game on your account.</p>
      </form>}
    </>}
  </div>
}
