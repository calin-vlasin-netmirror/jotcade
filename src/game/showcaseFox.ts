import type * as Phaser from 'phaser'
import { START_X, type Run } from './engine'

type Ctx = CanvasRenderingContext2D
type Paint = CanvasGradient | string

// Each runner has an individual coat, backlight and silk scarf. All five
// share the same skeleton, so the visible footfall matches the same course.
type Colors = {
  light: string; fur: string; shade: string; paw: string; edge: string
  silk: string; fold: string; trim: string; eye: string
}
const sunset: Colors = {
  light:'#ffdb65', fur:'#ff751f', shade:'#bc3032', paw:'#452039', edge:'#fff9be',
  silk:'#18e9e8', fold:'#0755ae', trim:'#affffd', eye:'#53f2ec',
}
const colors: Colors[] = [
  {...sunset,light:'#ffce68',fur:'#ff862a',shade:'#a53821',paw:'#412641',
    silk:'#40c6ff',fold:'#2747b8',trim:'#eeffff'},
  {light:'#877aab',fur:'#39334f',shade:'#211a33',paw:'#1e192e',edge:'#ffc2be',
    silk:'#76f4ff',fold:'#2063bd',trim:'#edffff',eye:'#ffbb44'},
  {light:'#fffefd',fur:'#ded9ff',shade:'#7872c1',paw:'#7366b5',edge:'#94f4ff',
    silk:'#ffdf72',fold:'#ce4c29',trim:'#fffad8',eye:'#24cee4'},
  {light:'#ffb539',fur:'#f44c1b',shade:'#a11a31',paw:'#4b1128',edge:'#fffbaa',
    silk:'#fd2655',fold:'#881239',trim:'#ffdb6c',eye:'#ffd12c'},
]
const ink='#281328'
const TAU=Math.PI*2

function wash(ctx:Ctx,y0:number,y1:number,...stops:string[]) {
  const fill=ctx.createLinearGradient(0,y0,0,y1)
  stops.forEach((color,i)=>fill.addColorStop(i/(stops.length-1),color))
  return fill
}
function path(ctx:Ctx,shape:string,paint:Paint,width=0,line=ink) {
  const p=new Path2D(shape)
  if(width){
    ctx.strokeStyle=line
    ctx.lineWidth=width
    ctx.stroke(p)
  }
  ctx.fillStyle=paint
  ctx.fill(p)
}
function oval(ctx:Ctx,x:number,y:number,rx:number,ry:number,fill:Paint) {
  ctx.beginPath()
  ctx.ellipse(x,y,rx,ry,0,0,TAU)
  ctx.fillStyle=fill
  ctx.fill()
}
function shine(ctx:Ctx,x:number,y:number,w:number,h:number,tint:string) {
  ctx.save()
  ctx.translate(x,y)
  ctx.scale(w,h)
  path(ctx,'M0 -1 Q.09 -.09 1 0 Q.09 .09 0 1 Q-.09 .09 -1 0 Q-.09 -.09 0 -1Z',tint)
  ctx.restore()
}

// Local coordinates are measured from the shoulder or hip. The paws
// travel backwards at roof speed on contact and tuck on the return stroke.
function leg(ctx:Ctx,p:Colors,rear:boolean,far:boolean,phase:number,air:number|undefined,bob:number) {
  const side=rear?-1:1
  const swing=Math.cos(phase)
  const airborne=air!==undefined
  const step=airborne ? side*(far?5:24) - 7*air : swing*(far?16:18)+side*4
  const lift=airborne ? (far?14:7) - side*air*6 : Math.max(0,-Math.sin(phase))*13
  const toeY=24-bob-lift-(far?2:0)
  const jointX=step*.4-side*(5+lift*.24)
  const jointY=toeY*.5+3
  const ankleX=step-(rear?6:2),ankleY=toeY-4
  ctx.save()
  ctx.translate((rear?-17:14)+(far?4:0),-25)
  const tone=far?p.shade:p.fur
  const sock=far?'#321d3c':p.paw
  path(ctx,`M-8 -3 Q-11 4 ${jointX-4} ${jointY}
    L${ankleX-3} ${ankleY} Q${step-6} ${toeY+1} ${step-2} ${toeY}
    L${step+4} ${toeY} Q${step+7} ${toeY-3} ${step+2} ${toeY-5}
    L${ankleX+3} ${ankleY-2} L${jointX+5} ${jointY}
    Q10 6 7 -4 Z`,wash(ctx,1,Math.max(4,toeY-5),tone,sock,sock),3)
  path(ctx,`M${step-1} ${toeY-5} q5 -1 6 3 l-5 -1Z`,far?p.shade:'#ffe8d175')
  if(!far)path(ctx,'M-8 -5 Q-3 -9 6 -5 L7 -2 L-3 -3 L0 -1 L-8 -2Z',p.fur)
  ctx.restore()
}

