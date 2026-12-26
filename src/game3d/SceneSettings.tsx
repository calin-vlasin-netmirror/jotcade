import { useState } from 'react'
import { Box, Dices } from 'lucide-react'
import { sceneChoices, type Scene3D, type MazeOptions } from './spec'
import type { WorldSpec } from '../game2d/rules'

const labels={
  style:'3D art style',sky:'Sky',hero:'Hero',heroColor:'Hero color',
  landmark:'Landmark',surface:'Platform material',camera:'Starting camera',route:'Route',seed:'Map seed',
}
const titles:Record<string,string>={
  first:'First person',third:'Third person','low-poly':'Low poly','sci-fi':'Sci-fi',
}
export function sceneLabel(value:string){
  return titles[value]??value[0].toUpperCase()+value.slice(1)
}
const mazeLabels={size:'Maze size',keys:'Doors and keycards',enemies:'Guards',ammo:'Starting ammo'}
export function sceneChanges(a?:Scene3D,b?:Scene3D){
  const changes=(Object.keys(labels) as (keyof typeof labels)[]).map(key=>{
    const show=(scene?:Scene3D)=>scene?sceneLabel(String(scene[key])):'Off'
    return [labels[key],show(a),show(b)]
  })
  if(a?.maze || b?.maze){
    const mode=(s?:Scene3D)=>!s?.maze?.enemies?'Off':s.maze.behavior?'Patrol and pursue':'Stationary'
    changes.push(['Guard behavior',mode(a),mode(b)])
    for(const key of Object.keys(mazeLabels) as (keyof typeof mazeLabels)[]){
      changes.push([mazeLabels[key],String(a?.maze?.[key]??'Off'),String(b?.maze?.[key]??'Off')])
    }
  }
  return changes
}

export function SceneSettings({spec,scene,edit,assets}:{
  spec:WorldSpec;scene:Scene3D;edit:(spec:WorldSpec)=>void;assets:boolean
}){
  const [typing,setTyping]=useState<string>()
  function patch(change:Partial<Scene3D>){
    edit({...spec,scene3d:{...scene,...change}})
  }
  function selector(key:keyof typeof sceneChoices){
    return <label>{scene.maze && key==='sky'?'Bunker lighting':labels[key]}
      <select data-testid={'scene-'+key} value={scene[key]} onChange={e=>patch({[key]:e.target.value})}>
        {sceneChoices[key].map(value=><option key={value} value={value}>{sceneLabel(value)}</option>)}
      </select>
    </label>
  }
  const maze=scene.maze
  function updateMaze(change:Partial<MazeOptions>){
    const next={...maze!,...change}
    if(!next.enemies || !next.behavior)delete next.behavior
    patch({maze:next})
  }
  function setting(key:keyof typeof mazeLabels,from:number,to:number,step=1){
    const values=Array.from({length:1+(to-from)/step},(_,i)=>from+step*i)
    return <label>{mazeLabels[key]}
      <select data-testid={'maze-'+key} value={maze![key]} onChange={e=>updateMaze({[key]:Number(e.target.value)})}>
        {values.map(n=><option key={n} value={n}>{key==='size'?n+' × '+n:n}</option>)}
      </select>
    </label>
  }
  return <div className="scene-settings" data-testid="scene-settings">
    <strong><Box aria-hidden="true"/>{maze?'Bunker FPS':'3D scene'}</strong>
    <div className="stage-editor-goals">
      {maze?selector('sky'):<>{selector('style')}{selector('sky')}
      {selector('landmark')}{selector('surface')}{selector('hero')}</>}
      <label>{maze?'Light color':'Hero color'}
        <span className="scene-color">
          <input type="color" data-testid="scene-heroColor" value={scene.heroColor}
            onChange={e=>patch({heroColor:e.target.value.toUpperCase()})}/>
          <span aria-hidden="true">{scene.heroColor.toUpperCase()}</span>
        </span>
      </label>
    </div>
    {!assets && <>
      <div className="stage-editor-goals">
        {maze?<>{setting('size',11,25,2)}{setting('keys',1,3)}{setting('enemies',0,8)}{setting('ammo',12,96)}
          <label>Guard behavior
            <select data-testid="maze-behavior" value={maze.behavior??'stationary'} disabled={!maze.enemies}
              onChange={e=>updateMaze({behavior:e.target.value==='patrol'?'patrol':undefined})}>
              <option value="stationary">Stationary</option>
              <option value="patrol">Patrol and pursue</option>
            </select>
          </label></>:
          <>{selector('camera')}{selector('route')}</>}
      </div>
      {maze?.behavior && <p>Guards follow the corridors. Break their line of sight and leave the area before they reach your last known position.</p>}
      <div className="scene-seed">
        <label>Map seed
          <input type="number" inputMode="numeric" min={1} max={99999} data-testid="scene-seed"
            value={typing??scene.seed} onBlur={()=>setTyping(undefined)} onChange={e=>{
              const seed=Number(e.target.value)
              setTyping(e.target.value)
              if(Number.isInteger(seed)&&seed>=1&&seed<=99999)patch({seed})
            }}/>
        </label>
        <button type="button" className="outline" onClick={()=>patch({seed:1+Math.floor(Math.random()*99999)})}>
          <Dices aria-hidden="true"/>Shuffle
        </button>
      </div>
      <p>{maze?'Each card opens a matching door. Changing the layout, guards or ammo starts a new run when published.':'Players can switch cameras with C. Changing the route or seed reshapes the path across all stages and starts a new run when published.'}</p>
    </>}
  </div>
}
