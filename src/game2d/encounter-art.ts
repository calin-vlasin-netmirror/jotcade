import type { Sprite } from './rules'
import { Brush } from './smooth-sprites'

type Context=CanvasRenderingContext2D
type Role='foe'|'boss'|'wave'|'lift'
const ink='#201736',light='#fffdea'
const themes=['garden','ocean','space'] as const

export function encounterRole(s:Sprite):Role|undefined {
  if(s.shape==='drone' && /^foe\d+$/.test(s.id))return 'foe'
  if(s.shape==='drone' && s.id==='boss')return 'boss'
  if(s.shape==='bolt' && s.id==='wave')return 'wave'
  if(s.shape==='bar' && /^lift\d+$/.test(s.id))return 'lift'
}

// Both patrols and guardians use the same landing cue. Keep its top at
// the actual contact plane while the arms, eyes and feet animate below.
function target(b:Brush,small:boolean) {
  b.fill('M17 14 L24 2 H76 L83 14 L73 22 H27 Z',
    b.grad(0,3,0,22,'#fff79f','#ffbb22','#eb5829'),ink,small?6:3)
  b.line('M29 6 H71',light,3)
  if(!small){
    b.fill('M36 5 H64 L50 20Z',ink)
    b.line('M43 8 L50 14 L57 8',light,4)
    b.oval(26,13,2.7,2.7,'#fff9b0')
    b.oval(74,13,2.7,2.7,'#fff9b0')
  }
}

function mask(b:Brush,x:number,y:number,glow:string,small=false) {
  const c=b.ctx
  c.save()
  c.translate(x,y)
  if(small)c.scale(1.2,1.45)
  b.fill('M-26 -12 Q-3 -5 24 -12 Q25 18 0 15 Q-25 17 -26 -12Z','#130f2b',ink,3)
  b.fill('M-21 -7 L-3 -1 Q-11 16 -21 -7Z M20 -7 L4 -1 Q13 16 20 -7Z',glow)
  b.line('M-17 -4 L-8 -1 M16 -4 L9 -1',light,3)
  c.restore()
}

function mossback(b:Brush,swing:number) {
  const {ctx:c}=b
  const wood=b.grad(32,21,59,79,'#f7ba65','#a65643','#532c43')
  const leaves=b.grad(0,12,0,46,'#dfff5a','#69bf40','#0b7656')
  for(const x of [30,71])b.oval(x,76,17,8,wood,ink)
  b.fill('M14 37 L21 19 L81 18 L89 40 L83 63 L91 76 L71 70 L53 79 L36 70 L9 75 L19 60Z',wood,ink)
  b.line('M29 49 L31 63 L27 68 M68 39 L72 59 L69 67 M42 57 L45 69 M59 58 L58 71','#703a41',3)
  b.fill('M8 34 Q4 16 22 18 Q24 3 41 11 Q50 2 61 12 Q85 6 82 21 Q99 18 94 37 Q83 42 77 33 Q66 38 57 30 Q42 39 31 31 Q28 44 19 40 Q13 48 8 34Z',leaves,ink)
  for(const x of [16,78]){
    b.oval(x,25,4,6,'#ff7a90',ink,1.5,-.4)
    b.oval(x+6,23,3,4,'#ffc79b')
  }
  mask(b,55,47,'#ff8830')
  b.line('M44 62 L50 65 L56 62 L62 65 L68 62','#ffbf61',2.5)
  for(const side of [-1,1]){
    c.save()
    c.translate(50+side*41,56+side*swing*5)
    c.rotate(side*.28)
    b.oval(0,0,12,17,wood,ink)
    b.oval(0,6,11,11,'#dd9159',ink)
    b.oval(0,6,6,6,'#a5513e','#773347',2)
    b.fill('M-11 -9 Q-14 -22 0 -18 Q13 -25 12 -8 Q4 -3 1 -9 Q-7 -3 -11 -9Z',leaves,ink,2)
    c.restore()
  }
}

