import {tr} from '../i18n/translate'
import {commerceOpen} from '../deploymentTarget'
import {useEffect,useMemo,useState} from 'react'
import {CircleAlert,Save,Send} from 'lucide-react'
import {kitIds,kitLimits,kits,starterSpec,cleanSpec,type KitId,type KitSpec} from '../kits'
import {KitOptions} from '../kits/KitOptions'
import {KitPreview} from '../kits/KitPreview'
import {cleanSettings,contestLimits,contestRisk,startingSettings,type Contest,type ContestGame,type ContestSettings,type ContestSource} from './spec'
import {datesLine,rulesTemplate,staleDates,withDates} from './rules'
import {act,type Usage} from './Organiser'
import '../kits/kits.css'

const local=(at:number)=>{const d=new Date(at);return new Date(at-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
export function DateField({label,value,min,change}:{label:string;value:number;min?:number;change:(at:number)=>void}){
  return <label className="field"><span className="form-label">{label}</span>
    <input type="datetime-local" required value={local(value)} min={min===undefined?undefined:local(min)}
      onChange={e=>{const at=new Date(e.target.value).getTime();if(Number.isFinite(at))change(at)}}/></label>
}
type Set=(part:Partial<ContestSettings>)=>void
/** Fields that can still change after publishing. */
export function OpenFields({settings:s,set}:{settings:ContestSettings;set:Set}){
  return <>
    <label className="field"><span className="form-label">Introduction</span>
      <textarea value={s.intro} maxLength={contestLimits.intro} onChange={e=>set({intro:e.target.value})}/><small>One or two sentences next to the game.</small></label>
    <div className="form-row">
      <label className="field"><span className="form-label">Contact for players</span>
        <input value={s.contact} maxLength={contestLimits.contact} placeholder="hello@example.com" onChange={e=>set({contact:e.target.value})}/><small>An email address or an https:// page. It is public.</small></label>
      <label className="field"><span className="form-label">Privacy policy (optional)</span>
        <input type="url" value={s.privacy} maxLength={contestLimits.url} placeholder="https://" onChange={e=>set({privacy:e.target.value})}/></label>
    </div>
    <div className="form-row">
      <label className="field"><span className="form-label">Button text (optional)</span>
        <input value={s.buttonLabel} maxLength={contestLimits.button} placeholder="Visit our shop" onChange={e=>set({buttonLabel:e.target.value})}/></label>
      <label className="field"><span className="form-label">Button link</span>
        <input type="url" value={s.buttonUrl} maxLength={contestLimits.url} placeholder="https://" onChange={e=>set({buttonUrl:e.target.value})}/></label>
    </div>
  </>
}
function firstKit():KitSpec{
  const wanted=new URLSearchParams(location.search).get('kit')??new URLSearchParams(location.search).get('format')
  const id=kitIds.find(k=>k===wanted)??'catch'
  try{
    // Options chosen on the format page.
    const kept=cleanSpec(JSON.parse(sessionStorage.getItem('jotcade.contest.kit')??''))
    if(new URLSearchParams(location.search).has('kit')&&kept.kit===id)return kept
  }catch{/* Start from the defaults. */}
  return starterSpec(id)
}
const sourceKey=(g:ContestGame|ContestSource)=>g.kind==='own'?'own:'+g.project:g.kind==='licence'?'licence:'+g.offer:'kit'

export function Editor({contest,usage,sources,update}:{contest?:Contest;usage:Usage;sources:ContestSource[];update:(c:Contest)=>void}){
  const [settings,setSettings]=useState(()=>contest?.settings??startingSettings(Date.now(),navigator.language.startsWith('ro')?'ro':'en'))
  const [game,setGame]=useState<ContestGame>(()=>{
    const offer=new URLSearchParams(location.search).get('licence')
    return contest?.game??(sources.some(x=>x.kind==='licence'&&x.offer===offer)?{kind:'licence',offer:offer!}:{kind:'kit',spec:firstKit()})
  })
  const [kit,setKit]=useState<KitSpec>(()=>game.kind==='kit'?game.spec:firstKit())
  // Questions and options of every format tried here, so looking at another one loses nothing.
  const [kept,remember]=useState<Partial<Record<KitId,KitSpec>>>({})
  const keepKit=(spec:KitSpec)=>{setKit(spec);remember(k=>({...k,[kit.kit]:kit,[spec.kit]:spec}))}
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  const [saved,setSaved]=useState(()=>contest?JSON.stringify([contest.settings,contest.game]):'')
  const set:Set=part=>{
    setSettings(s=>{
      const next={...s,...part}
      // An untouched template follows the dates, prize and contact. An edited one still follows the dates.
      if(part.rules===undefined&&s.rules)next.rules=s.rules===rulesTemplate(s)?rulesTemplate(next):s.rules.replace(datesLine(s),()=>datesLine(next))
      return next
    })
    // The game shows the organiser until a different name is typed there.
    if(part.organiser!==undefined&&(kit.brand===starterSpec(kit.kit).brand||kit.brand===settings.organiser.slice(0,kitLimits.brand))){
      const spec={...kit,brand:part.organiser.slice(0,kitLimits.brand)||starterSpec(kit.kit).brand}
      keepKit(spec)
      if(game.kind==='kit')setGame({kind:'kit',spec})
    }
  }
  const changeKit=(spec:KitSpec)=>{keepKit(spec);setGame({kind:'kit',spec})}
  const current=JSON.stringify([settings,game]),dirty=current!==saved
  // The same checks run again on the server.
  const [draftProblem,liveProblem]=useMemo(()=>{
    const check=(draft:boolean)=>{
      try{
        if(game.kind==='kit')cleanSpec(game.spec)
        return contestRisk(cleanSettings(settings,Date.now(),draft))??''
      }catch(e){return (e as Error).message}
    }
    return [check(true),check(false)]
  },[settings,game])
  useEffect(()=>{
    if(!dirty)return
    const warn=(e:BeforeUnloadEvent)=>e.preventDefault()
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[dirty])
  async function store(publish:boolean){
    if(busy)return
    setBusy(publish?'publish':'save');setError('')
    try{
      const body={settings,game,...(contest&&{id:contest.id,updated:contest.updated})}
      const next=dirty||!contest?(await act<{contest:Contest}>('save',body)).contest:contest
      setSaved(JSON.stringify([settings,game]))
      // The draft is safe even when publishing is refused.
      update(next)
      if(publish)update((await act<{contest:Contest}>('publish',{id:next.id,updated:next.updated}).catch((e:Error)=>{
        throw new Error(e.message+' Your draft is saved.')
      })).contest)
    }catch(e){setError((e as Error).message)}
    setBusy('')
  }
  const source=game.kind==='kit'?undefined:sources.find(x=>sourceKey(x)===sourceKey(game))
  const s=settings,full=usage.live>=usage.plan.live
  return <>
    <section className="site-hero contest-hero"><h1>{contest?s.name||'Untitled contest':'New contest'}</h1>
      <p>Save a draft whenever you want. Nobody can open the contest until you publish it.</p></section>
    <div className="kit-editor contest-editor">
      <form className="form" onSubmit={e=>{e.preventDefault();void store(false)}}>
        <section className="site-panel form"><h2>1. Game</h2>
          <label className="field"><span className="form-label">Game to play</span>
            <select value={game.kind==='kit'?'kit:'+game.spec.kit:sourceKey(game)} onChange={e=>{
              const [kind,id]=e.target.value.split(/:(.*)/)
              if(kind==='kit')changeKit(kit.kit===id?kit:{...(kept[id as KitId]??starterSpec(id as KitId)),look:kit.look,brand:kit.brand})
              else setGame(kind==='own'?{kind:'own',project:id}:{kind:'licence',offer:id})
            }}>
              <optgroup label="Formats">{kits.map(k=><option key={k.id} value={'kit:'+k.id}>{k.name}</option>)}</optgroup>
              {(['own','licence'] as const).map(kind=>sources.some(x=>x.kind===kind)&&<optgroup key={kind} label={kind==='own'?'My published games':'Licensed on the market'}>
                {sources.filter(x=>x.kind===kind).map(x=><option key={sourceKey(x)} value={sourceKey(x)}>{x.title}</option>)}</optgroup>)}
            </select></label>
          {commerceOpen&&!sources.some(x=>x.kind==='licence')&&<p className="site-note"><a href="/market?type=contest" target="_blank" rel="noopener">License a finished game on the market</a> to use it here.</p>}
          {game.kind==='kit'?<KitOptions spec={game.spec} change={changeKit} contest/>:
            <p className="site-note">The contest uses the published version of this game as it is when you publish the contest. The final score counts, whether the round ends in a win or a loss.</p>}
        </section>
        <section className="site-panel form"><h2>2. Contest</h2>
          <div className="form-row">
            <label className="field"><span className="form-label">Contest name</span><input value={s.name} maxLength={contestLimits.name} onChange={e=>set({name:e.target.value})}/></label>
            <label className="field"><span className="form-label">Organiser</span><input value={s.organiser} maxLength={contestLimits.organiser} placeholder="Your company or name" onChange={e=>set({organiser:e.target.value})}/></label>
          </div>
          <div className="form-row">
            <label className="field"><span className="form-label">Prize (optional)</span><input value={s.prize} maxLength={contestLimits.prize} onChange={e=>set({prize:e.target.value})}/></label>
            <label className="field"><span className="form-label">Number of winners</span><input type="number" min={1} max={contestLimits.winners} value={s.winners||''} onChange={e=>set({winners:Math.trunc(Number(e.target.value))})}/></label>
          </div>
          <div className="form-row">
            <DateField label="Opens" value={s.opens} change={opens=>set({opens})}/>
            <DateField label="Closes" value={s.closes} min={s.opens} change={closes=>set({closes})}/>
          </div>
          <div className="form-row">
            <fieldset><legend>Page language</legend><div className="segments">{([['en','English'],['ro','Română']] as const).map(([id,name])=>
              <label key={id}><input type="radio" name="language" checked={s.language===id} onChange={()=>set({language:id})}/>{name}</label>)}</div></fieldset>
            <label className="field"><span className="form-label">Page colour</span><input type="color" value={s.accent} onChange={e=>set({accent:e.target.value})}/></label>
          </div>
          <OpenFields settings={s} set={set}/>
        </section>
        <section className="site-panel form"><h2>3. Entries</h2>
          <fieldset><legend>Email address</legend><div className="segments">{([['required','Required'],['optional','Optional'],['none','Do not ask']] as const).map(([id,name])=>
            <label key={id}><input type="radio" name="email" checked={s.email===id} onChange={()=>set({email:id,...(id!=='none'&&s.age===0?{age:16}:{})})}/>{name}</label>)}</div>
            <small>{s.email==='none'?'You will only have names, so plan how winners claim the prize.':'Asked after the first round, together with the name for the leaderboard.'}</small></fieldset>
          {s.email!=='none'&&<label className="field"><span className="form-label">Extra choice for news (optional)</span>
            <input value={s.marketing} maxLength={contestLimits.marketing} placeholder="Send me offers by email" onChange={e=>set({marketing:e.target.value})}/>
            <small>Never ticked in advance and never needed to take part. Write only to people who agreed.</small></label>}
          <fieldset><legend>Age confirmation</legend><div className="segments">{([[0,'None'],[16,'16+'],[18,'18+']] as const).map(([id,name])=>
            <label key={id}><input type="radio" name="age" checked={s.age===id} disabled={id===0&&s.email!=='none'} onChange={()=>set({age:id})}/>{name}</label>)}</div>
            {s.email!=='none'&&<small>Players who give an email address confirm that they are at least 16.</small>}</fieldset>
          <label className="form-check"><input type="checkbox" checked={s.board} onChange={e=>set({board:e.target.checked})}/><span>Show the ten best scores on the contest page</span></label>
        </section>
        <section className="site-panel form"><h2>4. Rules</h2>
          <label className="field"><span className="form-label">Rules players must accept</span>
            <textarea className="contest-rules-text" value={s.rules} maxLength={contestLimits.rules} onChange={e=>set({rules:e.target.value})}/></label>
          {staleDates(s)&&<p className="contest-todo"><CircleAlert aria-hidden/><span>The dates in the rules differ from the dates above. <button type="button" className="outline" onClick={()=>set({rules:withDates(s).rules})}>Use the contest dates</button></span></p>}
          <div className="site-actions"><button type="button" className="outline" onClick={()=>{
            if(!s.rules.trim()||confirm(tr('Replace the current rules with the template?')))set({rules:rulesTemplate(s)})
          }}>Fill in a template</button></div>
          <small>The template uses the name, dates, prize and contact above. It is a starting point, not legal advice. Promotions have different rules in each country.</small>
        </section>
        <div className="site-panel contest-publish">
          {error&&<p className="site-error" role="alert">{error}</p>}
          {!error&&(draftProblem||liveProblem)&&<p className="contest-todo"><CircleAlert aria-hidden/>{draftProblem||'Before publishing: '+liveProblem}</p>}
          {full&&<p className="contest-todo"><CircleAlert aria-hidden/>Your {usage.plan.name} plan already has {usage.live} running. End one before you publish this.</p>}
          <div className="site-actions">
            <button className="outline" disabled={!!busy||!!draftProblem||!dirty&&!!contest}><Save aria-hidden/>{busy==='save'?'Saving…':!dirty&&contest?'Draft saved':'Save draft'}</button>
            <button type="button" className="primary" disabled={!!busy||!!liveProblem||full} onClick={()=>void store(true)}><Send aria-hidden/>{busy==='publish'?'Publishing…':'Publish contest'}</button>
            {contest&&<button type="button" className="outline" disabled={!!busy} onClick={()=>{
              if(confirm('Delete this draft?'))act('delete',{id:contest.id}).then(()=>{setSaved(current);setTimeout(()=>location.assign('/campaigns/mine'),0)}).catch((e:Error)=>setError(e.message))
            }}>Delete draft</button>}
          </div>
          <small>The game, dates, prize and entry form are fixed after publishing. You can still correct the introduction, contact and button, or extend the closing time.</small>
        </div>
      </form>
      <aside className="kit-stage">{game.kind==='kit'?<KitPreview spec={game.spec}/>:
        <div className="site-panel"><h3>{source?.title??'This game is not available any more'}</h3>
          <p className="site-note">{source?.kind==='own'?<a href={'/play/'+source.slug} target="_blank" rel="noopener">Play the published version</a>:source?'Included in your contest licence.':'Choose another game before you save or publish.'}</p></div>}
        <p className="site-note">Players see this game with your contest name, prize and leaderboard around it.</p></aside>
    </div>
  </>
}
