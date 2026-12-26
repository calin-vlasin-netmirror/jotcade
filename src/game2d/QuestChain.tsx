import { Check, Coins, Gift, LockKeyhole, Star } from 'lucide-react'
import { questForGoal, questLimits, validChain, type Quest, type QuestGoal } from './quests'
import type { StageSpec } from './stages'
import type { QuestState } from './QuestPanel'
import './quest-chain.css'

type Step=Quest & {beat?:string}
export type QuestPath={goals:QuestGoal[];steps:Step[]}

export function sameGoals(a:QuestGoal[],b:QuestGoal[]){
  return a.length===b.length && a.every((g,i)=>g.kind===b[i].kind && g.goal===b[i].goal)
}

// Only these two fields enter the replay. All objectives and rewards come
// from the current stage. AI copy stays in the view and may be forgotten.
export function questPath(value:unknown,stage:StageSpec,number:number,shop:boolean):QuestPath|undefined{
  if(!Array.isArray(value) || value.length<1 || value.length>3)return
  const goals=value.map(item=>({kind:item?.kind,goal:item?.goal}))
  if(!validChain(goals,questLimits(stage)))return
  const seen=new Set<string>()
  const steps=goals.map((goal,i)=>{
    const step=questForGoal(stage,number,shop,goal)
    const title=caption(value[i]?.title,72)
    const key=title?.normalize('NFKC').toLowerCase()
    if(!title || !key || seen.has(key))return step
    seen.add(key)
    return {...step,title,beat:caption(value[i]?.story,120)}
  })
  return {goals,steps}
}

function caption(value:unknown,limit:number){
  if(typeof value!=='string')return
  const clean=value.trim().replace(/\s+/g,' ')
  if(!clean || [...clean].length>limit || /[\p{Cc}\p{Bidi_Control}]/u.test(clean))return
  return clean
}

export function QuestChain({path,state}:{path:QuestPath;state?:QuestState}){
  const index=state?.questIndex??0
  return <ol className="quest-chain" data-testid="quest-chain" aria-label="Quest steps">
    {path.steps.map((step,i)=>{
      const current=!!state && i===index
      const status=!state?'offered':state.quest===2 || i<index?'completed':i>index?'locked':state.questDone?'ready':'current'
      const complete=status==='completed'
      return <li key={i} data-testid="quest-step" data-index={i} data-state={status}
        aria-current={current && !complete?'step':undefined}>
        <span className="chain-marker" aria-hidden="true">{complete?<Check/>:status==='locked'?<LockKeyhole/>:status==='ready'?<Gift/>:i+1}</span>
        <div className="chain-copy">
          <div className="chain-heading">
            <h3 data-testid="quest-step-title">{step.title}</h3>
            {!!state && <small>{{completed:'Completed',locked:'Locked',ready:'Ready',current:'Current',offered:''}[status]}</small>}
          </div>
          {step.beat && (!state || current) && <p className="chain-beat" data-testid="quest-step-story">{step.beat}</p>}
          <p className="chain-goal">{step.objective}</p>
          {state && current && <div className="quest-progress">
            <progress aria-label="Quest progress" max={step.goal} value={state.questStep}/>
            <b data-testid="quest-progress">{state.questStep}/{step.goal}</b>
          </div>}
          <div className="chain-rewards">
            <b><Star fill="currentColor"/>+{step.points} points</b>
            {step.coins>0 && <b><Coins/>+{step.coins} coins</b>}
          </div>
        </div>
      </li>
    })}
  </ol>
}