function tail(ctx:Ctx,p:Colors,angle:number) {
  ctx.save()
  ctx.translate(-20,-29)
  ctx.rotate(angle)
  path(ctx,'M4 -5 C-21 2 -21 -34 -62 -21 Q-56 -21 -51 -16 L-57 -16 C-45 -12 -47 2 -30 7 L-35 9 Q-17 15 4 4Z',
    wash(ctx,-23,9,p.light,p.fur,p.shade),4)
  path(ctx,'M-62 -21 Q-56 -21 -51 -16 L-57 -16 Q-49 -13 -45 -4 L-43 -10 L-36 -1 L-37 -12 L-30 -9 C-33 -15 -37 -19 -41 -21Z',
    wash(ctx,-20,-3,'#fffdf1','#fbc49f'))
  path(ctx,'M-62 -21 Q-38 -32 -19 -11 Q-36 -24 -47 -21Z',p.edge)
  path(ctx,'M-46 -7 Q-27 9 -3 2 Q-15 12 -34 9 L-30 7 Q-42 3 -46 -7','#6e173249')
  path(ctx,'M-34 -10 L-25 -2 L-26 -6 L-15 1 Q-31 -4 -34 -10',p.light)
  ctx.restore()
}

function ribbons(ctx:Ctx,p:Colors,wave:number) {
  ctx.save()
  ctx.translate(13,-38)
  ctx.rotate(.13+wave*.1)
  path(ctx,`M1 2 C-21 2 -18 -16 -34 ${-10+wave*4} Q-43 ${wave*6-9} -49 ${wave*6-12}
    C-27 ${wave*3-13} -29 -25 -13 -12 L4 -4Z`,p.fold,2.4)
  path(ctx,`M4 -2 C-17 -2 -20 ${-30-wave*4} -54 ${-14-wave*7} L-47 ${-12-wave*7} L-52 ${-8-wave*7}
    C-25 ${-22-wave*2} -19 9 3 5Z`,wash(ctx,-21,4,p.trim,p.silk,p.fold),2.7)
  path(ctx,`M-54 ${-14-wave*7} Q-30 ${-28-wave*6} -15 -12 Q-30 ${-23-wave*6} -48 ${-12-wave*7}Z`,p.trim)
  ctx.restore()
}

function face(ctx:Ctx,p:Colors,air:number) {
  ctx.save()
  ctx.translate(24,-39)
  ctx.rotate(air*.12)
  // Far ear, cheek tufts, snout and a dark ear tip in profile.
  path(ctx,'M-1 -11 Q4 -22 11 -28 Q15 -15 11 -6Z',p.paw,3)
  path(ctx,'M4 -13 L10 -23 L10 -12Z','#ffaf81')
  path(ctx,'M-8 -15 Q8 -19 16 -9 L22 -3 L30 -2 Q28 9 17 10 Q8 16 -9 13 L-6 10 L-20 8 L-15 4 L-22 0 L-16 -2Z',
    wash(ctx,-16,12,p.light,p.fur,p.shade),3.8)
  path(ctx,'M-11 -4 Q-18 -10 -23 -29 Q-10 -28 2 -13 L-2 -10Z',
    wash(ctx,-26,-6,ink,p.paw,p.fur),3.8)
  path(ctx,'M-18 -24 Q-10 -21 -5 -12 L-11 -15 L-11 -10 Q-16 -14 -18 -24',
    wash(ctx,-24,-10,'#ff977e','#fff2c8'))
  path(ctx,'M-24 -30 Q-13 -30 -5 -21 L-17 -26 Q-15 -18 -11 -16 Q-18 -16 -24 -30',p.edge)
  path(ctx,'M-6 -15 Q9 -20 16 -9 L6 -13 L9 -10Z',p.edge)
  path(ctx,'M-18 5 L-6 4 L-10 0 Q0 5 9 4 Q18 0 29 -2 Q28 7 18 9 Q3 16 -10 11 L-4 8Z',
    wash(ctx,0,12,'#fffff5','#ffe4ba'))
  path(ctx,'M13 5 Q22 7 28 1 Q21 9 13 5',ink)
  path(ctx,'M24 -2 Q27 -5 32 -3 Q34 0 28 3Z',ink,1)
  oval(ctx,29,-2,1.6,.8,'#dfbccb')
  path(ctx,'M-1 -9 Q5 -11 11 -4 L7 -5Z',p.paw)
  path(ctx,'M0 -7 Q9 -4 15 -3 Q9 6 3 -2Z',ink,1.4)
  oval(ctx,9,-1.9,3.25,3.45,p.eye)
  oval(ctx,10,-2.7,2.35,2.6,ink)
  oval(ctx,8.7,-4,1.35,1.15,'white')
  path(ctx,'M-2 -5 L2 -2 L-6 -2Z',p.light)
  ctx.restore()
}

