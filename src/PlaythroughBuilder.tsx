import {ArrowDown,ArrowLeft,ArrowRight,ArrowUp,Check,Plus,Trash2,X} from 'lucide-react'
import {checkCommands} from './creative/authorChecks'
import {editMove,freshStep,freshCheck,nextMove,type Example,type Outcome,type PlayPlan,type Step} from './playthroughBrief'
import './playthrough.css'

const keyNames:Record<string,string>={left:'Left',right:'Right',up:'Up',down:'Down',a:'Space',b:'E',c:'Q',wait:'Wait'}
const arrows:Record<string,typeof ArrowUp>={left:ArrowLeft,right:ArrowRight,up:ArrowUp,down:ArrowDown}
function describe(move:string){
  const {keys,duration}=editMove(move,0)
  return keys.map(k=>keyNames[k]).join(' + ')+(duration==='1'?'':' · '+duration+' ticks')
}

type Props={
  plan:PlayPlan
  change:(next:PlayPlan)=>void
  manual:boolean
  clearManual:()=>void
}
export default function PlaythroughBuilder({plan,change,manual,clearManual}:Props){
  const {examples,index,step,format}=plan
  const active=examples[index]
  const {moves,outcome,points}=active
  const count=examples.filter(c=>c.moves.length).length
  const total=checkCommands(moves.join(';'))?.ticks??0
  const pending=step.editing!==undefined||!!step.keys.length
  const next=nextMove(moves,step)
  const setStep=(patch:Partial<Step>)=>change({...plan,step:{...step,...patch}})
  function modify(patch:Partial<Example>,reset=false){
    change({...plan,examples:examples.map((v,i)=>i===index?{...v,...patch}:v),step:reset?freshStep():step})
  }
  function key(name:string){
    const keys=step.keys.filter(k=>k!=='wait')
    if(step.keys.includes(name))setStep({keys:keys.filter(k=>k!==name)})
    else setStep({keys:name==='wait'?['wait']:[...keys,name]})
  }
  function remove(){
    const remaining=examples.filter((_,i)=>i!==index)
    change({...plan,index:0,examples:remaining.length?remaining:[freshCheck()],step:freshStep()})
  }
  return <details className="play-through" onToggle={e=>{
    if(e.currentTarget.open){
      const details=e.currentTarget
      requestAnimationFrame(()=>details.scrollIntoView({block:'start'}))
    }
  }}>
    <summary>Test a playthrough <small>{count?count+' added':manual?'See above':'Optional'}</small></summary>
    <div>
      <p>Each check starts a new run. When you build, Studio tries your moves and checks the result.</p>
      {manual&&<div className="pt-manual">
        <p>Play checks are in the text above. You can keep them there or remove those lines and use the buttons here.</p>
        <button type="button" onClick={clearManual}>Remove typed checks</button>
      </div>}
      <div className="pt-format" role="group" aria-label="Playthrough format">
        <strong>Game</strong>
        {(['2d','3d'] as const).map(kind=><button type="button" key={kind} aria-pressed={kind===format}
          onClick={e=>{
            const panel=e.currentTarget.closest('details')
            change({...plan,format:kind})
            requestAnimationFrame(()=>panel?.scrollIntoView({block:'start'}))
          }}>{kind.toUpperCase()}</button>)}
      </div>
      {format&&<>
        <div className="pt-tabs" role="group" aria-label="Play checks">
          {examples.map((v,i)=><button type="button" key={i} disabled={pending&&index!==i}
            aria-pressed={index===i} onClick={()=>{if(i!==index)change({...plan,index:i,step:freshStep()})}}>Check {i+1}</button>)}
          {examples.length===1&&!!moves.length&&<button type="button" disabled={pending}
            onClick={()=>change({...plan,index:1,examples:[active,freshCheck()],step:freshStep()})}>
            <Plus aria-hidden="true"/>Check 2</button>}
          {(examples.length>1||!!moves.length)&&<button type="button" className="pt-remove" aria-label={'Remove check '+(index+1)}
            title="Remove check" onClick={remove}><Trash2 aria-hidden="true"/></button>}
        </div>
        {!!moves.length&&<div>
          <ol className="pt-route" aria-label={'Moves in check '+(index+1)}>
            {moves.map((move,i)=><li key={i}><button type="button" aria-label={'Edit move '+(i+1)+', '+describe(move)}
              aria-pressed={step.editing===i} disabled={pending&&step.editing!==i}
              onClick={()=>change({...plan,step:step.editing===i?freshStep():editMove(move,i)})}>
              <span>{i+1}.</span>{describe(move)}</button></li>)}
          </ol>
          <p className="pt-hint" role="status">{moves.length}/16 moves · {total}/600 ticks · {(total/30).toFixed(2)} s</p>
        </div>}
        <div className="pt-controls">
          <strong>{step.editing===undefined?'Choose keys for one move':'Edit move '+(step.editing+1)}</strong>
          <p className="pt-hint">Select multiple keys to hold them together.</p>
          <div role="group" aria-label="Keys for this move" className="pt-keys">
            {Object.entries(keyNames).map(([code,label])=>{
              const Icon=arrows[code]
              return <button type="button" key={code} aria-label={label} title={label}
                aria-pressed={step.keys.includes(code)} onClick={()=>key(code)}>
                {Icon?<Icon aria-hidden="true"/>:label}
              </button>
            })}
          </div>
          <div className="pt-time">
            <input type="text" aria-label="Move duration" maxLength={8} inputMode={step.unit==='ticks'?'numeric':'decimal'}
              value={step.duration} onChange={e=>setStep({duration:e.target.value})}/>
            <select aria-label="Duration unit" value={step.unit} onChange={e=>setStep({unit:e.target.value as Step['unit']})}>
              <option value="ticks">Ticks</option><option value="seconds">Seconds</option>
            </select>
            <button type="button" className="pt-confirm" disabled={!next.moves} onClick={()=>next.moves&&modify({moves:next.moves},true)}>
              {step.editing===undefined?<><Plus aria-hidden="true"/>Add move</>:<><Check aria-hidden="true"/>Save move</>}
            </button>
          </div>
          {next.error?<p className="pt-error" role="alert">{next.error}</p>:
            <p className="pt-hint">1 tick is a tap. Hold for 30 ticks to play 1 second.</p>}
          {pending&&<div className="pt-actions">
            <button type="button" onClick={()=>change({...plan,step:freshStep()})}><X aria-hidden="true"/>Cancel move</button>
            {step.editing!==undefined&&<button type="button" onClick={()=>modify({moves:moves.filter((_,i)=>i!==step.editing)},true)}>
              Remove move</button>}
          </div>}
        </div>
        <div className="pt-outcome">
          <label>Expected result
            <select aria-label="Expected result" value={outcome} onChange={e=>modify({outcome:e.target.value as Outcome})}>
              <option value="win">Win</option><option value="lose">Lose</option>
              <option value="running">Still playing</option><option value="points">Exact score</option>
            </select>
          </label>
          {outcome==='points'&&<label>Points
            <input type="text" inputMode="numeric" maxLength={10} value={points} onChange={e=>modify({points:e.target.value})}/>
          </label>}
        </div>
      </>}
    </div>
  </details>
}
