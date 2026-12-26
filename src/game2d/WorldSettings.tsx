import { useState } from 'react'
import { Bot, ChevronsRight, ChevronsUp, Crown, MoveHorizontal, Music, ScrollText, Sparkles, Store, Volume2 } from 'lucide-react'
import type { GameConfig } from '../catalog'
import { worldGame } from '../catalog'
import { WorldArt } from './WorldArt'
import { SceneSettings, sceneChanges } from '../game3d/SceneSettings'
import {environmentChanges,spatialChanges} from '../game3d/environmentUi'
import { changedFiles, projectSummary } from '../creative/ProjectPanel'
import { projectFormat } from '../creative/source'
import { MapEditor } from './MapEditor'
import { CoinEditor } from './CoinEditor'
import { styleLabel, withStyle } from './appearance'
import { audioLabel, withAudio } from './audioSettings'
import { powerups, weapons } from './ability-ui'
import { questFor } from './quests'
import { checkWorld, validateWorld, type WorldSpec } from './rules'
import { bossInfo, minStageSeconds, stageWorld, validStages, worldName, type StageSpec } from './stages'
import './editor.css'

const palettes = [
  ['space','#100D32'], ['garden','#12333E'], ['neon','#181333'], ['ocean','#052940'], ['dusk','#271837'],
] as const

function worldCount(stages?:StageSpec[]){
  return new Set(stages?.map(s=>s.world).filter(Boolean)).size
}

export function campaignSummary(stages:StageSpec[]){
  const worlds=worldCount(stages)
  return (worlds ? worlds+(worlds===1?' world · ':' worlds · ') : '')+stages.length+' stages'
}

function mapSize(stage:StageSpec){
  return stage.mapWidth ? stage.mapWidth+' × '+stage.mapHeight : ''
}

const encounters=[
  ['enemies','Patrolling enemies',Bot],
  ['moving','Moving platforms',MoveHorizontal],
  ['boss','World boss',Crown],
] as const
const abilities=[
  ['doubleJump','Double jump',ChevronsUp],
  ['dash','Dash',ChevronsRight],
] as const
const equipment=[
  ['weapon','Weapon',weapons],
  ['powerups','Power-ups',powerups],
] as const
const features=[...encounters,...abilities,...equipment]
type Feature=typeof features[number][0]
type Equipment=typeof equipment[number][0]

function equipmentName(stage:StageSpec,field:Feature){
  if(field==='weapon' && stage.weapon)return weapons[stage.weapon]
  if(field==='powerups' && stage.powerups)return powerups[stage.powerups]
}

// Collapse consecutive stages into ranges so an edit to all 15 fits in Chat.
function featureStages(stages:StageSpec[]|undefined,field:Feature) {
  if(!stages)return 'Off'
  const groups:string[]=[]
  for(let i=0;i<stages.length;i++){
    const level=stages[i]
    if(!level[field])continue
    if(field==='boss' && level.world){
      const {name,hp}=bossInfo(level.world)
      groups.push('Stage '+(i+1)+' · '+name+' ('+hp+' HP)')
      continue
    }
    const first=i
    while(stages[i+1]?.[field]===level[field])i++
    const name=equipmentName(level,field)
    const range=first===i ? 'Stage '+(i+1) : 'Stages '+(first+1)+'–'+(i+1)
    groups.push(name ? range+' · '+name : range)
  }
  return groups.join(', ') || 'Off'
}

export function EncounterSummary({stages}:{stages:StageSpec[]}){
  return features.map(([field,label])=>{
    const summary=featureStages(stages,field)
    return summary==='Off' ? null : <p key={field}><b>{label}</b> · {summary}</p>
  })
}

