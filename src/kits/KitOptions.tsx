import {useEffect,useRef} from 'react'
import {Plus,Trash2} from 'lucide-react'
import {spriteStamps,sprite} from '../creative/free/sprites'
import {kitLimits,kitOf,levelNames,levels,lookList,suggestedGoal,type KitSpec,type Role} from './index'
import {hexColor,tint} from './looks'

function Picture({kind,color}:{kind:string;color:string}){
  const canvas=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const ctx=canvas.current?.getContext('2d')
    if(!ctx)return
    ctx.clearRect(0,0,96,96)
    sprite(ctx,kind,48,50,72,color,0,undefined,0,spriteStamps(ctx,1))
  },[kind,color])
  return <canvas ref={canvas} width="96" height="96" aria-hidden="true"/>
}
const roles:Role[]=['hero','good','bad']
const lengths=[30,45,60,75,90,120,180]

/** Every choice of one format. `compact` leaves out what a contest sets elsewhere. */
export function KitOptions({spec,change,contest=false}:{spec:KitSpec;change:(next:KitSpec)=>void;contest?:boolean}){
  const kit=kitOf(spec.kit)
  const set=(part:Partial<KitSpec>)=>change({...spec,...part})
  const goal=suggestedGoal(spec)
  return <div className="form">
    <div className="form-row">
      <label className="field"><span className="form-label">Game title</span>
        <input value={spec.title} maxLength={kitLimits.title} onChange={e=>set({title:e.target.value})}/></label>
      <label className="field"><span className="form-label">Name in the game</span>
        <input value={spec.brand} maxLength={kitLimits.brand} onChange={e=>set({brand:e.target.value})}/></label>
    </div>
    <fieldset><legend>Look</legend>
      <div className="kit-looks">{lookList.map(([id,look])=>{
        const gradient=typeof look.scene!=='string'
        return <label key={id} title={look.name}>
          <input type="radio" name={'look-'+spec.kit} checked={spec.look===id} onChange={()=>set({look:id})}/>
          <span aria-hidden="true" style={{background:gradient?`linear-gradient(${look.scene[0]},${look.scene[1]})`:look.tile}}>
            {look.mix.slice(0,3).map(c=><i key={c} style={{background:c}}/>)}</span>{look.name}</label>
      })}</div>
    </fieldset>
    <fieldset><legend>Brand colour</legend>
      <div className="kit-accent">
        <label className="form-check"><input type="checkbox" checked={!!spec.accent}
          onChange={e=>set({accent:e.target.checked?lookList.find(l=>l[0]===spec.look)![1].accent:''})}/><span>Use my own colour</span></label>
        {spec.accent&&<><input type="color" aria-label="Pick a colour" value={spec.accent.toLowerCase()} onChange={e=>set({accent:e.target.value})}/>
          <input aria-label="Hex colour" defaultValue={spec.accent} key={spec.accent} maxLength={7} spellCheck={false}
            onChange={e=>{if(hexColor(e.target.value)&&e.target.value.toLowerCase()!==spec.accent.toLowerCase())set({accent:e.target.value})}}/></>}
      </div>
    </fieldset>
    {roles.map(role=>{
      const field=kit.roles[role]
      return field&&<fieldset key={role}><legend>{field.label}</legend>
        <div className="kit-pictures">{field.choices.map(kind=><label key={kind} title={kind}>
          <input type="radio" name={role+'-'+spec.kit} aria-label={kind} checked={spec[role]===kind} onChange={()=>set({[role]:kind})}/>
          <Picture kind={kind} color={role==='good'?tint(kind):role==='bad'?'#ff6b6b':'#7df0ff'}/></label>)}</div>
      </fieldset>
    })}
    <fieldset><legend>Difficulty</legend>
      <div className="segments">{levels.map(level=><label key={level}>
        <input type="radio" name={'level-'+spec.kit} checked={spec.level===level} onChange={()=>set({level})}/>{levelNames[level]}</label>)}</div>
    </fieldset>
    <div className="form-row">
      <label className="field"><span className="form-label">Round length</span>
        <select value={spec.seconds} onChange={e=>set({seconds:Number(e.target.value)})}>
          {[...new Set([...lengths,spec.seconds])].sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n} seconds</option>)}</select></label>
      {!contest&&<label className="field"><span className="form-label">Points to win</span>
        <input type="number" min={0} max={100000} step={10} value={spec.goal||''} placeholder={'Automatic: '+goal}
          onChange={e=>set({goal:Math.max(0,Math.min(100000,Math.round(Number(e.target.value)||0)))})}/></label>}
    </div>
    {!contest&&<label className="form-check"><input type="checkbox" checked={spec.same} onChange={e=>set({same:e.target.checked})}/>
      <span>Deal the same round to everyone<br/><small>Good for comparing scores. Off means every round is different.</small></span></label>}
    {spec.kit==='quiz'&&<Questions spec={spec} set={set}/>}
  </div>
}

function Questions({spec,set}:{spec:KitSpec;set:(part:Partial<KitSpec>)=>void}){
  const list=spec.questions
  const edit=(n:number,next:Partial<KitSpec['questions'][number]>)=>
    set({questions:list.map((q,k)=>k===n?{...q,...next}:q)})
  return <fieldset className="kit-questions"><legend>Questions</legend>
    <small>Answers are shuffled for every player. The correct answers travel with the game, so do not use them as secrets.</small>
    {list.map((q,n)=><div key={n} role="group" aria-label={'Question '+(n+1)}>
      <label className="field"><span className="form-label">Question {n+1}</span>
        <textarea rows={2} value={q.q} maxLength={kitLimits.question} onChange={e=>edit(n,{q:e.target.value.replace(/\s*\n\s*/g,' ')})}/></label>
      {q.a.map((a,k)=><div className="kit-answer" key={k}>
        <input type="radio" name={'right-'+n} aria-label={'Answer '+(k+1)+' is correct'} title="Correct answer" checked={q.right===k} onChange={()=>edit(n,{right:k})}/>
        <input aria-label={'Question '+(n+1)+', answer '+(k+1)} value={a} maxLength={kitLimits.answer}
          onChange={e=>edit(n,{a:q.a.map((v,i)=>i===k?e.target.value:v)})}/>
        {q.a.length>2&&<button type="button" className="icon" aria-label={'Remove answer '+(k+1)}
          onClick={()=>edit(n,{a:q.a.filter((_,i)=>i!==k),right:q.right===k?0:q.right>k?q.right-1:q.right})}><Trash2/></button>}
      </div>)}
      <div className="site-actions">
        {q.a.length<4&&<button type="button" className="outline" onClick={()=>edit(n,{a:[...q.a,'']})}><Plus/>Add answer</button>}
        {list.length>kitLimits.minQuestions&&<button type="button" className="outline" onClick={()=>set({questions:list.filter((_,k)=>k!==n)})}><Trash2/>Remove question</button>}
      </div>
    </div>)}
    {list.length<kitLimits.maxQuestions&&<button type="button" className="outline"
      onClick={()=>set({questions:[...list,{q:'',a:['',''],right:0}]})}><Plus/>Add a question</button>}
  </fieldset>
}
