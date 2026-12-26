import type { Shape, Sprite, WorldFrame, WorldSpec } from './rules'
import { backdrop } from './scenery'
import { smoothRenderer } from './smooth-render'
import { stageWorld } from './stages'
import { followCamera, inView, isScrolling, presentation } from './camera'
import { scrollRenderer } from './scroll-render'
import { encounterArt, encounterRole } from './encounter-art'
import { powerArt, powerEffect, powerRole } from './power-art'
import { guideArt, guideMarker, guidePosition } from './guide-art'
import { coinPainter } from './coinArt'
import type { LoadedArtwork } from '../loadArtwork'
import { drawScenery, heroPose, paintArtwork, shotActive } from './custom-art'

// Pixel sprites use a material palette derived from the creator's chosen color.
// Bars have a separate nine-slice style edge so long walls stay sharp.
const art: Record<Exclude<Shape,'bar'>,string[]> = {
  ship: [
    '.......XX.......','......XWWX......','......XHLX......','.....XWHHLX.....',
    '.....XWCCSX.....','..X.XHLBBLSX.X..','..X.XHBAABLX.X..','.XLXXHWABBLXXLX.',
    '.XHLXWCLLCSXHLX.','XWHHHWCCSCSLHLSX','XHCCHLCCSSSLCCSX','XCLSLHHCCSLSLLSX',
    'XSSXXHHXXCSXXSSX','XX.XGGX..XGGX.XX','...XRWX..XWRX...','....XX....XX....',
  ],
  hero: [
    '.......XX.......','......XCCXX.....','....XXHHLCCX....','...XWHHHLLSCX...',
    '..XWHHHHCCSSXX..','..XHHCCCSSSSSSX.','.XGGGGGGGGXXXX..','.XFFFFFWFFX..X..',
    '.XFFXXFFXFX.....','.XFTXXFFXTX.....','..XFFFFFFX......','.XHYGGGGYCX.....',
    'XWXYWHHLYXFX....','.XSLHHHLSXX.....','..XSSXXSSX......','.XXXX..XXXX.....',
  ],
  rock: [
    '....XXXX....','..XXHHHLXX..','.XWHHLCCLLX.','XWHLCCCLCLX.',
    'XHLSSCCCLCSX','XHLCSCCSSLSX','XLLCCCLSSSLX','.XLLLSLLLLSX',
    '.XCCLCSSSSX.','..XCSSSCSSX.','...XXSSSXX..','.....XXX....',
  ],
  drone: [
    '..X..........X..','...X........X...','....XXXXXXXX....','...XHHHHLLCCX...',
    '.XXHHHLHHLLLCXX.','XWLLXXLLLLXXLLLX','XHLXWWXXXXWWXLHX','XCLXWRRRRRRWXCLX',
    'XSLCXXXXXXXXCLSX','XSSXCLLLLLLCXSSX','.XX.XXCCSCXX.XX.','....X.XXXX.X....',
    '...XX......XX...','..XX........XX..',
  ],
  diamond: [
    '...XXXXXX...','..XWHHWHHX..','.XWHHHLHHLX.','XWHHLLCLHHLX','XHLCLLCCLLSX',
    '.XCCLLCCSSX.','..XCCLCSSX..','...XCLCSX...','....XCSX....','.....XX.....',
  ],
  heart: [
    '..XXX..XXX..','.XHHHXXHHLX.','XHWWLHHLLLCX','XHWLLLLLLLCX','XHLLLLLLCCSX',
    '.XLLLLLCCSX.','..XLLLCCSX..','...XCCCSX...','....XCSX....','.....XX.....',
  ],
  star: [
    '.....XX.....','....XWHX....','....XHLX....','XXXXWHHLXXXX','XWHHLHLLLLCX',
    '.XHLLLLLLCX.','..XHLLLLCX..','..XLLLCCCX..','.XLLLCCSSSX.','.XLCXX.XSSX.',
    '.XX......XX.',
  ],
  orb: [
    '....XXXX....','..XXHHHLXX..','.XHHWWLLLLX.','.XHWWHHLLCX.','XHWHHLLLLCCX',
    'XHHHLLLLLCCX','XHLLLLLLCCSX','XHLLLLLCCCSX','.XLCLCCCCSX.','.XCCCCSSSSX.',
    '..XXSSSSXX..','....XXXX....',
  ],
  bolt: ['..X..','.XWX.','XHWLX','XHWLX','XHWLX','XHWLX','XHWLX','XHWLX','.XLX.','..X..'],
  coin: [
    '...XXXX...','..XHHHLX..','.XWHHHLCX.','XWHLWHLLCX','XHLWWHLLCX','XHLLWHLLCX',
    'XHLLWHLLCX','XLHWWWLLCX','XLHLLLLCCX','.XLHHHCCX.','..XCCCCX..','...XXXX...',
  ],
  flower: [
    '....XXXX....','...XHWHLX...','.XXXHHLLXXX.','XWHHHLLLHHLX','XHHLYYYYHHLX',
    'XLLLYWWYLLCX','.XLLYGGYLCX.','.XHLLYYLLCX.','XHHLHLLHLLCX','XLLLCCCLLCCX',
    '.XLCXX.XCCX.','..XX....XX..',
  ],
  gate: [
    '...XXXXXX...','..XWHHHHLX..','.XWHLCCLLCX.','XWHCX..XLLSX','XHLX....XLCX',
    'XHLX....XLCX','XHLX....XLCX','XHLX....XLCX','XHLX....XLCX','XHLX....XLCX',
    'XHCCLLLLLCSX','XSSSSSSSSSSX',
  ],
  key: [
    '..XXXX........','XXHHLLXX......','XHHCCLLX.....X','XHXXXLHXXXXXXL',
    'XHXXXLHHHHHWHL','XHXXXLCCCCCCCC','XLHLLCCX.XSCXL','XCLLCCX...XX.X',
    '..XXXX........',
  ],
  spike: [
    '.....XX.....','....XWHX....','....XHLX....','...XWHLCX...','...XHLLCX...',
    '..XWHLLCSX..','..XHLLLCSX..','.XWHLLLCCSX.','.XHLLLCCSSX.','XWHLLLCCSSSX',
    'XHHLLCCSSSSX','XXXXXXXXXXXX',
  ],
  box: [
    'XXXXXXXXXXXX','XWHHHHHHLLLX','XHLCCCCCLLCX','XHCLSSSLLSCX','XHCSLLLLSSCX',
    'XHCSSLLSSSCX','XHCSLLLLSSCX','XHCLSSSLLSCX','XHLLSSSSLLCX','XHLCCCCCLLCX',
    'XLLLCCCCCCCX','XXXXXXXXXXXX',
  ],
}

