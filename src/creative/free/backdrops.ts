import {backdropKinds,width,height,type DrawCommand} from './api'
import {aurora} from './backdrops/aurora'
import {grove} from './backdrops/grove'
import {reef} from './backdrops/reef'
import {dunes} from './backdrops/dunes'
import {orbit} from './backdrops/orbit'
import {skyline} from './backdrops/skyline'
import {paintPanorama} from './panoramaArt'
import {finish,painter,randomSource,type Paint,type Ctx} from './backdrops/paint'

type Theme=typeof backdropKinds[number]
// The newer lands are painted once, for the 3D panorama. A flat game shows a
// cut from the middle, with the near layer in front of the far one.
const land=(theme:Theme)=>(p:Paint)=>{
  const atlas=paintPanorama(theme,false),k=atlas.width/1920
  for(const top of [0,640])p.c.drawImage(atlas,430*k,(top+68)*k,1000*k,562.5*k,0,0,width,height)
  atlas.width=0
}
const scenes:Record<Theme,(p:Paint)=>void>={aurora,grove,reef,dunes,orbit,skyline,
  meadow:land('meadow'),tundra:land('tundra'),castle:land('castle'),stadium:land('stadium')}

export function backdropTheme(commands:DrawCommand[]){
  for(let i=commands.length-1;i>=0;i--){
    const {op,args}=commands[i]
    if(op==='clear'||op==='gradient'||op==='sky')break
    if(op==='backdrop')return backdropKinds.find(name=>name===args[0])
  }
}

// Cache by preset, never by game, viewport, tick or user input. At most six
// 960×540 RGBA buffers (~11.9 MiB). A script alternating all six can still
// reuse them all. Future additions replace the least recently used preset.
const maxScenes=6
const images:{theme:Theme;canvas:HTMLCanvasElement}[]=[]
function illustration(theme:Theme){
  for(let i=images.length-1;i>=0;i--){
    const entry=images[i]
    if(entry.theme!==theme)continue
    if(i<images.length-1){
      images.splice(i,1)
      images.push(entry)
    }
    return entry.canvas
  }
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  // Rasterize the dense gradients once on the CPU. This avoids shader
  // compilation stalls on machines that fall back to software WebGL.
  const c=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
  if(!c)return
  const p=painter(c,72913)
  scenes[theme](p)
  finish(p)
  if(images.length===maxScenes)images.shift()!.canvas.width=0
  images.push({theme,canvas})
  return canvas
}

