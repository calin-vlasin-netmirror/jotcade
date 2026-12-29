import {useEffect,useRef,useState} from 'react'
import {AudioLines,Headphones,RotateCcw,Square,Volume2,WandSparkles} from 'lucide-react'
import {Modal} from '../ui'
import {allowsEffects,allowsMusic,type CreativeProject} from './types'
import {stageMix,mixMap,scores,places,speakers,type Mix} from './audioProfile'
import {changeMix,hasDialogue,parseAudio,setMixes,withChannels} from './audioDesign'
import {checkProject} from './project'
import {creativeSound} from './sound'
import {scoreFor} from './score'
import {localVoice} from './stageAudio'
import {preference} from './free/rewards'
import './audioStudio.css'

type Props={project:CreativeProject;close:()=>void;preview:(next:CreativeProject)=>void;prompt?:string}
const title={
  script:'Follow game',off:'Off',calm:'Calm',drive:'Driving beat',battle:'Battle',adaptive:'Adaptive',
  none:'Off',rain:'Rain',forest:'Forest',waves:'Shoreline',wind:'Wind',machine:'Machinery',space:'Deep space',
  auto:'Player language',ro:'Romanian',en:'English',es:'Spanish',fr:'French',de:'German',
}
const voiceLine={ro:'Bun venit! Drumul e liber.',en:'Welcome! The path is clear.',fr:'Bienvenue ! La voie est libre.',es:'¡Bienvenido! El camino está libre.',de:'Willkommen! Der Weg ist frei.'}
const message=(error:unknown)=>error instanceof Error?error.message:'Check the mix before saving.'
export default function AudioStudio({project,close,preview,prompt=''}:Props){
  const [map,save]=useState(()=>mixMap(project))
  const [stage,select]=useState('0')
  const [brief,write]=useState(prompt.slice(0,300))
  const [music,setMusic]=useState(allowsMusic(project.audio))
  const [effects,setEffects]=useState(allowsEffects(project.audio))
  const [error,report]=useState('')
  const [notice,announce]=useState('')
  const [playing,listen]=useState(false)
  const cleanup=useRef<()=>void>(undefined)
  const chosen=Number(stage)
  const valid=stage!==''&&Number.isInteger(chosen)&&chosen>=0&&chosen<=256
  const mix=stageMix(map,chosen)
  const channelProject=withChannels(project,music,effects)
  const hasOverride=map.some(v=>v.stage===chosen)
  const voice=mix.voice==='auto'?preference():mix.voice
  function stop(){
    cleanup.current?.()
    cleanup.current=undefined
    listen(false)
  }
  useEffect(()=>{
    function hidden(){if(document.hidden)stop()}
    document.addEventListener('visibilitychange',hidden)
    return ()=>{cleanup.current?.();document.removeEventListener('visibilitychange',hidden)}
  },[])
  function revise(){stop();report('');announce('')}
  function sample(){
    revise()
    if(playing||!valid)return
    const stage=chosen||1
    const sound=creativeSound(channelProject.audio,[{stage,mix}],scoreFor(channelProject))
    sound.unlock()
    listen(true)
    if(effects&&voice!=='off'&&!localVoice(voice))announce('No local voice for this language. Dialogue will appear as text.')
    let tick=0
    const demo=()=>{
      if(tick>=240){stop();return}
      const cue=tick===36?'coin':tick===108?'alarm':tick===174?'hit':tick===216?'heal':''
      const spoken=voice!=='off'&&tick===54?voiceLine[voice]:undefined
      sound.frame({tick,status:'running',commands:[],score:0},
        {stage,cue,spoken,source:[tick<100?150:810,270]},preference())
      tick+=3
    }
    const timer=setInterval(demo,100)
    cleanup.current=()=>{clearInterval(timer);sound.close()}
  }
  function change(value:Partial<Mix>){
    revise()
    try{save(changeMix(map,chosen,value))}catch(e){report(message(e))}
  }
  function apply(){
    revise()
    try{
      const next=parseAudio(brief,map,chosen)
      if(next===map){report('Try “calm music and forest ambience” or choose a sound below.');return}
      const target=next[next.length-1].stage
      save(next)
      select(String(target))
      announce('Mix updated. Listen before you preview the game.')
    }catch(e){report(message(e))}
  }
  function use(){
    revise()
    try{
      const next=setMixes(channelProject,map)
      if(next.scripts===project.scripts&&next.audio===project.audio){report('Change a sound first.');return}
      const [issue]=checkProject(next)
      if(issue){report(issue);return}
      preview(next)
    }catch(e){report(message(e))}
  }
  function volume(key:'music'|'effects'|'air',name:string,enabled:boolean){
    return <label className="mix-volume"><span>{name} <output>{mix[key]}%</output></span>
      <input type="range" min="0" max="100" step="1" aria-label={name} value={mix[key]} disabled={!enabled}
        onChange={e=>change({[key]:e.target.valueAsNumber})}/>
    </label>
  }
  return <Modal title="Audio Studio" close={close}>
    <div className="audio-studio">
      <form onSubmit={e=>{e.preventDefault();apply()}}>
        <label>Describe your sound
          <input value={brief} maxLength={300} placeholder="Adaptive music and rain in world 2" onChange={e=>write(e.target.value)}/>
        </label>
        <button type="submit" className="outline" disabled={!brief.trim()||!valid}><WandSparkles/>Try mix</button>
      </form>
      <nav aria-label="Audio mix">
        <button aria-pressed={stage==='0'} onClick={()=>{revise();select('0')}}>Default</button>
        {map.filter(v=>v.stage>0).sort((a,b)=>a.stage-b.stage).map(v=>
          <button key={v.stage} aria-pressed={v.stage===chosen} onClick={()=>{revise();select(String(v.stage))}}>Stage {v.stage}</button>)}
        <label>Stage<input type="number" min="1" max="256" placeholder="1–256" value={stage==='0'?'':stage}
          onChange={e=>{revise();select(e.target.value||'0')}}/></label>
        {hasOverride&&<button onClick={()=>{revise();save(map.filter(m=>m.stage!==chosen))}}><RotateCcw/>Reset {chosen?'stage':'default'}</button>}
      </nav>
      <small>{!valid?'Enter a whole number from 1 to 256.':chosen?'Applies when the game reaches stage '+chosen+'. Reset this mix to follow the default.':'All stages use this mix unless you set a stage override.'}</small>
      {project.audio&&<div className="mix-permissions">
        <small>Some channels are disabled for this game. Enable them across all stages here.</small>
        <label><input type="checkbox" checked={music} onChange={e=>{revise();setMusic(e.target.checked)}}/>Music</label>
        <label><input type="checkbox" checked={effects} onChange={e=>{revise();setEffects(e.target.checked)}}/>Effects, ambience and dialogue</label>
      </div>}
      <fieldset disabled={!valid} aria-label="Sound layers">
        <label>Music<select aria-label="Music" value={mix.style} disabled={!music} onChange={e=>change({style:e.target.value as Mix['style']})}>
          {scores.map(s=><option value={s} key={s}>{title[s]}</option>)}
        </select></label>
        {volume('music','Music volume',music&&mix.style!=='off')}
        {mix.style==='adaptive'&&<small>Pickups speed up the score. Shots, hits and alarms bring in percussion. Quiet moments ease it back.</small>}
        {mix.style==='script'&&<small>Follow game plays only the music requested by your scripts.</small>}
        <label>Ambience<select aria-label="Ambience" value={mix.bed} disabled={!effects} onChange={e=>change({bed:e.target.value as Mix['bed']})}>
          {places.map(s=><option value={s} key={s}>{title[s]}</option>)}
        </select></label>
        {volume('air','Ambience volume',effects&&mix.bed!=='none')}
        <label className="mix-check"><input type="checkbox" checked={mix.spatial} disabled={!effects}
          onChange={e=>change({spatial:e.target.checked})}/>Spatial effects</label>
        {volume('effects','Effects and voice',effects)}
        <label>NPC voice<select aria-label="NPC voice" value={mix.voice} disabled={!effects} onChange={e=>change({voice:e.target.value as Mix['voice']})}>
          {speakers.map(s=><option value={s} key={s}>{title[s]}</option>)}
        </select></label>
        <small>Uses installed voices only. Captions stay visible when muted or when a voice is unavailable.</small>
        {mix.voice!=='off'&&!hasDialogue(project)&&<small>This game has no dialogue cues yet. Ask Studio to add spoken NPC dialogue to your game.</small>}
      </fieldset>
      <details><summary>How do I connect game events?</summary>
        <p>In the update script, call <code>stage(2)</code> on a world change. Position a cue with <code>sound('coin',x,y)</code> in 2D or <code>sound('coin',x,y,z)</code> in 3D.</p>
        <p>Use <code>emitEvent('npcVoice','Hello!')</code> once per line. Use up to 160 characters per line.</p>
      </details>
      {error&&<p role="alert">{error}</p>}
      {notice&&<p role="status">{notice}</p>}
      <footer>
        <button type="button" className="outline" onClick={sample} disabled={!valid||(!music&&!effects)}>{playing?<><Square/>Stop</>:<><Headphones/>Listen · 8s</>}</button>
        <button type="button" className="primary" onClick={use} disabled={!valid}><AudioLines/>Preview changes</button>
      </footer>
      <small><Volume2/>Sample effects move from left to right. No AI used.</small>
    </div>
  </Modal>
}