function tile(shape: Exclude<Shape,'bar'>, color:string) {
  const tint=(amount:number)=>{
    const target=amount<0 ? [11,9,38] : [255,255,255]
    return 'rgb('+target.map((to,i)=>{
      const v=parseInt(color.slice(1+i*2,3+i*2),16)
      return Math.round(v+(to-v)*Math.abs(amount))
    }).join(',')+')'
  }
  const ink:Record<string,string>={
    X:'#11142e',W:'#fffdeb',L:color,H:tint(.49),C:tint(-.33),S:tint(-.58),A:'#64fbff',
    B:'#3189d8',F:'#ffdca7',T:'#fa8973',Y:'#ffe972',G:'#ffa33e',R:'#ff4865',
  }
  const canvas=document.createElement('canvas')
  const grid=art[shape]
  canvas.width=Math.max(...grid.map(line=>line.length))
  canvas.height=grid.length
  const ctx=canvas.getContext('2d')!
  grid.forEach((row,y)=>[...row].forEach((key,x)=>{
    if(key!=='.') {
      ctx.fillStyle=ink[key]
      ctx.fillRect(x,y,1,1)
    }
  }))
  return canvas
}

function bar(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,color:string){
  ctx.fillStyle='#0d1232'
  ctx.fillRect(x,y,w,h)
  const edge=Math.min(2,w/8,h/8)
  ctx.fillStyle=color
  ctx.fillRect(x+edge,y+edge,w-2*edge,h-2*edge)
  ctx.fillStyle='#ffffff7d'
  ctx.fillRect(x+edge,y+edge,w-2*edge,edge)
  ctx.fillStyle='#16183672'
  ctx.fillRect(x+edge,y+h-3*edge,w-2*edge,2*edge)
  if(w>=32 && h>=32){
    ctx.fillRect(x+edge*3,y+edge*4,w-edge*6,h-edge*8)
    ctx.fillStyle=color
    ctx.fillRect(x+edge*4,y+edge*5,w-edge*8,h-edge*10)
    ctx.fillStyle='#ffffff6b'
    for(let i=1;i<=3;i++)ctx.fillRect(x+edge*(4+i*2),y+edge*5,edge,edge*2)
  }
}

