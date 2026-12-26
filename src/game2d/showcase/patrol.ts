import type { Sprite } from '../rules'
import { box, glint, glow, oval, ramp, shape, sprite, turn, type Brush } from './paint'

const dark='#07122b'
function interceptor(c:Brush){
  glow(c,0,4,40,'#1b96eb99')
  const shell=ramp(c,-25,24,'#ddffff','#fff','#bcd8f4','#3c67ab')
  const cyan=ramp(c,-22,12,'#defeff','#51fbff','#00aee7','#0065ad')
  for(const side of [-1,1]){
    c.save()
    c.scale(side,1)
    // Swept wing, tip light, engine nacelle and exhaust nozzle.
    shape(c,'M5 -10 L22 7 L27 2 L31 20 L16 15 L8 20 L5 12 Z',shell,dark,2.4)
    shape(c,'M7 -3 L29 17 L21 14 L6 6Z','#1b49ac')
    shape(c,'M14 2 L23 10 L24 13 L14 7Z','#32e4fc')
    shape(c,'M25 0 L27 -6 L30 12 L27 14Z',cyan,dark,1.3)
    oval(c,27,-3,1,2,'white')
    box(c,7,16,10,8,2,'#112e59',dark,2)
    box(c,8,21,8,3,1,'#74ffff')
    shape(c,'M6 -6 L11 -16 L16 -5 L18 18 L7 18Z',shell,dark,2)
    shape(c,'M11 -12 L14 -2 L14 14 L10 14Z','#2096da')
    box(c,9,3,6,10,2,'#0c305d')
    for(let j=5;j<=11;j+=3)box(c,10,j,4,1,0,'#71f9ff')
    c.restore()
  }
  shape(c,'M0 -29 Q7 -21 7 -9 L10 11 L5 21 H-5 L-10 11 L-7 -9 Q-7 -21 0 -29Z',shell,dark,2.4)
  shape(c,'M0 -28 L3 -15 L0 -11 L-3 -15Z','#fff')
  shape(c,'M0 -14 Q7 -10 6 5 L0 10 L-6 5 Q-7 -10 0 -14Z',cyan,dark,2)
  shape(c,'M-4 2 Q-4 -7 0 -11 L-1 -3Z','#fff')
  shape(c,'M0 11 L5 9 L4 18 H-4 L-5 9Z',dark)
  box(c,-1,12,2,4,1,'#a8feff')
  glint(c,-3,-8,5)
}

function sentry(c:Brush,wing:boolean){
  const hot=wing?'#c5a3ff':'#ff6c78'
  const hull=ramp(c,-18,18,wing?'#ede1ff':'#ffe4d9',hot,wing?'#8a51f0':'#de295d',wing?'#461564':'#760e52')
  const edge=wing?'#542382':'#96184d'
  glow(c,0,0,40,hot+'77')
  for(const side of [-1,1]){
    c.save()
    c.scale(side,1)
    shape(c,'M9 -3 L17 -10 L21 -18 L28 -12 L30 3 L21 19 L19 8 L12 5Z',hull,dark,2.5)
    shape(c,'M24 -11 L27 0 L22 9 L22 -3Z',edge)
    box(c,24,-3,2,6,1,'#ffe9cd')
    box(c,16,-13,4,7,1,hot,dark)
    c.restore()
  }
  shape(c,'M-19 -4 Q-15 -19 0 -18 Q15 -19 19 -4 L16 8 L8 14 H-8 L-16 8Z',hull,dark,2)
  shape(c,'M-16 -4 Q0 -11 16 -4 L13 5 L6 10 H-6 L-13 5Z','#1b1339',edge,1.3)
  shape(c,'M-12 -9 Q-5 -17 6 -15 Q-3 -14 -12 -9Z','#fff4fe')
  oval(c,0,1,8.3,8.2,dark,hot,1.8)
  glow(c,0,1,13,'#ff5119eb')
  oval(c,0,1,5.1,5.1,'#ff9834')
  oval(c,0,1,3,3,'#fff9c7')
  oval(c,-1,-1,1.8,1.7,'white')
  for(const sign of [-1,1])box(c,sign*12-1.6,-2,3.2,2,1,'#ff7656')
  shape(c,'M-6 13 L0 19 L6 13Z',hot,dark,1.4)
}