function drawFox(ctx:Ctx,p:Colors,phase:number,air?:number) {
  const flying=air!==undefined
  const bob=flying?0:Math.cos(phase*2)*-1.8
  const wave=Math.sin(phase)
  ctx.translate(0,bob)
  if(flying){
    ctx.translate(0,-30)
    ctx.rotate(.24*air)
    ctx.translate(0,30)
  }
  leg(ctx,p,true,true,phase-.95,air,bob)
  leg(ctx,p,false,true,phase+2.13,air,bob)
  tail(ctx,p,.05+wave*.19)
  path(ctx,'M-30 -29 Q-28 -40 -12 -39 Q4 -37 13 -42 L26 -31 Q19 -12 8 -17 Q0 -21 -10 -17 Q-30 -13 -30 -29Z',
    wash(ctx,-39,-18,p.light,p.fur,p.shade),4)
  path(ctx,'M-27 -33 Q-25 -41 -10 -39 L0 -38 L-6 -37 Q-22 -38 -27 -33',p.edge)
  path(ctx,'M-12 -25 Q6 -22 15 -31 L24 -26 L16 -15 L17 -19 Q11 -13 0 -17 L6 -19Z','#ffebd4')
  leg(ctx,p,true,false,phase,air,bob)
  leg(ctx,p,false,false,phase+Math.PI,air,bob)
  path(ctx,'M-23 -33 Q-16 -35 -10 -28 L-17 -30 L-16 -27Z',p.light)
  ribbons(ctx,p,wave)
  path(ctx,'M7 -42 Q10 -28 27 -29 L29 -24 Q12 -18 4 -37Z',wash(ctx,-38,-25,p.trim,p.silk,p.fold),2)
  path(ctx,'M7 -33 Q16 -25 28 -26 Q14 -22 7 -33',p.trim)
  oval(ctx,21,-22,3.5,3.5,ink)
  oval(ctx,21,-22,2.8,2.8,'#ffbd30')
  oval(ctx,20,-23,1.2,1.2,'#fffbd4')
  face(ctx,p,air??0)
}

function halo(ctx:Ctx,r:number,core:string,edge:string) {
  const g=ctx.createRadialGradient(0,0,r*.15,0,0,r)
  g.addColorStop(0,core);g.addColorStop(1,edge)
  oval(ctx,0,0,r,r,g)
}
function drawCoin(ctx:Ctx,t:number) {
  const scale=.12+.86*Math.abs(Math.cos(t))
  const edge=1+Math.abs(Math.sin(t))*3
  halo(ctx,33,'#ffdd4e95','#ff842000')
  ctx.save()
  const width=14*scale
  oval(ctx,0,0,width+edge+1.9,18,'#4a2030')
  oval(ctx,0,0,width+edge,16.6,wash(ctx,-17,16,'#fffce0','#ffa512','#c75a06','#ffdb30','#9b4219'))
  ctx.translate(Math.sin(2*t)*1.5,-.4)
  ctx.scale(scale,1)
  oval(ctx,0,0,14.1,15.9,wash(ctx,-15,15,'#fffdeb','#ffdd28','#ffba01','#fff799'))
  oval(ctx,0,.15,11.1,12.6,'#fffabd')
  oval(ctx,0,-.65,11.1,12.6,wash(ctx,-14,13,'#802607','#f28203','#ffbd07'))
  oval(ctx,0,.4,9.7,11.2,wash(ctx,-11,11,'#ed6100','#ffe22b'))
  path(ctx,'M0 -10 L3 -3 L8 0 L3 3 L0 10 L-3 3 L-8 0 L-3 -3Z','#fffda0',1.8,'#b95700')
  path(ctx,'M0 -10 L3 -3 L8 0 L0 0Z M-8 0 L0 0 L0 10 L-3 3Z','#fff')
  ctx.restore()
  const flash=Math.max(.1,Math.cos(2*t+.6))
  shine(ctx,-width*.65,-11,flash*7,flash*10,'#fff')
}

function drawBurst(ctx:Ctx,age:number) {
  const radius=1-(1-age)**2
  ctx.translate(0,-age*24)
  ctx.globalAlpha=1-age
  halo(ctx,24+20*age,'#ffeb90d8','#ffba1700')
  ctx.lineWidth=2*(1-age)
  ctx.strokeStyle='#fffeb9'
  ctx.beginPath()
  ctx.arc(0,0,8+28*radius,0,TAU)
  ctx.stroke()
  for(let i=0;i<9;i++) {
    const a=i*TAU/9+.2
    const r=(11+radius*(i%2?27:40))
    const x=r*Math.cos(a),y=r*Math.sin(a)
    const size=(i%2?6:9)*(1-.7*age)
    shine(ctx,x,y,size*.78,size,i%2?'#ffba00':'#fff9a7')
    shine(ctx,x,y,size*.36,size*.7,'white')
  }
}