// Small, deterministic accent layers. Replays and paused frames keep their
// original pose. No independent frame loop or gameplay state is needed.
const random=randomSource(51196)
const motes=Array.from({length:54},()=>({
  x:random()*width,y:random()*height,phase:random()*6.28,speed:.5+random(),r:.55+random()*1.3,
}))
let reduceMotion:MediaQueryList|undefined
function accents(c:Ctx,theme:Theme,tick:number){
  if(typeof matchMedia==='function'){
    reduceMotion??=matchMedia('(prefers-reduced-motion: reduce)')
    if(reduceMotion.matches)return
  }
  c.beginPath()
  switch(theme){
    case 'aurora':
      for(const m of motes){
        const x=m.x+Math.sin(m.phase+tick*.029)*11,y=(m.y+tick*m.speed*.69)%height
        c.moveTo(x+m.r*.67,y)
        c.arc(x,y,m.r*.67,0,2*Math.PI)
      }
      c.fillStyle='#c2f6ff87'
      c.fill()
      break
    case 'grove':
      for(const m of motes){
        const t=tick*.047+m.phase
        const x=m.x+Math.sin(t*.57)*19,y=121+m.y*.62+Math.cos(t*.72)*14
        const r=m.r*(.62+.59*Math.cos(t))
        c.moveTo(x+r,y)
        c.arc(x,y,r,0,2*Math.PI)
      }
      c.fillStyle='#ffff9f'
      c.fill()
      c.lineWidth=5
      c.strokeStyle='#fff29a27'
      c.stroke()
      break
    case 'reef':
      for(const m of motes){
        const x=m.x+Math.sin(m.phase+tick*.044)*7,y=height-(m.y+tick*m.speed*.88)%height
        if((x>277&&x<683)||y<42||y>430)continue
        c.moveTo(x+m.r*1.42,y)
        c.arc(x,y,m.r*1.42,0,2*Math.PI)
      }
      c.lineWidth=.89
      c.strokeStyle='#9cf7fc92'
      c.stroke()
      break
    case 'dunes':
      for(const m of motes){
        const x=(m.x+tick*m.speed*1.52)%width,y=309+m.y*.39+Math.sin(m.phase+tick*.075)*6
        c.moveTo(x,y);c.lineTo(x+m.r*2,y-.4)
      }
      c.lineWidth=1.1
      c.strokeStyle='#ffcc817a'
      c.stroke()
      break
    case 'orbit':{
      const age=tick%207
      if(age<35){
        const x=429-age*8,y=40+age*3
        c.moveTo(x,y);c.lineTo(x+111,y-42);c.lineTo(x+8,y-1)
        c.fillStyle='#cdefff'
        c.globalAlpha*=.8*Math.sin(age*Math.PI/35)
        c.fill()
      }
      break
    }
    case 'meadow':
      for(const m of motes){
        const x=(m.x+tick*m.speed*.8)%width,y=150+m.y*.6+Math.sin(m.phase+tick*.05)*12
        c.moveTo(x+m.r,y);c.arc(x,y,m.r,0,2*Math.PI)
      }
      c.fillStyle='#ffffffb0'
      c.fill()
      break
    case 'tundra':
      for(const m of motes){
        const x=(m.x+Math.sin(m.phase+tick*.03)*16+tick*.5)%width,y=(m.y+tick*m.speed*1.6)%height
        c.moveTo(x+m.r*1.7,y);c.arc(x,y,m.r*1.7,0,2*Math.PI)
      }
      c.fillStyle='#ffffffd8'
      c.fill()
      break
    case 'castle':
      for(const m of motes){
        const x=m.x+Math.sin(m.phase+tick*.05)*8,y=height-(m.y+tick*m.speed*1.1)%height
        c.moveTo(x+m.r*.8,y);c.arc(x,y,m.r*.8,0,2*Math.PI)
      }
      c.fillStyle='#ffb45c90'
      c.fill()
      break
    case 'stadium':
      for(const m of motes){
        // Camera flashes in the stands.
        if((tick+Math.floor(m.phase*90))%180>5)continue
        const y=150+m.y*.36
        c.moveTo(m.x+m.r*2.4,y);c.arc(m.x,y,m.r*2.4,0,2*Math.PI)
      }
      c.fillStyle='#ffffffe0'
      c.fill()
      break
    case 'skyline':
      for(const m of motes){
        const x=width-(m.x+tick*m.speed*1.9)%width,y=(m.y+tick*m.speed*9.5)%height
        c.moveTo(x,y);c.lineTo(x+2*m.r,y-10*m.r)
      }
      c.lineWidth=1.1
      c.strokeStyle='#c3e8ff50'
      c.stroke()
      break
  }
}

// How bright each part of a preset is, so text can be kept readable on it.
const grids=new Map<Theme,number[]>()
export function backdropLight(commands:DrawCommand[]):((x:number,y:number)=>number|undefined)|undefined{
  const theme=backdropTheme(commands)
  if(!theme||typeof document==='undefined'||typeof Path2D==='undefined')return
  let grid=grids.get(theme)
  if(!grid){
    const image=illustration(theme),small=document.createElement('canvas')
    small.width=16;small.height=9
    const c=small.getContext('2d',{willReadFrequently:true})
    if(!image||!c?.getImageData)return
    c.drawImage(image,0,0,16,9)
    const data=c.getImageData(0,0,16,9).data
    const linear=(v:number)=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4}
    grid=Array.from({length:144},(_,i)=>.2126*linear(data[i*4])+.7152*linear(data[i*4+1])+.0722*linear(data[i*4+2]))
    grids.set(theme,grid)
  }
  const cells=grid
  return (x,y)=>cells[Math.max(0,Math.min(8,Math.floor(y/60)))*16+Math.max(0,Math.min(15,Math.floor(x/60)))]
}

export function paintBackdrop(c:Ctx,commands:DrawCommand[],tick:number){
  const theme=backdropTheme(commands)
  if(!theme||typeof document==='undefined'||typeof Path2D==='undefined')return false
  const image=illustration(theme)
  if(!image)return false
  c.save()
  c.imageSmoothingEnabled=true
  c.drawImage(image,0,0,width,height)
  accents(c,theme,tick)
  c.restore()
  return true
}
