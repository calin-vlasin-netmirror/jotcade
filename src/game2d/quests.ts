import type { World, WorldSpec } from './rules'
import { stageLayout, type StageSpec } from './stages'

export type QuestAction='accept'|'claim'
export const ACCEPT=68,CLAIM=69
export const CHAIN=75
export type QuestGoal={kind:'coins'|'flag'|'patrol'|'boss';goal:number}
type Limits=Record<QuestGoal['kind'],number>
const maximum:Limits={coins:23,flag:2,patrol:4,boss:1}

export function questLimits(stage:StageSpec):Limits{
  const {ledges,checkpoints}=stageLayout(stage)
  return {coins:ledges.length-2,flag:checkpoints.length,patrol:ledges.filter(p=>p.foe).length,boss:stage.boss?1:0}
}

export function validChain(goals:unknown,limits:Limits):goals is QuestGoal[]{
  if(!Array.isArray(goals) || goals.length<1 || goals.length>3 || Object.keys(goals).length!==goals.length)return false
  const seen:Limits={coins:0,flag:0,patrol:0,boss:0}
  for(const step of goals){
    if(!step || typeof step!=='object' || Array.isArray(step) || Object.keys(step).length!==2 ||
      !Object.hasOwn(step,'kind') || !Object.hasOwn(step,'goal') || seen.boss)return false
    const {kind,goal}=step as QuestGoal
    if(typeof kind!=='string' || !Object.hasOwn(maximum,kind) || !Number.isInteger(goal) ||
      goal<=seen[kind] || goal>maximum[kind] || !(goal<=limits[kind]))return false
    seen[kind]=goal
  }
  return true
}

// Each objective is a nonzero five-bit digit, in order. No gaps, display
// text or model-provided rewards can enter the recorded decision.
const offset:Limits={coins:0,flag:23,patrol:25,boss:29}
export function encodeChain(goals:QuestGoal[]){
  if(!validChain(goals,maximum))return 0
  return goals.reduce((n,{kind,goal})=>n*32+offset[kind]+goal,0)
}

export function decodeChain(code:number):QuestGoal[]{
  if(!Number.isInteger(code) || code<1 || code>=32768)return []
  const goals:QuestGoal[]=[]
  while(code){
    const digit=code&31
    const kind=digit<=23?'coins':digit<=25?'flag':digit<=29?'patrol':'boss'
    goals.unshift({kind,goal:digit-offset[kind]})
    code>>=5
  }
  return validChain(goals,maximum)?goals:[]
}

// Variant IDs are part of the save format. Zero retains the original accept
// command. A single symbol selects and accepts one alternative atomically.
const variants=6
type Guide=1|2|3
type Plan=QuestGoal & {guide:Guide;points:number;coins:number}
export type Quest=Plan & {
  variant:number
  name:string;role:string;title:string;objective:string
  intro:string;hint:string;story:string;thanks:string
}

const guides=[
  {name:'Pip',role:'Woodland scout',
    story:'I used to count fireflies to find my way home. They kept moving. So I put a lantern on every trail instead.',
    thanks:'Look up! The lanterns are blinking in your honor.'},
  {name:'Nori',role:'Tide keeper',
    story:'My first boat was a walnut shell. I still keep it on the chart table. It points to sea when the tide turns.',
    thanks:'Aye, that did it! There’s a safe channel through the reef now.'},
  {name:'Lux',role:'Star navigator',
    story:'My builders taught me every constellation except one. I found it in the lights of the valley, looking down.',
    thanks:'Signal received. I marked a new star on the chart for you.'},
]
const jobs=[
  ['Light the lanterns','My lanterns went out in the mist. Will you gather a little gold to light them again?'],
  ['The missing scout','A scout went looking for the trail. Send a signal from the first flag so she can find us.'],
  ['A quiet crossing','My hatchlings need a clear path through the grove. Can you help them cross?'],
  ['The bell maker','The bell maker needs gold for a tiny chime. It has to ring loud enough to wake the whole valley.'],
  ['The last watch','The valley is almost safe. Help me finish the last watch before we hand the trail over to Nori.'],
  ['A toll for the ferry','The ferry is one trip away from retirement. Can you cover the fare for its last few passengers?'],
  ['Sound the buoy','Fog on the water! Signal from the first flag and I’ll steer the skiffs toward you.'],
  ['Clear the deck','The reef crew is ready to cast off. Give them a safe passage past the rocks.'],
  ['A golden compass','A little gold and a steady hand will fix my compass. I have the steady hand. How about you?'],
  ['Safe harbor','One more stretch of open sea. Clear the way and I’ll get the whole fleet home.'],
  ['Solar reserve','My navigation lights are fading. Can you bring me a few bright coins to recharge them?'],
  ['First contact','I hear a tiny signal in the static. Tune in at the first flag so I can locate it.'],
  ['Orbital sweep','Something is interfering with the rescue beacon. I need a pilot to clear the route.'],
  ['Repair the relay','The last relay needs gold contacts. Collect enough and I can send a message all the way home.'],
  ['The heart signal','The signal has a heartbeat. Help me clear the last crossing so we can bring it home.'],
]

