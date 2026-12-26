import {useState} from 'react'
import {ChevronDown,Copy,Eye,EyeOff,Trash2} from 'lucide-react'
import {poseKeys,bodies,constraints,descendants,motions,textures,type SceneNode,type StudioScene,type Property} from './scene'

type Props={scene:StudioScene,node?:SceneNode,change:(patch:Partial<SceneNode>)=>void,
  update:(patch:Partial<StudioScene>)=>void,remove:()=>void,duplicate:()=>void}
const axes=[['x','y','z'],['rx','ry','rz'],['w','h','d']] as const
const label:Partial<Record<Property,string>>={rx:'Rotate X',ry:'Rotate Y',rz:'Rotate Z',w:'Width',h:'Height',d:'Depth',metal:'Metallic',rough:'Roughness',bounce:'Bounce'}
function Numeric({node,property,change}:{node:SceneNode,property:Property,change:Props['change']}){
  const [min,max]=constraints[property],v=node[property]
  const angle=property.startsWith('r')&&property.length===2
  const name=label[property]??property[0].toUpperCase()+property.slice(1)
  return <input key={node.id+property+v} type="number" min={min} max={max} step={angle?1:.05}
    aria-label={name} defaultValue={v} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}
    onBlur={e=>{
      const value=e.currentTarget.valueAsNumber
      if(!Number.isFinite(value)||value<min||value>max){e.currentTarget.value=String(v);return}
      if(value!==v)change({[property]:Math.round(value*1000)/1000})
    }}/>
}
function Section({name,children,open=false}:{name:string,children:React.ReactNode,open?:boolean}){
  const [expanded,set]=useState(open)
  return <section className="j3-section">
    <button type="button" aria-expanded={expanded} className="j3-section-title" onClick={()=>set(!expanded)}>
      {name}<ChevronDown size={15}/>
    </button>
    {expanded&&<div className="j3-fields">{children}</div>}
  </section>
}
export default function Inspector({scene,node:n,change,update,remove,duplicate}:Props){
  const children=n&&descendants(scene.nodes,n.id)
  const numbers=(props:Property[])=>n&&props.map(property=>
    <label key={property}>{label[property]??property}<Numeric property={property} change={change} node={n}/></label>)
  return <>
    {n?<div key={n.id}>
      <div className="j3-fields">
        <div className="j3-name">
          <input key={n.name} aria-label="Object name" maxLength={42} defaultValue={n.name}
            onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}
            onBlur={e=>{
              const name=e.target.value.trim()
              if(!name||/[<>]/.test(name))e.target.value=n.name
              else if(name!==n.name)change({name})
            }}/>
          <button aria-label={n.hidden?'Show object':'Hide object'} onClick={()=>change({hidden:!n.hidden})}>{n.hidden?<EyeOff/>:<Eye/>}</button>
          <button aria-label="Duplicate object" onClick={duplicate}><Copy/></button>
          <button aria-label="Remove object" onClick={remove}><Trash2/></button>
        </div>
        <label>Parent<select aria-label="Parent" value={n.parent} onChange={e=>change({parent:e.target.value})}>
          <option value="">Scene root</option>
          {scene.nodes.filter(m=>!children?.has(m.id)).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
        </select></label>
        {n.parent&&<p>Coordinates follow the parent object.</p>}
        {(n.license||n.materialLicense)&&<p>Licensed Marketplace asset</p>}
      </div>
      <Section name="Transform" open>
        {axes.map((keys,i)=><div className="j3-axis" key={i}><span>{['Position','Rotation','Size'][i]}</span>
          {keys.map((key,j)=><label key={key}><span>{['X','Y','Z'][j]}</span><Numeric node={n} property={key} change={change}/></label>)}
        </div>)}
        {n.kind==='terrain'&&<p>Choose Raise or Lower and click the surface to sculpt it. Height sets the maximum relief.</p>}
      </Section>
      {n.kind!=='group'&&<Section name="Material" open>
        <label>Color<span className="j3-color">{n.color}<input type="color" aria-label="Object color" value={n.color} onChange={e=>change({color:e.target.value})}/></span></label>
        <div className="j3-swatches">{['#b6f355','#37cda5','#37bfff','#9372f8','#fc6d82','#ffb953','#cbe1fa','#414c64'].map(color=>
          <button key={color} aria-label={'Paint '+color} style={{background:color}} onClick={()=>change({color})}/>)}</div>
        <label>Texture<select value={n.texture} onChange={e=>change({texture:e.target.value as SceneNode['texture']})}>
          {textures.map(k=><option key={k}>{k}</option>)}
        </select></label>
        {numbers(['metal','rough','glow'])}
      </Section>}
      <Section name="Animation">
        <label>Motion<select value={n.motion} aria-label="Motion" onChange={e=>change({motion:e.target.value as SceneNode['motion'],
          ...(e.target.value==='path'?{body:'none' as const}:{})})}>
          {motions.map(k=><option key={k}>{k}</option>)}
        </select></label>
        {numbers(n.motion==='path'?['speed']:['speed','range'])}
        {n.motion==='path'&&<>
          <p>Set a position and rotation. Capture two or more poses, then simulate the loop. Speed controls poses per second. Path motion disables physics.</p>
          <div className="j3-poses">{n.poses?.map((pose,i)=><div key={i}>
            <button aria-label={'Restore pose '+(i+1)} onClick={()=>change(Object.fromEntries(poseKeys.map((key,j)=>[key,pose[j]])))}>
              Pose {i+1} · {pose.slice(0,3).map(v=>Number(v.toFixed(1))).join(', ')}
            </button>
            <button aria-label={'Remove pose '+(i+1)} onClick={()=>change({poses:n.poses!.filter((_,j)=>j!==i)})}><Trash2/></button>
          </div>)}</div>
          <button className="j3-play" disabled={(n.poses?.length??0)>=12}
            onClick={()=>change({poses:[...n.poses??[],poseKeys.map(k=>n[k])]})}>Capture pose</button>
        </>}
        <p>{n.kind==='hero'?'Walk and Wave animate the arms and legs. ':''}Select Simulate to test the loop.</p>
      </Section>
      <Section name="Physics">
        <label>Body<select aria-label="Body" disabled={n.motion==='path'} value={n.body} onChange={e=>change({body:e.target.value as SceneNode['body']})}>
          {bodies.map(k=><option key={k}>{k}</option>)}
        </select></label>
        {n.body==='dynamic'&&numbers(['mass','bounce'])}
        {n.body==='sensor'&&<>
          <label>On contact<select value={n.trigger??'jump'} onChange={e=>change({trigger:e.target.value as SceneNode['trigger']})}>
            {['jump','stop','reset'].map(k=><option key={k}>{k}</option>)}
          </select></label>
          {numbers(['range'])}
        </>}
        <p>Dynamic objects fall and bounce on solid surfaces. Sensors affect dynamic objects in the same group. Player collisions use the game rules.</p>
      </Section>
    </div>:<div className="j3-fields"><p>Select an object in the view or in Layers. Use Add to place your first object.</p></div>}
    <Section name="World lighting" open={!n}>
      <label>Sky<input aria-label="Sky color" type="color" value={scene.sky} onChange={e=>update({sky:e.target.value})}/></label>
      {(['ambient','sun','fog'] as const).map(key=><label key={key}>{key}
        <input type="range" min={0} max={key==='fog'?1:5} step={.05} value={scene[key]} aria-label={key}
          onChange={e=>update({[key]:e.target.valueAsNumber})}/><span>{scene[key]}</span></label>)}
    </Section>
    <Section name="Performance" open={!n}>
      <label>Detail<select value={scene.quality} onChange={e=>update({quality:e.target.value as StudioScene['quality']})}>
        <option value="auto">Auto</option><option value="high">High</option><option value="mobile">Mobile</option>
      </select></label>
      <p>Mobile reduces geometry and particle counts. Auto selects detail for the device.</p>
    </Section>
  </>
}
