import { useEffect, useId, useState, type RefObject } from 'react'
import { BookOpen, Check, CirclePause, Coins, Gift, Lightbulb, MessageCircle, Play, Radio, ScrollText, Sparkles, Star, X } from 'lucide-react'
import { priorVariant, questFor, type Quest, type QuestGoal, type QuestAction as Action } from './quests'
import { QuestChain, sameGoals, type QuestPath } from './QuestChain'
import { GuidePortrait } from './GuidePortrait'
import { StoryPaths } from './story'
import { NpcChat, type ChatTarget } from './NpcChat'
import { useRunModal, useRunPanel } from './useRunPanel'
import type { StageSpec } from './stages'
import './quest-panel.css'

const keys={KeyE:'Talk',KeyQ:'Quest log'} as const
type Tab=typeof keys[keyof typeof keys] | 'AI chat'
type Choice=number|QuestGoal[]
type Session={pause:()=>void;resume:()=>void;quest:(action:Action,choice?:Choice)=>boolean}
export type QuestState={
  quest:number;questStep:number;questDone:number;journal:number;questVariant:number;questHistory:number
  questIndex:number;questCount:number;questChain:number;chainJournal:number
}
type Context={state:QuestState;quest:Quest;number:number;stages?:StageSpec[];stage:StageSpec;chat?:ChatTarget;path?:QuestPath;round?:string;npcChat?:boolean}
const advice={coins:'Where should I look?',flag:'How do I reach the flag?',patrol:'Any tips for the patrol?',boss:'How do I beat the boss?'}
const stories=['','Why so many lanterns?','What was your first boat?','Do you know every star?']

function status({quest,questDone}:QuestState){
  return quest===2?'Claimed':!quest?'Available':questDone?'Ready to claim':'In progress'
}

export function useQuestPanel(context:Context|undefined,paused:boolean,session:RefObject<Session|undefined>,
  scope:RefObject<HTMLElement|null>|undefined){
  const {view,open,close}=useRunPanel(keys,!!context,paused,session,scope)
  // Keep names only for this run, player context and stage. A restored run
  // can always render immediately from the deterministic goals on its tape.
  const [captions,setCaptions]=useState<{key:string;path?:QuestPath}>()
  if(!context)return {}
  const {state}=context
  const key=JSON.stringify([context.chat,context.round,context.number])
  const remembered=key===captions?.key?captions.path:undefined
  const path=context.path && remembered && sameGoals(context.path.goals,remembered.goals)?remembered:context.path
  const quest=path?.steps[state.questIndex]??context.quest
  const part=path?'Step '+(state.questIndex+1)+'/'+path.steps.length:''
  const paid=state.quest===2
  const ready=state.quest===1 && !!state.questDone
  return {
    launchers:<div className="quest-tools" data-guide={quest.guide}>
      <button type="button" data-testid="talk-guide" aria-label="Talk to guide" aria-haspopup="dialog"
        title={'Talk to '+quest.name+' (E)'} onClick={()=>open('Talk')}>
        <div><GuidePortrait region={quest.guide}/></div><b>Talk to {quest.name}</b>
      </button>
      <button type="button" data-testid="quest-log" aria-label="Open quest log" aria-haspopup="dialog"
        data-ready={ready} title={['Quest log (Q)',part,quest.title,status(state)].filter(Boolean).join(' · ')} onClick={()=>open('Quest log')}>
        {paid?<Check/>:ready?<Gift/>:<ScrollText/>}
        <b>{ready?'Claim':part || (state.quest===1?state.questStep+'/'+quest.goal:'Quest log')}</b>
        {path && <small data-testid="quest-hud-step">{state.questIndex+1}/{state.questCount}</small>}
        {!state.quest && <i aria-hidden="true">!</i>}
      </button>
    </div>,
    dialog:view && <QuestDialog {...context} quest={quest} path={path} initial={view.tab} resume={view.resume} close={close}
      remember={path=>setCaptions({key,path})} recover={!!path && captions?.key!==key}
      send={(action,variant)=>!!(action==='claim'?session.current?.quest('claim'):session.current?.quest('accept',variant))}/>,
  }
}

