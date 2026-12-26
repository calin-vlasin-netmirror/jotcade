import {createArena} from '../../src/arena/units'
import {stepArena} from '../../src/arena/simulation'
import type {GameConfig} from '../../src/catalog'
import type {DrawArg,FreeFrame} from '../../src/creative/free/api'
import {dedicatedEngine,nativeNames,type DedicatedEngine} from '../../src/director/engines'
import {createRun,step,START_X} from '../../src/game/engine'
import {createMaze,solveMaze,stepMaze} from '../../src/game3d/maze'
import type {replay} from './capture'

export type NativeReview={engine:DedicatedEngine;config:GameConfig;alternate?:boolean}

// A diagnostic drawing, not a screenshot of the game's shaders. Only fixed
// primitives and numeric samples from the actual engine enter the browser.
export function nativeReplay({engine,config,alternate}:NativeReview):ReturnType<typeof replay>{
  if(dedicatedEngine(config)!==engine)throw Error('Wrong simulation')
  const frames:FreeFrame[]=[]
  function snapshot(tick:number,score:number,labels:string[]){
    const frame:FreeFrame={tick,score,status:'running',commands:[]}
    frames.push(frame)
    const draw=(op:string,...args:DrawArg[])=>frame.commands.push({op,args})
    draw('clear','#0a1624')
    draw('text',nativeNames[engine],26,60,32,'#ebf5ff','left')
    draw('text','Tick '+tick,26,105,24,'#9eaec2','left')
    labels.forEach((label,i)=>draw('text',label,26,186+i*46,23,'#cddbea','left'))
    return draw
  }
  if(!('kind' in config)){
    const run=createRun(config,'test')
    for(const to of alternate?[80,170,210]:[1,156,199]){
      while(run.tick<to&&run.status==='running')step(run,{jump:run.tick===171})
      const d=snapshot(run.tick,run.score,['Gold = coin','Coral = player',config.speed,config.jumpCount+' jumps'])
      const px=(x:number)=>265+(x-run.x+START_X)*.7
      for(const roof of run.roofs){
        const x=Math.max(265,px(roof.x)),end=Math.min(940,px(roof.end))
        if(end>x)d('rect',x,roof.y,end-x,510-roof.y,'#43628b')
      }
      for(const coin of run.coins)if(!coin.collected&&px(coin.x)>273&&px(coin.x)<932)
        d('circle',px(coin.x),coin.y,7,'#ffce42')
      d('circle',px(run.x),run.y-12,12,'#fb7559')
    }
  }else if(config.arena){
    const s=createArena(config.arena,alternate?81:42)
    for(const to of alternate?[10,70,155]:[1,45,105]){
      while(s.tick<to&&s.winner===null)stepArena(s)
      const d=snapshot(s.tick,0,['Cyan vs red','Rings = heroes','Gold = lanes',s.spec.teamSize+' per side',s.spec.lanes+' lanes'])
      const x=(v:number)=>302+v*.48, y=(v:number)=>30+v*.48
      for(const prop of s.terrain)d('circle',x(prop.x),y(prop.y),5,prop.kind==='tree'?'#1d514d':'#39495d')
      for(const path of s.paths)for(let i=1;i<path.length;i++)
        d('line',x(path[i-1].x),y(path[i-1].y),x(path[i].x),y(path[i].y),'#967040',5)
      for(const u of s.units)if(u.hp>0){
        const color=['#54eaff','#ff655d','#c6cada'][u.team]
        d('circle',x(u.x),y(u.y),u.kind==='core'?14:u.kind==='hero'?9:u.kind==='tower'?6:3,color)
        if(u.kind==='hero')d('circle',x(u.x),y(u.y),4,'#0a1624')
      }
    }
  }else if(config.scene3d?.maze){
    const {maze,seed}=config.scene3d,tape=solveMaze(maze,seed),s=createMaze(maze,seed)
    for(const t of alternate?[.1,.5,.9]:[0,.33,.72]){
      const target=Math.floor(t*tape.length)
      while(s.tick<target&&s.status==='playing')stepMaze(s,tape[s.tick])
      const d=snapshot(s.tick,s.score,['Cyan = player','Green = exit','Gold = cards','Violet = locks','Red = guards'])
      const unit=500/s.size
      for(let z=0;z<s.size;z++)for(let x=0;x<s.size;x++)if(s.walls[z*s.size+x])
        d('rect',300+x*unit,20+z*unit,unit+.3,unit+.3,'#405776')
      const dot=(p:{x:number;z:number},color:string)=>d('circle',300+p.x*unit,20+p.z*unit,unit*.32,color)
      dot(s.exit,'#64f2a5')
      for(const p of s.keys)if(!p.taken)dot(p,'#ffce42')
      for(const p of s.doors)if(!p.open)dot(p,'#cc83ff')
      for(const p of s.enemies)if(p.hp>0)dot(p,'#ff655d')
      dot(s,'#54eaff')
    }
  }
  if(frames.length!==3||frames.some((frame,i)=>i&&frame.tick<=frames[i-1].tick))throw Error('Incomplete layout samples')
  const json=JSON.stringify({format:'2d',frames}).replaceAll('<','\\u003c')
  if(new TextEncoder().encode(json).length>512*1024)throw Error('Display list budget')
  return {json,actions:'Native '+nativeNames[engine]+' layout samples',frames:frames.map(({tick,score,status})=>({tick,score,status}))}
}
