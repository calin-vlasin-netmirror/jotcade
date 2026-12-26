import { useEffect, useRef } from 'react'
import { HeartPulse, KeyRound, Crosshair, Radar, ScanEye, Search, Navigation2 } from 'lucide-react'
import type { MazeState } from './maze'
import './maze-hud.css'

const colors=['#48E7FF','#FFB545','#FF68BC']

// The display can read the worker's most recent frame, but never advances
// a run. Redraw the radar without rerendering the surrounding player.
export function MazeHud({state}:{state:{current:MazeState|undefined}}){
  const map=useRef<HTMLCanvasElement>(null)
  const hud=useRef<HTMLDivElement>(null)
  const vitals=useRef<HTMLOutputElement>(null)
  const ammo=useRef<HTMLOutputElement>(null)
  const keys=useRef<HTMLOutputElement>(null)
  const alert=useRef<HTMLSpanElement>(null)
  const bearing=useRef<SVGSVGElement>(null)
  useEffect(()=>{
    const panel=hud.current!,ctx=map.current?.getContext('2d')
    if(!ctx)return
    let last:MazeState|undefined,id=0
    const draw=()=>{
      id=requestAnimationFrame(draw)
      const m=state.current
      if(!m || m===last)return
      last=m
      const cell=300/m.size
      ctx.clearRect(0,0,300,300)
      ctx.fillStyle='#416780'
      for(let i=0;i<m.walls.length;i++)if(!m.walls[i])
        ctx.fillRect((i%m.size)*cell,Math.floor(i/m.size)*cell,cell+1,cell+1)
      const point=(p:{x:number;z:number},color:string,radius:number)=>{
        ctx.fillStyle=color
        ctx.beginPath()
        ctx.arc(p.x*cell,p.z*cell,radius,0,Math.PI*2)
        ctx.fill()
      }
      let pursuers=0,searching=false,detected=false,nearest=Infinity
      let first:MazeState['enemies'][number]|undefined
      for(const enemy of m.enemies){
        if(!enemy.hp)continue
        if(!enemy.mode){
          point(enemy,'#FF7575',6)
          continue
        }
        first??=enemy
        if(enemy.mode==='chase'){
          pursuers++
          // Point towards a visible threat in preference to a closer drone
          // around a corner. The map stays north-up as the player turns.
          const sees=enemy.seenAt>=0
          const dx=enemy.x-m.x,north=m.z-enemy.z
          const distance=dx*dx+north*north
          if(sees && !detected || (sees===detected && distance<nearest)){
            nearest=distance
            detected=sees
            bearing.current!.style.transform='rotate('+(Math.atan2(dx,north)-m.yaw)+'rad)'
          }
        }else if(enemy.mode==='search')searching=true
        // Directional markers have a dark outline to stay legible over
        // corridors. A white core marks pursuit independently of hue.
        ctx.save()
        ctx.translate(enemy.x*cell,enemy.z*cell)
        ctx.rotate(enemy.yaw??0)
        ctx.beginPath()
        ctx.moveTo(0,-13)
        ctx.lineTo(10,8)
        ctx.lineTo(-10,8)
        ctx.closePath()
        ctx.lineWidth=4
        ctx.strokeStyle='#0c1526'
        ctx.stroke()
        ctx.fillStyle=enemy.mode==='chase'?'#ff455b':enemy.mode==='search'?'#ffb340':'#c49bff'
        ctx.fill()
        if(enemy.mode==='chase'){
          ctx.fillStyle='white'
          ctx.fillRect(-3,-2,6,6)
        }
        ctx.restore()
      }
      m.doors.forEach((p,i)=>{
        if(p.open)return
        ctx.fillStyle=colors[i]
        ctx.fillRect(p.x*cell-6,p.z*cell-6,12,12)
      })
      m.keys.forEach((p,i)=>{
        if(!p.taken){
          point(p,colors[i],10)
          point(p,'#08172d',4)
        }
      })
      point(m.exit,'#cbff39',10)
      ctx.save()
      ctx.translate(m.x*cell,m.z*cell)
      ctx.rotate(m.yaw)
      ctx.beginPath()
      ctx.moveTo(0,-17)
      ctx.lineTo(12,12)
      ctx.lineTo(0,7)
      ctx.lineTo(-12,12)
      ctx.closePath()
      ctx.strokeStyle='#101820'
      ctx.lineWidth=4
      ctx.stroke()
      ctx.fillStyle='white'
      ctx.fill()
      ctx.restore()
      const taken=m.keys.filter(k=>k.taken).length
      const text=(node:HTMLElement,value:string)=>{if(node.textContent!==value)node.textContent=value}
      const mode=pursuers?'chase':searching?'search':first?'patrol':''
      if(panel.dataset.alert!==mode)panel.dataset.alert=mode
      text(alert.current!,detected?'Detected':pursuers?'Pursuit':searching?'Searching':first?'On patrol':'')
      text(vitals.current!,String(m.hp))
      text(ammo.current!,m.reload?'Reloading…':m.ammo+' / '+m.reserve)
      text(keys.current!,taken===m.keys.length?'Exit open':taken+' / '+m.keys.length)
      keys.current!.parentElement!.style.color=colors[taken]??'#cbff39'
      panel.dataset.damaged=String(m.tick-m.hurtAt<8 && m.hp<100)
      panel.dataset.hit=String(m.enemies.some(e=>e.hp<2 && m.tick-e.hurtAt<6))
      if(navigator.webdriver)Object.assign(panel.dataset,{yaw:m.yaw,x:m.x,z:m.z,ammo:m.ammo,keys:taken,
        patrol:first?first.x+','+first.z:'',pursuers})
    }
    draw()
    return ()=>cancelAnimationFrame(id)
  },[state])
  return <div className="maze-hud" ref={hud} data-testid="maze-hud">
    <canvas width={300} height={300} ref={map} aria-label="Bunker map. Follow the colored rings for keys and the green dot for the exit."/>
    <div className="maze-alert" role="status" aria-atomic="true" data-testid="maze-alert">
      <Radar aria-hidden="true"/><ScanEye aria-hidden="true"/><Search aria-hidden="true"/><span ref={alert}/>
      <Navigation2 ref={bearing} aria-hidden="true" fill="currentColor"/>
    </div>
    <div className="maze-cards"><KeyRound/><output ref={keys} aria-live="off" aria-label="Keycards"/></div>
    <i aria-hidden="true"/>
    <div className="maze-hp"><HeartPulse/><output ref={vitals} aria-live="off" aria-label="Health"/></div>
    <div className="maze-ammo"><Crosshair/><output ref={ammo} aria-live="off" aria-label="Ammunition"/></div>
  </div>
}