function paint(spec:WorldSpec,canvas:HTMLCanvasElement,cover=false,images?:LoadedArtwork) {
  if (spec.style==='smooth')return smoothRenderer(spec,canvas,cover,images)
  canvas.width=800
  canvas.height=480
  canvas.style.imageRendering=images?'auto':'pixelated'
  const ctx=canvas.getContext('2d',{alpha:false})!
  ctx.imageSmoothingEnabled=false
  let sky=backdrop(spec.theme,spec.background)
  if(images?.background || images?.decoration){
    const layer=document.createElement('canvas')
    layer.width=800
    layer.height=480
    const scene=layer.getContext('2d')!
    scene.imageSmoothingEnabled=false
    scene.drawImage(sky,0,0,800,480)
    drawScenery(scene,images,800,480)
    sky=layer
  }
  const customCoin=coinPainter(spec.coinArt)
  const tiles=new Map<string,HTMLCanvasElement>()
  const dust:{x:number;y:number;color:string;life:number}[]=[]
  const previous=new Map<number,Sprite>()
  let lastTick=0
  return (objects:Sprite[],tick:number)=>{
    const elapsed=Math.min(tick-lastTick,4)
    lastTick=tick
    ctx.drawImage(sky,0,0,800,480)
    if(spec.theme==='space'||spec.theme==='ocean'){
      for(let i=0;i<50;i++){
        const y=(i*37+Math.floor(tick*(i%3+1)*.25))%480
        ctx.fillStyle=i%2?'#65f4ff8a':'#e3fff684'
        ctx.fillRect(i*101%800,spec.theme==='space'?y:480-y,2,2+i%3)
      }
    }
    const seen=new Set(objects.map(o=>o.uid))
    for(const [id,old] of previous){
      if(seen.has(id))continue
      previous.delete(id)
      if(old.shape!=='bar' && old.shape!=='bolt' && dust.length<90){
        for(let a=0;a<8;a++)dust.push({x:old.x,y:old.y,color:old.color,life:10})
      }
    }
    for(let n=dust.length-1;n>=0;n--){
      const d=dust[n]
      d.life-=elapsed
      if(d.life<=0){dust.splice(n,1);continue}
      d.x+=Math.sin(n*2.4)*elapsed*3
      d.y+=Math.cos(n*2.4)*elapsed*3
      ctx.fillStyle=d.color
      ctx.fillRect(Math.floor(d.x),Math.floor(d.y),Math.ceil(d.life/2),Math.ceil(d.life/2))
    }
    const attacking=!!images?.hero && shotActive(objects)
    for(const o of objects){
      const prior=previous.get(o.uid)
      previous.set(o.uid,o)
      const x=Math.round(o.x-o.w*.5), y=Math.round(o.y-o.h*.5)
      if(x>800||y>480||x+o.w<0||y+o.h<0)continue
      if(images){
        const dx=prior?o.x-prior.x:o.vx
        if(paintArtwork(ctx,images,o,heroPose(tick,dx,o.vy,attacking),dx<0))continue
      }
      if(o.shape==='bar'){bar(ctx,x,y,o.w,o.h,o.color);continue}
      if(o.shape==='coin' && customCoin){customCoin(ctx,o);continue}
      const key=o.shape+o.color
      const sprite=tiles.get(key) ?? tile(o.shape,o.color)
      tiles.set(key,sprite)
      if(o.shape==='ship'){
        const length=Math.floor(o.h*(.12+.14*Math.abs(Math.sin(tick*.53))))
        for(const side of [.32,.68]){
          ctx.fillStyle='#ff5b43'
          ctx.fillRect(x+o.w*(side-.065),y+o.h*.84,o.w*.13,length+o.h*.16)
          ctx.fillStyle='#fff3a4'
          ctx.fillRect(x+o.w*(side-.033),y+o.h*.84,o.w*.066,length)
        }
      }
      if(['star','diamond','bolt','flower','orb','coin','key'].includes(o.shape)){
        const r=Math.max(8,Math.min(65,Math.max(o.w,o.h)))
        const glow=ctx.createRadialGradient(o.x,o.y,0,o.x,o.y,r)
        glow.addColorStop(0,o.color+'ac')
        glow.addColorStop(1,o.color+'00')
        ctx.fillStyle=glow
        ctx.fillRect(o.x-r,o.y-r,r*2,r*2)
      }
      ctx.drawImage(sprite,x,y,o.w,o.h)
      if(['star','diamond','coin','key'].includes(o.shape) && Math.cos(tick*.21+o.uid)>.69){
        ctx.fillStyle='#fffeee'
        ctx.fillRect(x+o.w-4,y,10,2)
        ctx.fillRect(x+o.w,y-4,2,10)
      }
    }
  }
}