// Derive objectives from the route actually being played. Removing a patrol
// or boss in Studio always leaves a reachable alternative.
function plan(number:number,available:number,patrol:boolean,boss:boolean,shop:boolean):Plan{
  const guide=(1+Math.floor((number-1)/5)) as Guide
  const slot=(number-1)%5
  const reward={guide,points:25*(guide+1),coins:shop?guide+2:0}
  if(boss)return {...reward,kind:'boss',goal:1}
  if(slot===1 || slot===4)return {...reward,kind:'flag',goal:slot===1?1:2}
  if(slot===2 && patrol)return {...reward,kind:'patrol',goal:1}
  return {...reward,kind:'coins',goal:Math.min(available,3+slot*2+(guide-1)*2)}
}

// One base-six digit per stage fits in a safe integer even after 15 stages.
// A journal bit records payout separately from the accepted objective.
export function priorVariant(history=0,number:number){
  return Math.floor(history/variants**(number-1))%variants
}
export function validQuestHistory(value:unknown,stages:number){
  return typeof value==='number' && Number.isSafeInteger(value) && value>=0 && value<variants**stages
}

function alternative(base:Plan,variant:number,coins:number,patrol:boolean,flags:number){
  let kind:Plan['kind'],goal:number
  switch(variant){
    case 1:kind='coins';goal=1;break
    case 2:kind='coins';goal=coins;break
    case 3:case 4:kind='flag';goal=variant-2;break
    case 5:kind='patrol';goal=1;break
    default:return
  }
  if((kind===base.kind && goal===base.goal) || (kind==='coins' && (!coins || (variant===2 && coins===1))) ||
    (kind==='flag' && goal>flags) || (kind==='patrol' && !patrol))return
  return {...base,kind,goal}
}

const sideJobs=[
  ['A little light','One coin is enough to send a signal. Can you find one for me?'],
  ['Treasure sweep','Ready for a challenge? Gather every coin on this route.'],
  ['First signal','I need a signal from the first flag. Land on its ledge for me.'],
  ['Far signal','I need a signal from farther along the trail. Reach the second flag.'],
  ['Clear the path','A patrol is blocking the route. Can you take down one guard?'],
]

function describe(task:Plan,variant:number,stage:StageSpec,number:number):Quest{
  const [title,intro]=variant?sideJobs[variant-1]:jobs[number-1]
  const {kind,guide,goal}=task
  const objective=kind==='coins'?'Collect '+goal+(goal===1?' coin':' coins')+' in this stage.':
    kind==='flag'?'Reach the '+(goal===1?'first':'second')+' checkpoint flag.':
    kind==='patrol'?(goal===1?'Defeat one patrolling enemy.':'Defeat '+goal+' patrolling enemies.'):
      'Defeat '+['Mossback','Tideclaw','Nova Warden'][guide-1]+'.'
  const hint=kind==='coins'?'Coins float above the ledges. Coins you already picked up here count, even if you spend them.':
    kind==='flag'?'Land on the platform with the flag. It turns green when you activate the checkpoint.':
    kind==='patrol'?'Land on a patrolling enemy from above.'+(stage.weapon?' Your weapon works too.':' Avoid its sides.'):
    'Jump over each wave. Land on the guardian’s crown'+(stage.weapon?' or fire from a distance.':'.')
  return {...task,variant,...guides[guide-1],title,intro,objective,hint}
}

export function questFor(stage:StageSpec,number:number,shop=false,variant=0):Quest{
  const coins=stage.platforms.length-2
  const base=plan(number,coins,!!stage.enemies,!!stage.boss,shop)
  const next=stage.world && variant?alternative(base,variant,coins,!!stage.enemies,2):undefined
  return describe(next??base,next?variant:0,stage,number)
}

export function questForGoal(stage:StageSpec,number:number,shop:boolean|undefined,{kind,goal}:QuestGoal):Quest{
  const base=plan(number,stage.platforms.length-2,!!stage.enemies,!!stage.boss,!!shop)
  const q=describe({...base,kind,goal},0,stage,number)
  const title=kind==='coins'?'Gather '+goal+(goal===1?' coin':' coins'):
    kind==='flag'?(goal===1?'First signal':'Second signal'):
    kind==='patrol'?'Stop '+goal+(goal===1?' patrol':' patrols'):q.objective.slice(0,-1)
  return {...q,title,intro:q.objective}
}

