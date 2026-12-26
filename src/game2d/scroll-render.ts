import type { Sprite, WorldFrame, WorldSpec } from './rules'
import { followCamera, inView, type MapSize } from './camera'
import { backdrop } from './scenery'
import { platform } from './smooth-render'
import { paintSmoothScenery } from './smooth-scenery'
import { paintSmoothSprite } from './smooth-sprites'
import { spriteBatch, type Region } from './sprite-batch'
import { chargeArt, encounterArt, encounterRole, shieldArt } from './encounter-art'
import { powerArt, powerEffect, powerRole, type PowerRole } from './power-art'
import { guideArt, guideMarker, guidePosition } from './guide-art'
import { coinPainter, type CoinArt } from './coinArt'
import type { LoadedArtwork } from '../loadArtwork'
import { drawScenery, heroPose, paintArtwork, shotActive, spriteSlot } from './custom-art'

type Context=CanvasRenderingContext2D
type PixelPainter=(ctx:Context,sprite:Sprite)=>void
const sky={x:0,y:0,w:800,h:480}
const padding=(s:Sprite)=>s.shape==='bar'?12:10
const player=(objects:Sprite[])=>objects.find(s=>s.id==='hero')??objects.find(s=>s.id==='player')

function banner(ctx:Context,s:Sprite,lit:boolean) {
  ctx.save()
  ctx.translate(s.x-s.w/2,s.y-s.h/2)
  ctx.scale(s.w/23,s.h/62)
  ctx.lineJoin='round'
  ctx.strokeStyle='#121832'
  ctx.lineWidth=2
  ctx.fillStyle='#fff4bf'
  ctx.fillRect(3,3,4,58)
  ctx.strokeRect(3,3,4,58)
  ctx.beginPath()
  ctx.arc(5,4,3.5,0,Math.PI*2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle=lit?'#baff38':'#fc7e45'
  ctx.beginPath()
  ctx.moveTo(6,7)
  ctx.lineTo(32,7)
  ctx.lineTo(25,16)
  ctx.lineTo(32,25)
  ctx.lineTo(6,25)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.strokeStyle=lit?'#124d54':'#fffbea'
  ctx.lineWidth=3
  ctx.beginPath()
  if(lit){
    ctx.moveTo(11,16)
    ctx.lineTo(15,20)
    ctx.lineTo(22,12)
  } else {
    ctx.moveTo(16,11)
    ctx.lineTo(19,16)
    ctx.lineTo(16,21)
    ctx.lineTo(13,16)
    ctx.closePath()
  }
  ctx.stroke()
  ctx.restore()
}

function ledge(ctx:Context,s:Sprite,theme:WorldFrame['theme']) {
  platform(ctx,s,theme)
  if(theme!=='ocean' && theme!=='space')return
  const space=theme==='space'
  const {w,h}=s
  ctx.translate(s.x-w/2,s.y-h/2)
  const fill=ctx.createLinearGradient(0,6,0,h+2)
  fill.addColorStop(0,space?'#59498e':'#21758f')
  fill.addColorStop(1,space?'#201d50':'#0f2946')
  ctx.fillStyle=fill
  ctx.strokeStyle='#0d1f49'
  ctx.lineWidth=1.2
  ctx.beginPath()
  ctx.roundRect(1,6,w-2,h-5,[2,2,7,7])
  ctx.fill()
  ctx.stroke()
  if(space){
    for(const x of [8,w-13]){
      ctx.fillStyle='#211f46'
      ctx.fillRect(x,8,6,11)
      ctx.fillStyle='#87faff'
      ctx.fillRect(x,10,6,3)
    }
    ctx.fillStyle='#1b1c3e'
    ctx.fillRect(18,10,w-36,7)
    ctx.fillStyle='#e6c1ff'
    ctx.fillRect(20,12,w-40,2)
  } else {
    ctx.strokeStyle='#4cc7c8'
    ctx.lineWidth=1.5
    ctx.beginPath()
    for(let x=3;x<w-4;x++)ctx.lineTo(x,11+Math.sin(x*.32+s.uid)*1.75)
    ctx.stroke()
    for(let i=0;i<4;i++){
      const x=7+(i*21+s.uid*7)%(w-14)
      ctx.fillStyle=i%2?'#ffabb2':'#ffc17e'
      ctx.beginPath()
      ctx.ellipse(x,0,1.7,3+i%2,i%2?.6:-.63,0,Math.PI*2)
      ctx.fill()
    }
  }
}

// Only the active level is materialized. Each unique shape, animation pose
// and platform variant is painted once, regardless of how long the map is.
function levelSheet(frame:WorldFrame,scale:number,pixel:PixelPainter,templates:Sprite[],width:number,coinArt?:CoinArt,artwork?:LoadedArtwork) {
  const sheet=document.createElement('canvas')
  const customCoin=coinPainter(coinArt)
  sheet.width=800*scale
  sheet.height=880*scale
  const ctx=sheet.getContext('2d')!
  ctx.scale(scale,scale)
  ctx.imageSmoothingEnabled=scale>1
  const {theme,background}=frame
  ctx.save()
  ctx.beginPath()
  ctx.rect(0,0,800,480)
  ctx.clip()
  if(scale>1)paintSmoothScenery(ctx,theme,background)
  else ctx.drawImage(backdrop(theme,background),0,0,800,480)
  if(artwork)drawScenery(ctx,artwork,800,480)
  ctx.restore()
  const stamps:{region:Region;paint:()=>void}[]=[]
  function place(w:number,h:number,paint:()=>void):Region {
    const region={x:0,y:0,w,h}
    stamps.push({region,paint})
    return region
  }
  const light=place(20,20,()=>{
    const glow=ctx.createRadialGradient(10,10,0,10,10,10)
    glow.addColorStop(0,'#ffffe5')
    glow.addColorStop(.2,theme==='garden'?'#f1ff92bf':'#93f8ffbf')
    glow.addColorStop(1,'#cdffff00')
    ctx.fillStyle=glow
    ctx.fillRect(0,0,20,20)
  })
  const byKey=new Map<string,Region[]>(),poses=new Map<string,Region[]>()
  const roles=new Map<string,ReturnType<typeof encounterRole>>()
  const powers=new Map<string,PowerRole>()
  const region=frame.variables.region
  const campaign=region>=1 && region<=3
  for(const sprite of templates) {
    const {w,h,shape,uid,color,id}=sprite
    const role=campaign?encounterRole(sprite):undefined
    const power=campaign?powerRole(sprite):undefined
    if(power)powers.set(id,power)
    if(role)roles.set(id,role)
    const flag=id==='flag1'||id==='flag2'
    const slot=artwork && spriteSlot(sprite)
    const key=[shape,w,h,color,shape==='bar'&&!role?uid%3:0,flag,id==='hero',id==='goal',role,power,slot].join('/')
    const cached=byKey.get(key)
    if(cached){poses.set(id,cached);continue}
    const walk=id==='hero' && shape==='hero' && scale>1
    const count=slot==='hero' && artwork?.hero?4:power==='boomerang'?8:role==='boss'?5:role==='lift'?3:role?4:flag?2:walk?12:scale>1 && ((shape==='coin' && !customCoin)||id==='goal')?4:1
    const inset=padding(sprite)
    const tile=Array.from({length:count},(_,i)=>place(w+2*inset,h+2*inset,()=>{
      const s={...sprite,x:w/2+inset,y:h/2+inset,vx:i>=4?6:0,vy:i===2?-9:i===3?8:0}
      if(artwork && paintArtwork(ctx,artwork,s,i)){
        if(role==='lift')encounterArt(ctx,s,role,region,i,scale>1)
        return
      }
      if(power)powerArt(ctx,s,power,i,scale>1)
      else if(role){
        if(role==='lift'){
          ctx.save()
          if(scale===1)pixel(ctx,s)
          else ledge(ctx,s,theme)
          ctx.restore()
        }
        encounterArt(ctx,s,role,region,i,scale>1)
      } else if(flag)banner(ctx,s,i===1)
      else if(shape==='coin' && customCoin)customCoin(ctx,s)
      else if(scale===1)pixel(ctx,s)
      else if(shape==='bar')ledge(ctx,s,theme)
      else paintSmoothSprite(ctx,s,theme,walk && i>=4 ? (i-4)*Math.PI/1.92 : i*8)
    }))
    byKey.set(key,tile)
    poses.set(id,tile)
  }
  const v=campaign?frame.variables:{}
  const shield=roles.has('boss') || 'ward' in v?place(64,64,()=>shieldArt(ctx)):undefined
  const charge=roles.has('boss')?place(48,48,()=>chargeArt(ctx)):undefined
  // Guides are scenery. No new collision object or changes to simulation IDs.
  const anchor='quest' in v && 'mission' in v?guidePosition(templates,width):undefined
  const guide=anchor && {
    ...anchor,
    idle:place(48,48,()=>guideArt(ctx,region,24,24,48,scale>1)),
    blink:place(48,48,()=>guideArt(ctx,region,24,24,48,scale>1,true)),
    markers:(['new','active','ready'] as const).map(status=>place(32,32,()=>guideMarker(ctx,16,16,status))),
  }
  // A restored frame may already have consumed both collectibles. Use the
  // ability counters to preserve the overlays in those saves.
  function effect(name:Parameters<typeof powerEffect>[1],w:number,h=w){
    return place(w,h,()=>powerEffect(ctx,name,w/2,h/2,w,h))
  }
  const effects={
    guard:'ward' in v?effect('guard',66):undefined,
    orbit:'magnet' in v?effect('orbit',72):undefined,
    spark:'magnet' in v?effect('spark',20):undefined,
    dash:'burst' in v?effect('dash',88,32):undefined,
    leap:'leap' in v?effect('leap',72,36):undefined,
    blaster:powers.has('shot')?effect('blaster',24,18):undefined,
    blade:powers.has('boomerang')?effect('blade',20):undefined,
  }
  let x=2,y=482,row=0
  // Pack tall guardians before small effects to minimize wasted row space.
  stamps.sort((a,b)=>b.region.h-a.region.h)
  for(const {region:r} of stamps){
    if(x+r.w+2>800){x=2;y+=row+2;row=0}
    r.x=x
    r.y=y
    row=Math.max(row,r.h)
    x+=r.w+2
  }
  // Campaign poses fit at full resolution. A custom map with many large
  // templates uses bounded cells instead of growing a texture without limit.
  const compact=y+row>880 || stamps.some(s=>s.region.w>796)
  const columns=Math.ceil(Math.sqrt(stamps.length*2))
  const cellW=Math.floor(800/columns),cellH=Math.floor(398/Math.ceil(stamps.length/columns))
  for(const [i,{region,paint}] of stamps.entries()){
    const {w,h}=region
    if(compact){
      region.x=2+i%columns*cellW
      region.y=482+Math.floor(i/columns)*cellH
      region.w=Math.min(w,cellW-2)
      region.h=Math.min(h,cellH-2)
    }
    ctx.save()
    ctx.translate(region.x,region.y)
    ctx.scale(region.w/w,region.h/h)
    ctx.beginPath()
    ctx.rect(0,0,w,h)
    ctx.clip()
    paint()
    ctx.restore()
  }
  return {sheet,light,poses,roles,powers,effects,shield,charge,guide}
}

export function scrollRenderer(canvas:HTMLCanvasElement,first:WorldFrame,size:MapSize,smooth:boolean,pixel:PixelPainter,types?:WorldSpec['objects'],coinArt?:CoinArt,artwork?:LoadedArtwork) {
  const scale=smooth?2:1
  // Bound backing pixels by viewport size, never by the dimensions of a map.
  canvas.width=800*scale
  canvas.height=480*scale
  canvas.style.imageRendering=smooth || artwork?'auto':'pixelated'
  // Standalone maps may spawn actors whose template was absent at tick 0.
  const templates=types?.map((s,uid)=>({...s,uid}))??first.objects
  const {sheet,light,poses,roles,powers,effects,shield,charge,guide}=levelSheet(first,scale,pixel,templates,size.mapWidth??800,coinArt,artwork)
  const batch=spriteBatch(canvas,sheet,scale)
  const maxX=(size.mapWidth??800)-800,maxY=(size.mapHeight??480)-480
  let camera:ReturnType<typeof followCamera>|undefined
  let lastTick=0,lastHero:Sprite|undefined,lives=first.variables.lives
  let left=(player(first.objects)?.x??0)>maxX+400
  let previous=first
  const sparks:{x:number;y:number;start:number}[]=[]
  function render(frame:WorldFrame,objects:Sprite[],tick:number) {
    const hero=player(objects)
    const v=frame.variables
    const respawn=frame.variables.lives!==lives
    const dx=hero && lastHero && !respawn ? hero.x-lastHero.x : 0
    if(v.region && (v.facing===1 || v.facing===-1))left=v.facing<0
    else if(dx)left=dx<0
    camera=followCamera(size,hero,respawn?undefined:camera,tick-lastTick)
    lastHero=hero
    lastTick=tick
    lives=frame.variables.lives
    const cx=smooth?camera.x:Math.round(camera.x),cy=smooth?camera.y:Math.round(camera.y)
    if(navigator.webdriver){
      canvas.dataset.cameraX=String(Math.round(cx))
      canvas.dataset.cameraY=String(Math.round(cy))
    }
    // Distant scenery drifts more slowly than ambient lights and platforms.
    batch.draw(sky,maxX?-80*cx/maxX:0,maxY?-18*cy/maxY:0,maxX?880:800,maxY?528:480)
    for(let i=0;i<26;i++){
      const x=((i*157+29-cx*.24+1680)%840)-20+9*Math.sin(i+tick*.025)
      const y=((i*53-cy*.2+520)%520)-20+12*Math.cos(i+tick*.02)
      const d=8+4*Math.sin(i+tick*.07)
      batch.draw(light,x,y,d,d)
    }
    if(guide && Math.abs(guide.x-cx-400)<440 && Math.abs(guide.y-cy-240)<300){
      const u=guide.x-cx,bob=Math.sin(tick*.11)
      const y=guide.y-cy+(smooth?bob*3:Math.round(bob*3))
      batch.draw(tick%94>90?guide.blink:guide.idle,u-24,y-24,48,48,guide.flip)
      if(v.quest!==2){
        const state=v.quest===0?0:v.questDone?2:1
        const bounce=state===1?0:Math.round(3*Math.cos(tick*.19))
        batch.draw(guide.markers[state],u-16,y-54+bounce,32,32)
        for(const side of [-1,1]){
          const d=9+5*Math.cos(tick*.15+side*1.5)
          batch.draw(light,u+side*20-d/2,y-d/2+17*Math.sin(side+tick*.08),d,d)
        }
      }
    }
    const hx=(hero?.x??0)-cx,hy=(hero?.y??0)-cy
    if(hero && effects.dash && v.burst>0){
      const width=46+Math.min(4,5-v.burst)*11
      batch.draw(effects.dash,left?hx+6:hx-6-width,hy-14,width,32,left)
    }
    if(hero && effects.leap && v.leap>0){
      const d=76-v.leap*2
      batch.draw(effects.leap,hx-d/2,hy+24-v.leap*2,d,v.leap*3+10)
    }
    if(hero && effects.orbit && effects.spark && v.magnet>0){
      const d=74+4*Math.sin(tick*.26)
      if(v.magnet>30 || tick%6<4)batch.draw(effects.orbit,hx-d/2,hy-d/2,d,d)
      for(let i=0;i<6;i++){
        const t=(tick*.046+i*.33)%1,a=tick*.035+i*2.4,r=114-81*t
        const size=3+10*Math.sin(t*Math.PI)
        batch.draw(effects.spark,hx+Math.cos(a)*r-size/2,hy+Math.sin(a)*r-size/2,size,size)
      }
    }
    const flying=effects.blade && objects.some(o=>o.id==='boomerang' && o.x!==-200)
    const attacking=!!artwork?.hero && (v.firing>8 || !!flying || shotActive(objects))
    for(const s of objects) {
      if(!inView(s,camera))continue
      const images=poses.get(s.id)
      if(!images)continue
      let index=0,flip=s===hero&&left
      const role=roles.get(s.id)
      const power=powers.get(s.id)
      const pickup=power==='ward'||power==='magnet'
      if(power==='boomerang')index=Math.floor(tick)%8
      else if(power==='shot')flip=s.vx<0
      else if(role==='boss'){
        const {flash,battle,bossHp}=frame.variables
        const pace=battle ? (bossHp===1?3:5) : 8
        index=flash>=7 || flash===2?4:Math.floor(tick/pace)%4
        flip=!!hero && hero.x<s.x
      } else if(role){
        if(role==='wave' && !frame.variables.battle)continue
        index=Math.floor(tick/(role==='wave'?2:4)+s.uid)%images.length
        flip=s.vx<0
      } else if(artwork?.hero && spriteSlot(s)==='hero'){
        index=heroPose(tick,dx||s.vx,s.vy,attacking)
        flip=s===hero?left:s.vx<0
      } else if(images.length===12){
        if(s.vy<0)index=2
        else if(s.vy>2)index=3
        else if(dx)index=4+Math.floor(tick*.61)%8
        else index=Math.floor(tick/16)%2
      } else if(images.length===2)index=Number(frame.variables.checkpoint>=Number(s.id.slice(4)))
      else if(images.length===4)index=Math.floor(tick/8+s.uid)%4
      if(artwork?.enemy && spriteSlot(s)==='enemy')flip=s.vx<0
      const image=images[index]
      const w=s.w+2*padding(s),h=s.h+2*padding(s)
      const x=s.x-cx-w/2,y=s.y-cy-h/2+(pickup?2.4*Math.sin(tick*.18+s.uid):0)
      batch.draw(image,smooth?x:Math.round(x),smooth?y:Math.round(y),w,h,flip)
      if(pickup){
        const a=tick*.1+s.uid,d=9+4*Math.sin(tick*.27)
        batch.draw(light,s.x-cx+Math.cos(a)*18-d/2,s.y-cy+Math.sin(a)*18-d/2,d,d)
      }
      if(role==='boss' && charge && frame.variables.warning>0){
        // Buildup leads the wave on the same side as the projectile.
        const d=44-1.8*frame.variables.warning+3*Math.sin(tick*.85)
        batch.draw(charge,s.x-cx+(flip?-1:1)*s.w*.36-d/2,s.y-cy+s.h*.27-d/2,d,d)
      }
      if(s!==hero)continue
      const dir=left?-1:1
      if(effects.blaster){
        const recoil=Math.max(0,v.firing-11)
        batch.draw(effects.blaster,hx+dir*(15-recoil)-11,hy-5-recoil*2,22,15,left)
        if(recoil)batch.draw(light,hx+dir*24-10,hy-13,20,20)
      }else if(effects.blade && !flying){
        batch.draw(effects.blade,hx+dir*13-9,hy-5,18,18,left)
      }
      if(effects.guard && v.ward){
        const d=66+2*Math.sin(tick*.25)
        batch.draw(effects.guard,hx-d/2,hy-d/2,d,d)
      }else if(shield && v.shield>0){
        const d=63+4*Math.sin(tick*.35)
        batch.draw(shield,hx-d/2,hy-d/2,d,d)
      }
    }
    // Only an actual pickup triggers feedback. Leaving the viewport cannot
    // spawn particles. Never compare all pairs of sprites every render frame.
    if(previous!==frame && frame.objects.length<previous.objects.length) {
      const present=new Set(frame.objects.map(s=>s.uid))
      for(const s of previous.objects){
        const role=roles.get(s.id)
        if((s.shape==='coin' || role==='foe' || role==='boss' || powers.has(s.id)) && !present.has(s.uid) && sparks.length<8)
          sparks.push({x:s.x,y:s.y,start:tick})
      }
    }
    previous=frame
    for(let i=sparks.length-1;i>=0;i--){
      const p=sparks[i],age=(tick-p.start)/13
      if(age>=1){sparks.splice(i,1);continue}
      const d=14*(1-age)
      for(let n=0;n<8;n++)batch.draw(light,p.x-cx+Math.cos(n*.785)*29*age-d/2,
        p.y-cy+(Math.sin(n*.785)*29-14)*age-d/2,d,d)
    }
    batch.flush()
  }
  return {render,dispose:batch.dispose}
}