function tideclaw(b:Brush,swing:number) {
  const {ctx:c}=b
  const coral=b.grad(0,22,0,78,'#ffbb65','#ff534c','#96234c')
  for(const side of [-1,1]){
    c.save()
    c.translate(50,0)
    c.scale(side,1)
    b.fill('M13 51 Q43 53 43 76 L31 67 L29 84 L14 67Z',coral,ink)
    c.restore()
  }
  b.fill('M12 34 L27 15 L70 13 L90 34 L84 62 Q51 92 16 61Z',
    b.grad(0,14,0,80,'#9dfafa','#237dc0','#462879'),ink)
  b.fill('M18 50 Q33 21 56 31 Q79 22 86 51 Q81 70 54 71 Q29 70 18 50Z',coral,ink,2.5)
  mask(b,55,45,'#fcee57')
  b.fill('M42 59 L48 67 L52 60 M58 60 L63 67 L68 58',light)
  for(const side of [-1,1]){
    c.save()
    c.translate(50+side*39,47+side*swing*6)
    c.scale(side,1)
    c.rotate(.23+side*swing*.16)
    b.fill('M-5 13 Q-25 -8 -9 -22 L-1 -7 L8 -27 Q28 3 6 16Z',
      b.grad(-12,-21,9,14,'#ffec91','#ff5746','#ad2362'),ink)
    b.line('M11 -15 Q17 3 8 5','#ffc083',3)
    c.restore()
  }
}

function novaWarden(b:Brush,swing:number) {
  const {ctx:c}=b
  const metal=b.grad(0,13,0,65,'#fff8ff','#bdb5ff','#6451b6','#302b67')
  const core=b.round(51,60,22,light,'#f784ff','#7823fa')
  for(const x of [29,71]){
    b.oval(x,70,12,14+swing*3,core,ink,2)
    b.oval(x,70,5,11+swing*2,light)
  }
  b.fill('M20 19 L48 8 L80 15 L91 37 L77 66 L50 77 L24 68 L7 36Z',metal,ink)
  b.fill('M23 25 L53 31 L80 22 L83 49 L55 61 L23 50Z','#382166',ink)
  mask(b,55,41,'#ff4a97')
  b.fill('M36 62 L51 53 L66 62 L51 78Z',core,ink,3)
  b.sparkle(51,63,9+swing*2)
  for(const side of [-1,1]){
    c.save()
    c.translate(50+side*40,44+side*swing*7)
    c.scale(side,1)
    b.fill('M-9 -9 L10 -28 L14 2 L4 26 L-10 12Z',metal,ink)
    b.fill('M0 -5 L6 -13 L6 6 L1 14Z','#7fffff')
    c.restore()
  }
}

function scout(b:Brush,region:number,swing:number) {
  const tint=['#90de43','#ff624d','#aa86ff'][region-1]
  for(const side of [-1,1]) {
    b.oval(50+side*22+swing*7,74-side*swing*4,16,9,'#ff9a5e',ink,6)
    const x=50+side*40
    b.oval(x,43+side*swing*6,10,14,tint,ink,5,side*.42)
  }
  b.fill('M10 45 Q10 8 50 10 Q91 10 91 45 L78 69 Q49 80 24 69Z',
    b.grad(0,9,0,80,light,tint,tint,'#6a3251'),ink,6)
  mask(b,55,45,'#ffb43b',true)
}

function bolt(b:Brush,swing:number) {
  const {ctx:c}=b
  c.translate(64,43)
  c.scale(1+swing*.07,1-swing*.1)
  b.oval(-10,0,62,53,b.round(-8,0,52,'#ff294fa0','#ff2c5700'))
  b.fill('M-72 -28 L-37 -22 L-48 -38 L6 -31 Q32 -26 32 -1 Q34 32 2 33 L-52 38 L-38 21 L-80 21 L-53 0Z',
    b.grad(0,-31,0,30,'#ff9c36','#ff3558','#b81058'),ink,5)
  b.fill('M-49 -11 L-18 -8 L-24 -21 Q27 -33 21 3 Q20 27 -34 15 L-20 7Z','#ffd13d')
  b.oval(4,-2,13,13,light)
}