export function questOptions(stage:StageSpec,number:number,shop=false):Quest[]{
  const choices=[questFor(stage,number,shop)]
  if(stage.world)for(let i=1;i<variants;i++){
    const q=questFor(stage,number,shop,i)
    if(q.variant===i)choices.push(q)
  }
  return choices
}

// Derive choices from the original actor templates, including coins or
// patrols already collected or defeated before speaking to a guide.
function mapLimits(ids:string[]):Limits{
  const coins=ids.filter(id=>/^prize\d+$/.test(id)).length
  const patrol=ids.filter(id=>/^foe\d+$/.test(id)).length
  const flags=ids.includes('flag1')?(ids.includes('flag2')?2:1):0
  return {coins,flag:flags,patrol,boss:Number(ids.includes('boss'))}
}

function fromMap(number:number,ids:string[],shop:boolean,variant:number){
  const {coins,flag,patrol,boss}=mapLimits(ids)
  const base=plan(number,coins,!!patrol,!!boss,shop)
  return variant===0?base:alternative(base,variant,coins,!!patrol,flag)
}

export function acceptCommand(scene:WorldSpec,number:number,variant:number|QuestGoal[]){
  if(!scene.quests)return
  if(variant===0)return ACCEPT
  if(!scene.npcChat)return
  const ids=scene.objects.map(o=>o.id)
  if(Array.isArray(variant))return validChain(variant,mapLimits(ids))?CHAIN+encodeChain(variant):undefined
  if(!fromMap(number,ids,!!scene.shop,variant))return
  return CLAIM+variant
}

export function startQuest(w:World){
  const v=w.variables,ids=[...w.groups.keys()]
  w.mission=fromMap(v.mission,ids,!!w.shop,0)
  Object.assign(v,{quest:0,questStep:0,questDone:0,journal:0,patrols:0,questVariant:0,questHistory:0})
  Object.assign(v,{questChain:0,questCount:0,questIndex:0,chainJournal:0})
}

export function available(action:QuestAction,v:Record<string,number>){
  return action==='accept'?v.quest===0:v.quest===1 && v.questDone===1
}

// Only the simulation changes the journal and pays out. Speaking, asking for
// directions and opening the log never change a save or trigger an API call.
export function questDecision(w:World,command:number){
  const v=w.variables,task=w.mission
  if(!task)return false
  const bit=1<<(v.mission-1)
  if((command===ACCEPT || command>CLAIM) && available('accept',v)){
    if(command>=CHAIN){
      if(!w.npcChat)return false
      const code=command-CHAIN,goals=decodeChain(code)
      if(!validChain(goals,mapLimits([...w.groups.keys()])))return false
      v.questChain=code
      v.questCount=goals.length
      v.chainJournal|=bit
      w.mission={...task,...goals[0]}
    }else if(command>CLAIM){
      const variant=command-CLAIM
      const choice=w.npcChat && fromMap(v.mission,[...w.groups.keys()],!!w.shop,variant)
      if(!choice)return false
      w.mission=choice
      v.questVariant=variant
      v.questHistory+=variant*variants**(v.mission-1)
    }
    v.quest=1
    // An earlier offer may already have been complete. Re-evaluate using
    // the counters for the whole stage, even when accepting near the exit.
    if(command!==ACCEPT)refreshProgress(w)
    return true
  }
  if(command!==CLAIM || !available('claim',v) || (v.journal&bit))return false
  w.score+=task.points
  if(w.stage)w.stageScore!+=task.points
  if(w.shop)v.wallet+=task.coins
  if(v.questIndex+1<v.questCount){
    v.questIndex++
    w.mission={...task,...decodeChain(v.questChain)[v.questIndex]}
    refreshProgress(w)
  }else{
    v.journal|=bit
    v.quest=2
  }
  return true
}

function refreshProgress(w:World){
  const v=w.variables,task=w.mission!
  const progress=task.kind==='coins'?v.collected:task.kind==='flag'?v.checkpoint:
    task.kind==='patrol'?v.patrols:Number(v.bossHp===0)
  v.questStep=Math.min(task.goal,progress)
  v.questDone=Number(v.questStep===task.goal)
}

export function updateQuest(w:World){
  const v=w.variables
  if(!v.questDone)refreshProgress(w)
  // Settle only the completed prefix. The last boss and the heart may
  // resolve in the same frame, without an opportunity to reopen the log.
  if(w.status==='won')for(let i=0;i<3 && available('claim',v);i++){
    if(!questDecision(w,CLAIM))break
  }
}