type Props=Context & {
  initial:Tab;resume:boolean;close:()=>void;send:(action:Action,choice?:Choice)=>boolean
  remember:(path?:QuestPath)=>void;recover:boolean
}
function QuestDialog({initial,resume,close,send,quest:q,state,number,stages,stage,chat,path,remember,recover,npcChat}:Props){
  const [branch,setBranch]=useState<'intro'|'hint'|'story'>('intro')
  const [pending,setPending]=useState<{action:Action;index:number}>()
  const [error,setError]=useState('')
  const {tab,dialog,dismiss,select}=useRunModal<Tab>(keys,initial,!!pending,close,()=>setBranch('intro'))
  const panel=useId()
  const talk=tab==='Talk'
  const chatting=tab==='AI chat'
  const tabs:Tab[]=chat?['Talk','AI chat','Quest log']:['Talk','Quest log']
  const paid=state.quest===2
  const ready=state.quest===1 && !!state.questDone
  const linked=!!path && state.questIndex+1<state.questCount
  const previous=stages?.slice(0,number-1)??[]
  const completed=previous.filter((_,i)=>state.journal&(1<<i)).length+Number(paid)
  const line=branch!=='intro'?q[branch]:paid?q.thanks:ready?
    ['','Hoo! That was quick. Your reward is ready.','Smooth sailing! Come collect your reward.','Objective complete. Reward ready for transfer.'][q.guide]
    :state.quest===1?
      ['','I’ll keep watch from the branches. Call me if you need a hint.','I’m on the radio. Give me a shout if the current gets rough.','Signal locked. Call me for guidance anywhere in this stage.'][q.guide]
      :q.intro

  // Wait for the acknowledged frame. A rejected request never changes the UI balance.
  useEffect(()=>{
    if(!pending)return
    if(pending.action==='accept'?state.quest===1:paid || state.questIndex>pending.index)setPending(undefined)
  },[pending,state.quest,state.questIndex,paid])
  useEffect(()=>{
    if(path && !chatting)dialog.current?.querySelector('[aria-current=step]')?.scrollIntoView({block:'nearest'})
  },[tab,path,state.questIndex,chatting,dialog])
  function action(id:Action,choice:Choice=0){
    if(pending)return false
    if(!send(id,choice)){setError('The stage is still updating. Try again.');return false}
    setPending({action:id,index:state.questIndex})
    setError('')
    setBranch('intro')
    return true
  }

  return <dialog ref={dialog} className="run-shop quest-dialog" data-guide={q.guide} data-testid="quest-dialog"
    data-chat={chatting} data-ai={!!chat}
    aria-label="Guide and quest log" onCancel={event=>{event.preventDefault();dismiss()}}>
    <div className="run-shop-top">
      <div role="tablist" aria-label="Guide and quest log" onKeyDown={event=>{
        if(event.key==='ArrowRight'||event.key==='ArrowLeft'){
          event.preventDefault()
          select(tabs[(tabs.indexOf(tab)+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length])
        }
      }}>
        {tabs.map(name=><button key={name} type="button" data-tab={name} data-testid={name==='AI chat'?'npc-chat-tab':undefined}
          role="tab" aria-controls={panel} aria-selected={tab===name} tabIndex={tab===name?0:-1} onClick={()=>select(name)}>
          {name==='Talk'?<MessageCircle/>:name==='AI chat'?<Sparkles/>:<ScrollText/>}{name}
        </button>)}
      </div>
      <button type="button" data-testid="quest-close" aria-label="Close dialogue" className="icon"
        onClick={dismiss} disabled={!!pending}><X/></button>
    </div>
    {chat && <NpcChat key={JSON.stringify([chat,number])} target={chat} stage={stage} number={number}
      panel={panel} active={chatting} guide={q} state={state} pending={!!pending}
      path={path} remember={remember} recover={recover}
      accept={choice=>action('accept',choice)} talk={()=>select('Talk')}/>}
    {!chatting && <div className="quest-body" id={panel} role="tabpanel" aria-label={tab} tabIndex={0} key={tab}
      data-chain={!!path}>
      {talk ? <div className="quest-speaker">
        <div className="quest-face"><GuidePortrait region={q.guide}/></div>
        <div>
          <h2><Radio aria-hidden="true"/>{q.name}<small>{q.role}</small></h2>
          <p aria-live="polite" data-testid="quest-line">{line}</p>
        </div>
      </div> : <div className="quest-summary" data-chain={!!state.chainJournal}>
        {state.chainJournal ? stages ? <>
          <h2>Stages with all quests complete</h2><b>{completed} / {stages.length}</b>
        </> : <>
          <h2>Steps completed</h2><b>{paid?state.questCount:state.questIndex} / {state.questCount}</b>
        </> : <><h2>Quests this run</h2><b>{completed}{stages && ' / '+stages.length} completed</b></>}
      </div>}
      <section className="quest-task" aria-label="Current quest" data-chain={!!path}>
        <div><span>Stage {number} · {path?<span data-testid="quest-step-number">Step {state.questIndex+1} of {state.questCount}</span>:q.name}</span>
          <b data-testid="quest-status" role="status">{status(state)}</b></div>
        {path?<QuestChain path={path} state={state}/>:<>
        <h3>{q.title}</h3>
        <p>{q.objective}</p>
        <div className="quest-progress">
          <progress aria-label="Quest progress" max={q.goal} value={state.questStep}/>
          <b data-testid="quest-progress">{state.questStep}/{q.goal}</b>
        </div>
        <div className="quest-loot">
          <span>{paid?'Received':'Reward'}</span>
          <b><Star fill="currentColor"/>+{q.points} points</b>
          {q.coins>0 && <b><Coins/>+{q.coins} coins</b>}
        </div>
        </>}
      </section>
      {!paid && <p className="quest-note">{!state.quest?'Optional · Your progress so far counts.':
        linked?'Claim each reward to unlock the next step. Earlier progress counts.':
        ready?'Collect your reward now or automatically at the exit.':'Finish before leaving this stage. Completed quests pay out at the exit.'}</p>}
      {npcChat && <StoryPaths state={state} number={number} stage={stage} pending={!!pending}
        talk={talk} choose={variant=>action('accept',variant)}/>}
      {talk ? <div className="quest-choices" role="group" aria-label="Dialogue choices">
        {branch!=='hint' && <button type="button" data-testid="quest-hint" onClick={()=>setBranch('hint')}>
          <Lightbulb/>{advice[q.kind]}
        </button>}
        {branch!=='story' && <button type="button" data-testid="quest-story" onClick={()=>setBranch('story')}>
          <BookOpen/>{stories[q.guide]}
        </button>}
        {branch!=='intro' && <button type="button" onClick={()=>setBranch('intro')}><MessageCircle/>Back to the quest</button>}
      </div> : previous.length>0 && <ol className="quest-history" aria-label="Earlier quests">
        {previous.map((stage,i)=><li key={i}>
          <span>Stage {i+1}</span> <strong>{state.chainJournal&(1<<i)?'Quest chain':questFor(stage,i+1,false,priorVariant(state.questHistory,i+1)).title}</strong>
          <b data-paid={!!(state.journal&(1<<i))}>{state.journal&(1<<i)?'Claimed':state.chainJournal&(1<<i)?'Unfinished':'Skipped'}</b>
        </li>)}
      </ol>}
    </div>}
    <div className="run-shop-bottom">
      {error?<p role="alert">{error}</p>:<p className="quest-paused"><CirclePause/>Game paused</p>}
      <button type="button" className="quest-leave" data-testid="quest-return" disabled={!!pending}
        data-primary={(chatting || !!state.quest) && !ready} onClick={dismiss}>
        {resume?<><Play fill="currentColor"/>{!state.quest && !chatting?'Maybe later':'Back to game'}</>:'Back to pause'}
      </button>
      {!state.quest && !chatting && <button type="button" data-testid="quest-accept" disabled={!!pending}
        onClick={()=>action('accept')}>Accept quest</button>}
      {ready && <button type="button" data-testid="quest-claim" disabled={!!pending}
        onClick={()=>action('claim')}><Gift/>Claim reward</button>}
    </div>
  </dialog>
}