function pixelSprite(ctx:CanvasRenderingContext2D,s:Sprite) {
  const x=s.x-s.w/2,y=s.y-s.h/2
  if(s.shape==='bar')bar(ctx,x,y,s.w,s.h,s.color)
  else {
    if(s.shape==='coin'){
      const glow=ctx.createRadialGradient(s.x,s.y,0,s.x,s.y,s.w/2+10)
      glow.addColorStop(0,s.color+'ac')
      glow.addColorStop(1,s.color+'00')
      ctx.fillStyle=glow
      ctx.fillRect(x-10,y-10,s.w+20,s.h+20)
    }
    ctx.drawImage(tile(s.shape,s.color),x,y,s.w,s.h)
  }
}

export function gameRenderer(spec:WorldSpec,canvas:HTMLCanvasElement,artwork?:LoadedArtwork) {
  const images=artwork && Object.keys(artwork).length?artwork:undefined
  const scroll=isScrolling(spec)
  let render:ReturnType<typeof paint>|undefined
  let level:ReturnType<typeof scrollRenderer>|undefined
  let stage:number|undefined
  function draw(frame:WorldFrame,previous?:WorldFrame,alpha=1){
    if((!render && !level) || stage!==frame.stage) {
      stage=frame.stage
      if(scroll){
        level?.dispose()
        const size=spec.stages?.[(stage??1)-1]??spec
        level=scrollRenderer(canvas,frame,size,spec.style==='smooth',pixelSprite,spec.stages?undefined:spec.objects,spec.coinArt,images)
      } else {
        canvas.dataset.renderer='canvas'
        render=paint({...spec,theme:frame.theme,background:frame.background},canvas,false,images)
      }
    }
    const {objects,tick}=presentation(frame,previous,alpha)
    if(level)level.render(frame,objects,tick)
    else render?.(objects,tick)
  }
  draw.dispose=()=>level?.dispose()
  return draw
}

export function paintCover(spec:WorldSpec,canvas:HTMLCanvasElement,artwork?:LoadedArtwork) {
  const images=artwork && Object.keys(artwork).length?artwork:undefined
  if(spec.stages)spec=stageWorld(spec,0)
  // Show the actual scene with larger collectible and character sprites at
  // card sizes. Even an untrusted draft never runs rules to draw a thumbnail.
  const camera=followCamera(spec,spec.objects.find(o=>o.id==='hero'))
  const region=spec.mapWidth?Number(spec.variables.find(v=>/^region *= *[123]$/.test(v))?.split('=')[1]):0
  const objects=spec.objects.filter(o=>o.start && inView(o,camera)).map((o,uid)=>{
    const scale=spec.style==='smooth'||o.shape==='bar'||o.shape==='gate'||region?1:['ship','hero','drone'].includes(o.shape)?1.9:1.2
    const w=Math.min(800,Math.round(o.w*scale)),h=Math.min(480,Math.round(o.h*scale))
    const inset=Math.min(240,60+h/2)
    const y=scale===1?o.y-camera.y:Math.min(480-inset,Math.max(inset,o.y-camera.y))
    return {...o,w,h,x:o.x-camera.x,y,uid}
  })
  const draw=paint(spec,canvas,true,images)
  if(!region){draw(objects,4);return}
  draw(objects.filter(o=>o.shape==='bar' || (!encounterRole(o) && !powerRole(o))),4)
  const ctx=canvas.getContext('2d')!
  const hero=objects.find(o=>o.id==='hero')
  const guide=spec.quests && guidePosition(spec.objects,spec.mapWidth??800)
  if(guide){
    ctx.save()
    ctx.translate(guide.x-camera.x,guide.y-camera.y)
    if(guide.flip)ctx.scale(-1,1)
    guideArt(ctx,region,0,0,48,spec.style==='smooth')
    guideMarker(ctx,0,-38,'new')
    ctx.restore()
  }
  for(const s of objects){
    const power=powerRole(s)
    if(power){
      powerArt(ctx,s,power,0,spec.style==='smooth')
      continue
    }
    const role=encounterRole(s)
    if(!role || role==='wave')continue
    if(role==='foe' && images && paintArtwork(ctx,images,s,0,s.vx<0))continue
    ctx.save()
    if((role==='boss' && hero && hero.x<s.x) || s.vx<0){
      ctx.translate(2*s.x,0)
      ctx.scale(-1,1)
    }
    encounterArt(ctx,s,role,region,1,spec.style==='smooth')
    ctx.restore()
  }
  if(hero){
    const weapon=spec.objects.find(o=>powerRole(o)==='shot'||powerRole(o)==='boomerang')
    if(weapon?.id==='shot')powerEffect(ctx,'blaster',hero.x+15,hero.y+4,22,15)
    if(weapon?.id==='boomerang')powerEffect(ctx,'blade',hero.x+13,hero.y+4,18,18)
  }
}