const runFrames=18,flightFrames=11,coinFrames=20,burstFrames=16
const fw=176,fh=110,anchorX=100,anchorY=96
const actor='showcase-fox',gold='showcase-coin',spark='showcase-burst'

// Pre-render once. At 2x the ink and small accents stay smooth when drawn
// on the logical 960px playfield. Bursts use native resolution.
function atlas(scene:Phaser.Scene,key:string,w:number,h:number,columns:number,count:number,
    scale:number,draw:(ctx:Ctx,frame:number)=>void) {
  const cellW=w*scale,cellH=h*scale
  const texture=scene.textures.createCanvas(key,columns*cellW,Math.ceil(count/columns)*cellH)!
  const ctx=texture.getContext()
  for(let i=0;i<count;i++) {
    const x=(i%columns)*cellW,y=Math.floor(i/columns)*cellH
    ctx.save()
    ctx.translate(x,y)
    ctx.scale(scale,scale)
    ctx.lineJoin='round'
    ctx.beginPath()
    ctx.rect(0,0,w,h)
    ctx.clip()
    draw(ctx,i)
    ctx.restore()
    texture.add(i,0,x,y,cellW,cellH)
  }
  texture.refresh()
}

export function createShowcaseCast(scene:Phaser.Scene,run:Run,reduced:boolean,art?:number) {
  const p=colors[art??-1]??sunset
  atlas(scene,actor,fw,fh,5,runFrames+flightFrames,2,(ctx,i)=>{
    ctx.translate(anchorX,anchorY)
    if(i<runFrames)drawFox(ctx,p,i*TAU/runFrames)
    else {
      const t=(i-runFrames)/(flightFrames-1)
      drawFox(ctx,p,t*TAU,t*2-1)
    }
  })
  const turns=reduced?1:coinFrames
  atlas(scene,gold,68,68,Math.min(turns,5),turns,2,(ctx,i)=>{
    ctx.translate(34,34)
    drawCoin(ctx,i*Math.PI/turns)
  })
  if(!reduced)atlas(scene,spark,120,132,4,burstFrames,1,(ctx,i)=>{
    ctx.translate(60,78)
    drawBurst(ctx,i/burstFrames)
  })
  const shadow=scene.add.ellipse(0,0,76,10,0x190a20,.58)
  const items:Phaser.GameObjects.Image[]=[]
  const bursts:{image:Phaser.GameObjects.Image;start:number}[]=[]
  const fox=scene.add.image(run.x,run.y,actor,0).setOrigin(anchorX/fw,anchorY/fh).setScale(.5)
  // Restored games already contain collected coins. Emit only fresh pickups.
  const seen=run.coins.map(c=>c.collected)
  return ()=>{
    const leap=Math.round(Math.max(0,Math.min(1,(run.vy+612)/1248))*(flightFrames-1))
    const stride=(runFrames/2+Math.floor((run.x-START_X)*runFrames/96))%runFrames
    fox.setPosition(run.x,run.y).setFrame(run.grounded?stride:runFrames+leap)
    shadow.setVisible(run.grounded).setPosition(run.x-1,run.y+2)
    const scroll=run.x-START_X
    let count=0
    for(let i=Math.max(0,run.nextCoin-1);i<run.coins.length;i++) {
      const coin=run.coins[i]
      if(coin.x-scroll>994)break
      if(coin.collected){
        if(!reduced&&!seen[i]) {
          seen[i]=true
          let burst=bursts.find(b=>run.tick-b.start>=burstFrames)
          if(!burst){
            burst={image:scene.add.image(0,0,spark,0).setOrigin(.5,78/132).setBelow(fox),start:run.tick}
            bursts.push(burst)
          }
          burst.start=run.tick
          burst.image.setPosition(coin.x,coin.y)
        }
        continue
      }
      const spin=Math.floor((run.tick+i*5)/2)%turns
      const bob=reduced?0:Math.sin(run.tick*.11+i*.7)*1.5
      if(!items[count])items.push(scene.add.image(0,0,gold,0).setScale(.5).setBelow(fox))
      items[count++].setVisible(true).setFrame(spin).setPosition(coin.x,coin.y+bob)
    }
    for(let i=count;i<items.length;i++)items[i].setVisible(false)
    for(const b of bursts){
      const frame=run.tick-b.start
      b.image.setVisible(frame<burstFrames)
      if(frame<burstFrames)b.image.setFrame(frame)
    }
  }
}