export function patrolScene(){
  const ship=sprite(88,interceptor)
  const guard=sprite(84,c=>sentry(c,false))
  const flanker=sprite(84,c=>sentry(c,true))
  const beam=sprite(66,c=>{
    glow(c,0,0,24,'#31ffc4ad')
    box(c,-3.3,-14,6.6,28,4,'#57ffc1','#30dfff',1.5)
    box(c,-1.8,-14,3.6,21,2,'#fbffff')
    glint(c,0,-10,8)
  })
  const jet=sprite(50,c=>{
    glow(c,0,-3,19,'#29bfffab')
    shape(c,'M-5 -9 Q-5 1 0 13 Q5 1 5 -9Z',ramp(c,-9,13,'#caffff','#14dfff','#1a49ff00'))
    shape(c,'M-2.6 -9 L0 4 L2.6 -9Z','white')
  })
  let previous=new Map<number,Sprite>()
  const blasts:{x:number;y:number;tick:number;color:string;escaped:boolean}[]=[]
  let roll=0
  let lastTick=0
  return (c:Brush,objects:Sprite[],time:number,_finished:boolean,still:boolean)=>{
    const tick=still?0:time
    // Decoration moves in three depth bands. The defense line is drawn
    // underneath the pilots, exactly where drones start costing lives.
    for(let i=0;i<88;i++){
      const speed=(i%3+1)**2*.29
      const x=i*367%800, y=(i*173+tick*speed)%480
      c.fillStyle=['#e7f7ff4e','#a6c4ff75','#e4ffffaa'][i%3]
      c.fillRect(x,y,1.25,1+speed)
    }
    for(let i=0;i<12;i++)glint(c,(89*i+93)%800,(i*127+tick*.6)%480,2.6+Math.sin(i+tick*.09)*2)
    c.fillStyle='#74e4ff38'
    c.fillRect(0,455,800,1)
    for(let j=0;j<=800;j+=40)c.fillRect(j,452,2,7)
    for(const sign of [-1,1]){
      const x=sign===1?0:800
      c.save()
      c.translate(x,455)
      c.scale(sign,1)
      shape(c,'M0 -8 L17 0 L0 8Z','#7ce8f5')
      for(let n=0;n<3;n++){
        c.translate(10,0)
        shape(c,'M0 -5 L8 0 L0 5 L3 0Z','#78eaff88')
      }
      c.restore()
    }
    const now=new Map(objects.map(s=>[s.uid,s]))
    for(const old of previous.values()){
      if(!still&&old.shape==='drone'&&!now.has(old.uid))blasts.push({...old,tick,escaped:old.y>445})
    }
    for(let i=blasts.length-1;i>=0;i--){
      const {x,y,tick:born,color,escaped}=blasts[i]
      const t=(tick-born)/14
      if(t>=1){blasts.splice(i,1);continue}
      c.save()
      c.translate(x,y)
      c.globalAlpha=1-t
      if(escaped){
        glow(c,0,0,78,'#ff5555ee')
        shape(c,'M-20 -8 L0 0 L20 -8 L0 7Z','#ffbb9d')
      }else{
        const r=7+Math.sqrt(t)*38
        glow(c,0,0,46,'#ffd36fe8')
        oval(c,0,0,r,r,'#ffd46c21',color,2.6)
        for(let n=0;n<11;n++){
          c.rotate(turn/11)
          box(c,0,r*(.7+.22*(n%3)),1.8,10*(1-t),1,n%2===0?color:'#fff6c4')
        }
      }
      c.restore()
    }
    for(const s of objects){
      const {x,y}=s
      if(s.shape==='ship'){
        const prior=previous.get(s.uid)
        const dt=Math.min(3,Math.max(0,tick-lastTick))
        if(dt>0){
          const speed=prior?Math.max(-8,Math.min(8,(x-prior.x)/dt)):0
          roll+=(speed*.025-roll)*(1-Math.exp(-dt*.6))
        }
        c.save()
        c.translate(x,y)
        c.scale(s.w/60,s.h/56)
        c.rotate(roll)
        for(const side of [-1,1])jet(c,side*12,31,.95+.13*Math.sin(tick*.8+side))
        ship(c,0,0)
        c.restore()
      }else if(s.shape==='drone'){
        const tilt=s.vx?Math.sign(s.vx)*-.12:0
        c.save()
        c.translate(x,y)
        c.scale(s.w/(s.vx?52:58),s.h/(s.vx?38:42))
        c.rotate(tilt+.05*Math.sin(tick*.13+s.uid))
        c.scale(1,-1)
        for(const side of [-1,1])jet(c,side*18,16,.47)
        c.scale(1,-1)
        if(s.vx)flanker(c,0,0,.89)
        else guard(c,0,0)
        c.restore()
      }else if(s.shape==='bolt'){
        c.save()
        c.translate(x,y)
        c.scale(s.w/10,s.h/30)
        beam(c,0,0)
        c.restore()
      }else if(s.shape==='star')glint(c,x,y,(s.w+s.h)*7/26)
    }
    previous=now
    lastTick=tick
  }
}
