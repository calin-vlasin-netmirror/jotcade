import { priorVariant, questOptions } from './quests'
import type { StageSpec } from './stages'
import type { QuestState } from './QuestPanel'
import './story.css'

type History=Pick<QuestState,'questHistory'|'journal'|'chainJournal'>

// Everything is derived from replay-verified choices and payouts. A reload,
// checkpoint or cloud restore cannot change the branch or award trust twice.
export function storyProgress(state:History,count:number){
  let rescue=0,explore=0,allies=0
  for(let i=0;i<count;i++){
    const bit=1<<i
    if(!(state.journal&bit))continue
    const variant=priorVariant(state.questHistory,i+1)
    if(state.chainJournal&bit || !variant)allies++
    else if(variant===1||variant===5)rescue++
    else explore++
  }
  const trust=rescue+explore+allies
  const ending=trust===0?'solitary':allies>=rescue && allies>=explore?'allies':rescue>explore?'rescue':'explore'
  return {trust,ending,rescue,explore,allies} as const
}

const epilogues={
  solitary:['A quiet return','You carry the heart home alone. A single light shines at the far end of the valley.'],
  allies:['The lantern festival','Your guides join you at the gate. Together you raise the heart and light every lantern in the valley.'],
  rescue:['The last caravan','The villagers you helped arrive just before dawn. The heart shines brightest in their hands.'],
  explore:['Beyond the stars','Your signals reveal a path above the clouds. You carry the heart into an unexplored sky.'],
}
export function StoryEnding({state,count}:{state:History;count:number}){
  const {trust,ending}=storyProgress(state,count)
  const [title,body]=epilogues[ending]
  return <div className="story-ending" data-testid="story-ending" data-ending={ending}>
    <strong>{title}</strong> · Trust {trust}/{count}<p>{body}</p>
  </div>
}

export function StoryPaths({state,stage,number,pending,talk,choose}:{
  state:QuestState;stage:StageSpec;number:number;pending:boolean;talk:boolean;choose:(variant:number)=>void
}){
  const progress=storyProgress(state,number)
  const options=questOptions(stage,number)
  const find=(a:number,b:number)=>options.find(q=>q.variant===a)??options.find(q=>q.variant===b)
  const rescue=find(progress.trust>0?5:1,1)
  const explore=find(progress.trust>0?4:3,2)
  const path=progress.trust>0?epilogues[progress.ending][0]:'Your first alliance'
  return <details className="story-paths" data-testid="story-paths">
    <summary>Story paths · Trust {progress.trust}</summary>
    <p>{path} · {progress.rescue} rescues · {progress.explore} expeditions · {progress.allies} guide missions</p>
    <p>Complete a quest to gain trust. Your most frequent choice shapes the ending. Guide missions include AI quest chains.</p>
    {talk && !state.quest && <>
      {rescue && <button disabled={pending} onClick={()=>choose(rescue.variant)} type="button" data-testid="story-rescue">
        <strong>Help the villagers</strong>{rescue.objective}</button>}
      {explore && <button disabled={pending} onClick={()=>choose(explore.variant)} type="button" data-testid="story-explore">
        <strong>Scout a new route</strong>{explore.objective}</button>}
      <p>Choose one path now, or use Accept quest to help your guide.</p>
    </>}
  </details>
}
