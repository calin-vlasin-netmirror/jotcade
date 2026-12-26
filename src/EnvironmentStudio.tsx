import {useEffect,useRef,useState} from 'react'
import {Cable,CloudMoon,Flame,Leaf,MountainSnow,Orbit,RotateCcw,Sparkles,Trees,X} from 'lucide-react'
import type {StageSpec} from './game2d/stages'
import {environmentIdea,environmentPrefix,environmentScopes,environmentSummary,resetEnvironment,type EnvironmentOption} from './game3d/environmentUi'
import './environment-studio.css'

const examples=[
  {name:'Moonlit forest',icon:CloudMoon,theme:'forest',
    prompt:'An enchanted forest under moonlight. Add tall oaks, glowing mushrooms, fireflies and a waterfall. Bring in light rain and low mist.'},
  {name:'Snowy peaks',icon:MountainSnow,theme:'snow',
    prompt:'Snowy tundra at dawn, with pine trees, falling snow and blue crystals. Add stone arches and warm lanterns along the route.'},
  {name:'Lava ruins',icon:Flame,theme:'lava',
    prompt:'Volcanic ruins at sunset with black stone platforms. Add lava, drifting embers, broken arches and torches. No vegetation.'},
]

const interiorExamples=[
  {name:'Neon vault',icon:Cable,theme:'neon',
    prompt:'A neon bunker with dark metal walls, cyan light strips, wall panels and cables. Add purple accents and drifting sparks.'},
  {name:'Frozen lab',icon:MountainSnow,theme:'snow',
    prompt:'An abandoned ice lab with frost on the walls, blue crystals and old vents. Add low mist, falling snow and red emergency lights.'},
  {name:'Lost ruins',icon:Leaf,theme:'forest',
    prompt:'Overgrown stone ruins with hanging vines, luminous mushrooms, torches and fireflies under soft moonlight.'},
]
const worldExamples=[
  {name:'Orbital city',icon:Orbit,theme:'neon',
    prompt:'An orbital world with indigo skies, luminous grid surfaces, cyan panels and drifting sparks at night.'},
  {name:'Ice valley',icon:MountainSnow,theme:'snow',
    prompt:'A snowy ice valley with scattered pine trees, blue crystals and light snow under overcast skies.'},
  {name:'Lava fields',icon:Flame,theme:'lava',
    prompt:'A volcanic landscape at sunset. Add black rock, broken ruins, glowing lava and orange embers.'},
]

type Props={
  stages?:StageSpec[]
  spatial?:EnvironmentOption[]
  selected:number
  gameTitle:string
  prompt:string
  unavailable?:string
  onClose:()=>void
  generate:(prompt:string)=>void
}

export function EnvironmentStudio({stages,spatial,selected,gameTitle,prompt,unavailable,onClose,generate}:Props) {
  const dialog=useRef<HTMLDialogElement>(null)
  const field=useRef<HTMLTextAreaElement>(null)
  const scopes=spatial?.length ? spatial : environmentScopes(stages??[])
  const [idea]=useState(()=>environmentIdea(prompt,scopes,selected))
  const [scope,setScope]=useState(idea.scope)
  const [text,setText]=useState(idea.text)
  const target=scopes.find(t=>t.scope===scope)!
  const world=scope==='3D world'
  const sampleIdeas=world?worldExamples:spatial?.length?interiorExamples:examples
  const hint=world?'Sets the sky, lighting and surface treatment for this 3D world. Your scripts and models stay the same.':
    scope==='Maze'?'Replaces the wall texture and lighting until reset. The maze layout, enemies and keys stay the same.':
    spatial?.length?'Overrides shared textures on the selected maps until reset. Layouts, scripts and models stay the same.':
    'Replaces the background and platform surface on the selected stages until reset. Your models and gameplay stay the same.'
  const designs=new Set(target.stages.map(s=>environmentSummary(s.environment)))
  const custom=target.stages.filter(s=>s.environment).length
  const prefix=environmentPrefix(scope)
  const limit=500-prefix.length
  const valid=!unavailable && text.length<=limit && text.trim().length>0

  useEffect(()=>{
    const element=dialog.current!
    element.showModal()
    return ()=>element.close()
  },[])

  function useIdea(value:string){
    setText(value)
    field.current?.focus()
  }

  return <dialog ref={dialog} className="art-studio environment-studio" aria-labelledby="env-title" onCancel={onClose}>
    <header className="art-header">
      <Trees aria-hidden="true"/>
      <div><h2 id="env-title">AI Environment Generator</h2><p>{gameTitle}</p></div>
      <button className="icon" aria-label="Close environment generator" onClick={onClose}><X/></button>
    </header>
    <section className="art-body art-controls">
      <label>Apply to
        <select data-testid="environment-scope" value={scope} onChange={e=>setScope(e.target.value)}>
          {scopes.map(s=><option key={s.scope} value={s.scope}>{s.label}</option>)}
        </select>
      </label>
      <div className="environment-current">
        <p aria-live="polite">
          <b>{target.stages.length>1 ? target.stages.length+(spatial?.length?' maps':' stages') : 'Current look'}</b> · {designs.size===1
            ? environmentSummary(target.stages[0].environment) : custom+' with custom environments'}
        </p>
        {custom>0 && <button data-testid="environment-reset" onClick={()=>generate(prefix+resetEnvironment)}>
          <RotateCcw aria-hidden="true"/>Reset to default</button>}
      </div>
      <div className="environment-ideas" role="group" aria-label="Example prompts">
        {sampleIdeas.map(({name,icon:Icon,theme,prompt})=><button key={theme} data-scene={theme}
          onClick={()=>useIdea(prompt)}><Icon aria-hidden="true"/>{name}</button>)}
      </div>
      <label>
        <span>Describe the environment <small>{text.length}/{limit}</small></span>
        <textarea dir="auto" value={text} rows={4} data-testid="environment-prompt" ref={field}
          maxLength={limit} onChange={e=>setText(e.target.value)}
          placeholder="Describe the lighting, vegetation, scenery and weather, or try a prompt above."/>
      </label>
      {idea.text && text!==idea.text && <button className="art-copy" onClick={()=>useIdea(idea.text)}>Use message from chat</button>}
      {text.length>limit && <p role="alert">Shorten your description to {limit} characters.</p>}
      <p>{hint}</p>
    </section>
    <footer className="art-footer">
      <p>{unavailable || 'Generation uses one paid AI request.'} {custom>0?'Resetting is free. ':''}Preview before saving.</p>
      <button className="primary" data-testid="environment-generate" disabled={!valid} onClick={()=>generate(prefix+text.trim())}>
        <Sparkles aria-hidden="true"/>Generate environment
      </button>
    </footer>
  </dialog>
}