export function shieldArt(ctx:Context) {
  const b=new Brush(ctx,'#73faff','ocean')
  b.oval(32,32,28,28,b.round(32,32,28,'#37fafc00','#48f7ff18','#caffff88'),'#6cebff',1.8)
  b.line('M11 19 Q15 10 27 8 M44 56 Q54 52 57 42','#ffffff',2)
  b.sparkle(12,12,8)
  b.sparkle(56,49,6)
}

export function chargeArt(ctx:Context) {
  const b=new Brush(ctx,'#ff3561','space')
  b.oval(24,24,24,24,b.round(24,24,24,'#ffee87','#ff2049','#fd073600'))
  b.oval(24,24,12,12,'#ff3042','#ffbd31',2)
  b.oval(24,24,7,7,'#fff9cb')
  b.sparkle(26,23,14)
}

function liftLights(ctx:Context,s:Sprite,pose:number) {
  ctx.save()
  ctx.translate(s.x,s.y+1)
  const width=Math.min(56,s.w*.82)
  ctx.fillStyle='#101634'
  ctx.beginPath()
  ctx.roundRect(-width/2,-7,width,14,5)
  ctx.fill()
  for(let i=0;i<3;i++){
    const x=(i-1)*width*.24
    ctx.strokeStyle=pose===i?'#fffde6':'#3deae3'
    ctx.lineWidth=pose===i?3.5:2
    ctx.shadowColor='#18ffff'
    ctx.shadowBlur=pose===i?7:0
    ctx.beginPath()
    ctx.moveTo(x-2,-4)
    ctx.lineTo(x+3,0)
    ctx.lineTo(x-2,4)
    ctx.stroke()
  }
  ctx.restore()
}

// Local +x faces the direction of travel. Mirroring happens at draw time,
// so a direction change needs no new texture or shader.
function poseArt(ctx:Context,s:Sprite,role:Role,region:number,pose:number) {
  ctx.save()
  ctx.translate(s.x-s.w/2,s.y-s.h/2)
  ctx.scale(s.w/100,s.h/86)
  ctx.lineCap='round'
  ctx.lineJoin='round'
  const b=new Brush(ctx,s.color,themes[region-1])
  const swing=[0,1,0,-1,0][pose]
  if(role==='wave')bolt(b,swing)
  else {
    ctx.save()
    const squash=pose===4?.84:pose===2?.955:1
    ctx.translate(0,(1-squash)*84)
    ctx.scale(1,squash)
    if(role==='foe')scout(b,region,swing)
    else if(region===1)mossback(b,swing)
    else if(region===2)tideclaw(b,swing)
    else novaWarden(b,swing)
    ctx.restore()
    target(b,role==='foe')
    if(pose===4){
      ctx.globalCompositeOperation='source-atop'
      ctx.fillStyle='#fff7dcbf'
      ctx.fillRect(-10,-4,120,100)
    }
  }
  ctx.restore()
}

export function encounterArt(ctx:Context,s:Sprite,role:Role,region:number,pose:number,smooth:boolean) {
  if(role==='lift'){liftLights(ctx,s,pose);return}
  if(smooth){poseArt(ctx,s,role,region,pose);return}
  // Pixel mode uses a smaller grid and hard alpha edges. This runs only
  // while preparing the atlas, never during play.
  const tile=document.createElement('canvas')
  tile.width=Math.round(s.w/2)+8
  tile.height=Math.round(s.h/2)+8
  const c=tile.getContext('2d',{willReadFrequently:true})!
  poseArt(c,{...s,x:tile.width/2,y:tile.height/2,w:tile.width-8,h:tile.height-8},role,region,pose)
  const image=c.getImageData(0,0,tile.width,tile.height)
  for(let i=3;i<image.data.length;i+=4)image.data[i]=image.data[i]<112?0:255
  c.putImageData(image,0,0)
  ctx.imageSmoothingEnabled=false
  ctx.drawImage(tile,s.x-tile.width,s.y-tile.height,tile.width*2,tile.height*2)
}