export function WorldSettings({spec,assets,edit}:{
  spec:WorldSpec;assets:boolean;edit:(config:WorldSpec)=>void
}) {
  const [source,setSource]=useState<string>()
  const [error,setError]=useState('')
  const [selected,select]=useState(0)
  if(spec.creative)return <section className="world-settings">
      <h2>Creative · {projectFormat(spec.creative)}</h2>
      <p>{projectSummary(spec.creative)}</p>
      <p>Use chat to change your game. Open Files to inspect and edit the source.</p>
    </section>
  const stages=spec.stages
  const index=stages ? Math.min(selected,stages.length-1) : 0
  const stage=stages?.[index]
  const boss=stage?.world && stages?.[index+1]?.world!==stage.world ? bossInfo(stage.world) : undefined
  const minSeconds=stage ? minStageSeconds(stage) : 15
  function updated(patch:Partial<StageSpec>):WorldSpec {
    return {...spec,stages:stages!.map((s,i)=>i===index ? {...s,...patch} : s)}
  }
  function saveStage(next:StageSpec){
    if(!stages)return
    next.seconds=Math.max(next.seconds,minStageSeconds(next))
    const levels=stages.map((s,i)=>i===index ? next : s)
    if(!validStages(levels)){
      setError('Encounters need a continuous route with enough space between platforms.')
      return
    }
    setError('')
    edit({...spec,stages:levels})
  }
  function toggle(field:Exclude<Feature,Equipment>){
    if(!stage)return
    const next={...stage}
    if(next[field])delete next[field]
    else next[field]=true
    saveStage(next)
  }
  function equip(field:Equipment,value:string){
    if(!stage)return
    const next={...stage}
    if(value)Object.assign(next,{[field]:value})
    else delete next[field]
    saveStage(next)
  }
  function choose(index:number){select(index);setError('')}
  const chooseStage=stages && stage && <>
    {stage.world && <label>World
      <select value={stage.world} onChange={e=>choose(stages.findIndex(s=>s.world===Number(e.target.value)))}>
        {stages.map(({world},i)=>world && world!==stages[i-1]?.world &&
          <option key={world} value={world}>{world} · {worldName(world)}</option>)}
      </select>
    </label>}
    <label>Stage
      <select value={index} onChange={e=>choose(Number(e.target.value))}>
        {stages.map((item,i)=>item.world===stage.world && <option key={i} value={i}>{i+1} · {item.name}</option>)}
      </select>
    </label>
  </>
  const sceneSettings=spec.scene3d && <SceneSettings spec={spec} scene={spec.scene3d} edit={edit} assets={assets}/>
  const coins=stage?.world && <CoinEditor spec={spec} edit={edit}/>
  if(assets && sceneSettings)return <div className="world-settings">
    {chooseStage}
    <div className="stage-editor-cover"><WorldArt spec={stage ? stageWorld(spec,index) : spec}/></div>
    {coins}
    {sceneSettings}
  </div>
  if(assets) return <div className="world-settings">
    {coins}
    <h2>Art style</h2>
    <div className="engine-picker" role="group" aria-label="Art style">
      {(['pixel','smooth'] as const).map(style=><button key={style}
        aria-pressed={(spec.style??'pixel')===style} onClick={()=>edit(withStyle(spec,style))}>
        {styleLabel(style)}
      </button>)}
    </div>
    <h2>{stage?'Stage theme':'World theme'}</h2>
    <p>Change the scenery without resetting players’ saves.</p>
    {chooseStage}
    <div className="world-themes">{palettes.map(([theme,background])=>{
      const next=stage ? updated({theme}) : {...spec,theme,background}
      return <button type="button" key={theme} aria-pressed={(stage?.theme??spec.theme)===theme} onClick={()=>edit(next)}>
        <span><WorldArt spec={stage ? stageWorld(next,index) : next}/></span>{theme[0].toUpperCase()+theme.slice(1)}
      </button>
    })}</div>
  </div>
  const music=spec.audio==='music'||spec.audio==='both'
  const effects=spec.audio==='effects'||spec.audio==='both'
  function setAudio(music:boolean,effects:boolean){
    edit(withAudio(spec,music ? effects ? 'both':'music' : effects ? 'effects':undefined))
  }
  function toggleCampaign(key:'shop'|'quests'|'npcChat'){
    const next={...spec}
    if(next[key])delete next[key]
    else next[key]=true
    if(next.npcChat && key==='npcChat')next.quests=true
    if(!next.quests)delete next.npcChat
    edit(next)
  }
  function apply(){
    if(source===undefined)return
    const next={...spec,rules:source.split('\n').map(s=>s.trim()).filter(Boolean)}
    const reason=validateWorld(next)
    if(reason){setError(reason);return}
    const result=checkWorld(next)
    if(!result.ok){setError(result.reason??'These rules failed the playtest.');return}
    edit(next)
    setError('')
    setSource(undefined)
  }
  return <div className="world-settings">
    <strong>How to play</strong>
    <p>{spec.instructions}</p>
    {sceneSettings}
    <strong>Audio</strong>
    <div className="world-audio" role="group" aria-label="Game audio">
      <button type="button" role="switch" aria-checked={music} onClick={()=>setAudio(!music,effects)}>
        <Music aria-hidden="true"/>Music<span aria-hidden="true">{music?'On':'Off'}</span>
      </button>
      <button type="button" role="switch" aria-checked={effects} onClick={()=>setAudio(music,!effects)}>
        <Volume2 aria-hidden="true"/>Sound effects<span aria-hidden="true">{effects?'On':'Off'}</span>
      </button>
    </div>
    {stage?.world && <>
      <strong>Campaign</strong>
      <div className="world-audio">
        <button type="button" role="switch" aria-checked={!!spec.shop} onClick={()=>toggleCampaign('shop')}>
          <Store aria-hidden="true"/>In-game shop<span aria-hidden="true">{spec.shop?'On':'Off'}</span>
        </button>
        <button type="button" role="switch" aria-checked={!!spec.quests} onClick={()=>toggleCampaign('quests')}>
          <ScrollText aria-hidden="true"/>Quests and dialogue<span aria-hidden="true">{spec.quests?'On':'Off'}</span>
        </button>
          <button type="button" role="switch" aria-checked={!!spec.npcChat} onClick={()=>toggleCampaign('npcChat')}>
            <Sparkles aria-hidden="true"/>AI guide chat<span aria-hidden="true">{spec.npcChat?'On':'Off'}</span>
          </button>
      </div>
      <p>The shop sells upgrades for collected coins. Each guide offers an optional quest per stage.
          Changing campaign settings starts a new run when you publish.</p>
        <p>AI chat enables quests. Signed-in players with private access can ask for a different objective.
          OpenAI processes messages. Guests can use the built-in dialogue.</p>
    </>}
    {stage ? <div className="stage-editor">
      {chooseStage}
      <div className="stage-editor-cover">
        <WorldArt spec={stageWorld(spec,index)}/>
        {stage.mapWidth && <span>{spec.scene3d?'3D route':'Scrolling map'} · {mapSize(stage)}</span>}
      </div>
      {stage.world && <MapEditor stage={stage} save={saveStage}/>}
      {stage.world && spec.quests && <StageQuest stage={stage} number={index+1} shop={spec.shop}/>}
      <div className="stage-editor-goals">
        <label>Coins needed
          <select value={stage.required} onChange={e=>edit(updated({required:Number(e.target.value)}))}>
            {Array.from({length:stage.platforms.length-2},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}
          </select>
        </label>
        <label>Time limit
          <select value={stage.seconds} onChange={e=>edit(updated({seconds:Number(e.target.value)}))}>
            {Array.from({length:(stage.mapWidth ? 90 : 45)-minSeconds+1},(_,i)=>
              <option key={i} value={i+minSeconds}>{i+minSeconds}s</option>)}
          </select>
        </label>
      </div>
      {stage.world && <>
        <strong>Stage encounters</strong>
        <div className="world-audio" role="group" aria-label="Stage encounters">
          {encounters.map(([field,label,Icon])=>(field!=='boss' || boss) &&
            <button key={field} type="button" role="switch" aria-checked={!!stage[field]} onClick={()=>toggle(field)}>
              <Icon aria-hidden="true"/>{label}<span aria-hidden="true">{stage[field]?'On':'Off'}</span>
            </button>)}
        </div>
        {boss && <p>{boss.name} · {boss.hp} HP. {stage.weapon ? 'Jump on its head or shoot to deal damage.' : 'Jump on its head '+boss.hp+' times to win the fight.'}
          {!stage.boss && stage.seconds<minStageSeconds({...stage,boss:true}) &&
            ' Turning this on raises the timer to '+minStageSeconds({...stage,boss:true})+'s.'}</p>}
        <strong>Player abilities · Stage {index+1}</strong>
        <div className="world-audio" role="group" aria-label="Player abilities">
          {abilities.map(([field,label,Icon])=>
            <button key={field} type="button" role="switch" aria-checked={!!stage[field]} onClick={()=>toggle(field)}>
              <Icon aria-hidden="true"/>{label}<span aria-hidden="true">{stage[field]?'On':'Off'}</span>
            </button>)}
        </div>
        <div className="stage-editor-equipment">
          {equipment.map(([field,label,options])=><label key={field}>{label}
            <select value={stage[field]??''} onChange={e=>equip(field,e.target.value)}>
              <option value="">None</option>
              {Object.entries(options).map(([key,name])=><option key={key} value={key}>{name}</option>)}
            </select>
          </label>)}
        </div>
        {stage.weapon && <p>Hold Fire to hit enemies and collect coins.{stage.weapon==='boomerang' && ' The boomerang returns to you.'}</p>}
        {stage.powerups && <p>{stage.powerups!=='magnet' && 'A shield blocks one hit. '}{stage.powerups!=='shield' && 'A magnet attracts nearby coins for 8 seconds.'}</p>}
        {error && <p role="alert">{error}</p>}
      </>}
      <p>Changing {stage.world?'abilities, equipment, encounters, goals or timers':'a goal or timer'} starts players on a new run when you publish.</p>
    </div> : !spec.scene3d?.maze && <details>
      <summary>Game rules · {spec.rules.length}</summary>
      <p>One rule per line. Check your changes before saving them to this draft.</p>
      <pre>{spec.objects.map(obj=>obj.id+' · '+obj.shape).join('\n')}{spec.variables.length?'\n'+spec.variables.join(', '):''}</pre>
      <textarea aria-label="2D game rules" rows={8} spellCheck={false} value={source??spec.rules.join('\n')}
        onChange={e=>{setSource(e.target.value);setError('')}} maxLength={16384}/>
      {error&&<p role="alert">{error}</p>}
      {source!==undefined&&<><button type="button" className="outline" onClick={apply}>Check and apply rules</button>
        <button type="button" className="text-action" onClick={()=>{setSource(undefined);setError('')}}>Discard rule edits</button></>}
    </details>}
  </div>
}

function StageQuest({stage,number,shop}:{stage:StageSpec;number:number;shop?:boolean}){
  const q=questFor(stage,number,shop)
  return <p><strong>{q.name} · {q.title}</strong><br/>{q.objective} Reward · {q.points} points{q.coins>0 && ' + '+q.coins+' coins'}</p>
}

export function gameChanges(before:GameConfig,after:GameConfig){
  const type=(game:GameConfig)=>worldGame(game)?game.creative?'Creative':game.scene3d?.maze?'Maze FPS':game.scene3d?'3D':'Custom 2D':'Runner'
  if(!worldGame(before)||!worldGame(after))return [['Game type',type(before),type(after)]]
  const scenery=spatialChanges(before,after).map(({label,from,to})=>[label,from,to])
  if(before.creative && after.creative)return [...scenery,...changedFiles(before.creative,after.creative)]
  if(before.creative || after.creative)return [
    ['Game type',type(before),type(after)],
    ['Project files',before.creative?projectSummary(before.creative):'—',after.creative?projectSummary(after.creative):'—'],
    ['Objective',before.creative?.objective??before.instructions,after.creative?.objective??after.instructions],
  ].filter(([,a,b])=>a!==b)
  const parts=[['Game type',type(before),type(after)],
    ...scenery,
    ...(before.scene3d || after.scene3d ? sceneChanges(before.scene3d,after.scene3d) :
      [['Art style',styleLabel(before.style),styleLabel(after.style)]]),
    ['Audio',audioLabel(before.audio),audioLabel(after.audio)],
    ['Collectible art',before.coinArt?'Custom':'Standard',after.coinArt?'Custom':'Standard'],
    ['Worlds',String(worldCount(before.stages)),String(worldCount(after.stages))],
    ['Stages',String(before.stages?.length??1),String(after.stages?.length??1)],
    ['In-game shop',before.shop?'On':'Off',after.shop?'On':'Off'],
    ['Quests and dialogue',before.quests?'On':'Off',after.quests?'On':'Off'],
    ['AI guide chat',before.npcChat?'On':'Off',after.npcChat?'On':'Off'],
    ...features.map(([field,label])=>[label,featureStages(before.stages,field),featureStages(after.stages,field)]),
    ['Title',before.title,after.title],['Description',before.description,after.description],
    ['Theme',before.theme,after.theme],['Background',before.background,after.background],
    ['Instructions',before.instructions,after.instructions]]
  if(before.coinArt && after.coinArt){
    if(before.coinArt.rows.join('')!==after.coinArt.rows.join(''))parts.push(['Collectible design','Custom','Redrawn'])
    parts.push(['Collectible palette',before.coinArt.palette.join(' · '),after.coinArt.palette.join(' · ')])
  }
  if(after.stages && after.scene3d) {
    for(const {label,from,to} of environmentChanges(before.stages??[],after.stages))parts.push([label,from,to])
  }
  if(before.stages && after.stages && before.stages.length===after.stages.length) {
    const show=(s:StageSpec)=>[s.world && worldName(s.world),s.name,s.theme,mapSize(s),
      s.required+(s.required===1?' coin':' coins'),s.seconds+'s',s.platforms.length+' platforms',s.width+'px wide',
      s.spikes.length+(s.spikes.length===1?' spike':' spikes')].filter(Boolean).join(' · ')
    for(const [i,a] of before.stages.entries()) {
      const b=after.stages[i]
      const label='Stage '+(i+1)
      if(show(a)!==show(b))parts.push([label,show(a),show(b)])
      else if(JSON.stringify([a.platforms,a.spikes])!==JSON.stringify([b.platforms,b.spikes]))
        parts.push([label+' layout',a.name,'Updated'])
    }
  }
  const groups=['objects','variables','rules'] as const
  for(const group of groups){
    const a=before[group],b=after[group]
    if(JSON.stringify(a)!==JSON.stringify(b))parts.push([group[0].toUpperCase()+group.slice(1),String(a.length),
      a.length===b.length?'Updated':String(b.length)])
  }
  return parts.filter(([,a,b])=>a!==b)
}

export function RuleChanges({before,after}:{before:GameConfig;after:GameConfig}){
  if(!worldGame(before)||!worldGame(after))return null
  if(before.creative||after.creative)return null
  if(after.stages && after.stages.length!==before.stages?.length)return <details className="world-diff">
    <summary>See stage goals</summary>
    <ol>{after.stages.map((s,i)=><li key={i}>
      {s.world && <b>{worldName(s.world)} · </b>}{s.name} · {s.required} {s.required===1?'coin':'coins'} · {s.seconds}s
      {s.mapWidth && ' · '+mapSize(s)}
      {features.map(([field,label])=>s[field] && ' · '+(equipmentName(s,field)??label))}
    </li>)}</ol>
  </details>
  const lines=(spec:WorldSpec)=>[...spec.objects.map(o=>JSON.stringify(o)),...spec.variables,...spec.rules]
  const a=lines(before),b=lines(after)
  const changes=Array.from({length:Math.max(a.length,b.length)},(_,i)=>
    a[i]===b[i]?'':[a[i]&&'- '+a[i],b[i]&&'+ '+b[i]].filter(Boolean).join('\n')).filter(Boolean)
  return changes.length?<details className="world-diff"><summary>See rule and object changes</summary>
    <pre>{changes.join('\n')}</pre></details>:null
}
