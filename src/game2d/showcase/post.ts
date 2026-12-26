import type {Sprite} from '../rules'
import {box, glint, glow, oval, ramp, shape, sprite, turn, type Brush} from './paint'

const shade='#11262e',leaf='#226764'
function slab(c:Brush){
  // Tumbled granite with a cool top plane, damp seams and a moss cap.
  box(c,-32,-26,64,58,11,ramp(c,0,32,'#466f82','#24475b','#1a3346'),shade,2.5)
  box(c,-30,-30,60,50,10,ramp(c,-29,20,'#8fb6c2','#62869a','#395c74'),'#172d44',2.5)
  shape(c,'M-29 -8 L-22 8 L8 9 L14 0 L19 -14 L30 -14 L29 11 L24 17 L-23 17 L-29 10Z','#263a5d4d')
  shape(c,'M-10 19 L-5 8 L-11 4 L4 -6 L-6 4 L-2 8 L-7 20Z','#263d54')
  shape(c,'M-7 19 L-2 8 L-6 4 L-1 7 L-5 19Z','#94acbc')
  box(c,-22,24,15,2,1,'#486a7c')
  box(c,0,24,22,2,1,'#486a7c')
  for(let i=0;i<11;i++){
    const x=(i*29)%54-27,y=-24+Math.sin(i)*3+Math.cos(i*3)*2
    oval(c,x,y,5+i%4,5,leaf)
    oval(c,x,y-3,5+i%4,4,ramp(c,y-6,y,'#c3df78','#55a966','#2a7959'))
  }
  oval(c,17,-11,3.5,2,'#a3db75')
  oval(c,21,-6,1.5,1.5,'#b8d77f')
}

function packet(c:Brush){
  const trim='#74372b'
  glow(c,0,0,43,'#ffc03a80')
  box(c,-26,-18,52,44,7,ramp(c,-11,26,'#ffb43f','#ff9b2e','#cb582d'),trim,2)
  box(c,-27,-25,54,42,7,ramp(c,-25,19,'#fff493','#ffd966','#ffae32'),trim,2.3)
  box(c,-24,-22,48,34,5,'#fff69417','#fff5a1',1.8)
  box(c,-27,-10,54,10,1,'#e7444c')
  box(c,-5,-25,10,50,1,ramp(c,-25,25,'#ff8476','#ee3d45','#bd2d49'))
  box(c,-26,-10,52,2,1,'#ff9181')
  box(c,-5,-24,2,38,1,'#ff9f79')
  for(const side of [-1,1]){
    c.save()
    c.scale(side,1)
    shape(c,'M0 -3 Q14 -22 17 -10 Q18 -2 3 -3 L12 7 L6 6 L4 10Z','#fc5858','#a8324a',1)
    shape(c,'M4 -6 Q13 -15 14 -10 Q16 -6 4 -6Z','#9d2440')
    c.restore()
  }
  oval(c,0,-5,5,5,'#fff2a6','#e98136',1.4)
  shape(c,'M11 3 L22 1 L23 10 L13 12Z','#ffffe8','#d38e32')
  shape(c,'M12 4 L17 6 L22 2 L18 8Z','#ee9f62')
}

function lotus(c:Brush){
  glow(c,0,0,47,'#ff75b9ac')
  for(let i=0;i<8;i++){
    c.rotate(turn/8)
    shape(c,'M0 0 Q-17 -10 -6 -25 Q-3 -28 0 -31 Q4 -27 7 -25 Q17 -10 0 0Z',
      ramp(c,-31,0,'#fff3ff','#ffa4d0','#ca408b','#671556'),'#7a245e',1)
    shape(c,'M-6 -11 Q-9 -24 0 -27 Q-6 -20 -6 -11Z','#fff3f7')
  }
  for(let i=0;i<6;i++){
    c.rotate(turn/6)
    oval(c,0,-11,7,9,ramp(c,-21,-1,'#fff7e1','#ffb6bc','#ef5b88'))
  }
  oval(c,0,0,9,9,'#ffb624','#ffef9a',2)
  oval(c,-1,-1,6,6,'#ffec79')
  glint(c,0,0,7,'white')
}

function courier(c:Brush){
  const jade=ramp(c,-25,11,'#b8ffad','#44d4a3','#23a48b','#147b79')
  const coat=ramp(c,4,24,'#48c586','#21807a')
  for(const side of [-1,1]){
    oval(c,side*8,23,6,5,'#87493f',shade,2)
    oval(c,side*14,14,5,6,'#fff4db',shade,2)
  }
  shape(c,'M-11 4 L-16 21 Q0 28 16 21 L11 4Z',coat,shade,2)
  box(c,-3,13,6,7,2,'#fdd477','#bc7039')
  shape(c,'M-11 8 Q-25 14 -29 8 L-26 13 L-28 18 Q-18 20 -7 13Z','#fa524d','#502336',1.7)
  box(c,-16,5,32,10,5,'#ef423c','#5a2934',1.7)
  box(c,-11,7,22,3,1,'#ff9680')
  shape(c,'M-22 -7 Q-23 -20 -8 -25 Q3 -30 15 -21 Q24 -14 23 -3 Q23 12 0 12 Q-23 12 -22 -7Z',jade,shade,2.5)
  shape(c,'M-17 -12 Q-10 -26 6 -22 Q-11 -19 -17 -12Z','#ecffbd')
  oval(c,1,-2,17.5,12.6,'#267563')
  oval(c,1,-1,16.8,11.3,ramp(c,-11,9,'#ffd49f','#fff3cb','#fff7e0'))
  for(const side of [-1,1])oval(c,1+side*11,3,3.5,2.1,'#ffa497')
  shape(c,'M1 -27 Q-3 -34 -14 -34 Q-12 -24 1 -25Z','#83ed62','#1a7053',1.8)
  shape(c,'M0 -25 Q3 -38 17 -37 Q15 -24 0 -25Z','#b8f862','#267954',1.8)
  shape(c,'M0 -24 L11 -33 L4 -24Z','#46bb5a')
  shape(c,'M-3 3 Q1 6 5 3 Q2 9 -3 3Z','#914e40')
}

export function terrace(c:Brush){
  box(c,113,33,574,419,21,'#061f2eb3')
  box(c,114,34,572,413,21,'#325558c7','#e6d39899',1.6)
  box(c,117,37,566,406,17,'#122d38ee','#0c282f',1.8)
  for(let j=0;j<5;j++)for(let i=0;i<7;i++){
    const x=160+80*i,y=80+80*j
    const even=(i+j)%2===0
    box(c,x-39,y-39,78,78,6,even?'#285058':'#244850')
    box(c,x-39,y-39,78,74,6,even?ramp(c,y-39,y+35,'#497270','#396260'):ramp(c,y-39,y+35,'#416864','#345a59'),'#9ceabd3a',1)
    box(c,x-34,y-34,68,64,4,'#00000000','#d4ffdd16',1)
    // Botanical motifs and stone grain are entirely static.
    for(let n=0;n<21;n++){
      const sx=Math.cos((17*i+n)*123)*32,sy=Math.sin((13*j+n)*75)*30
      oval(c,x+sx,y+sy,1+n%2,.7,n%2?'#dbffe421':'#09263e26')
    }
    for(const sign of [-1,1]){
      c.save()
      c.translate(x,y)
      c.scale(sign,sign)
      shape(c,'M-29 -19 Q-32 -32 -19 -29 L-26 -26Z','#c9fabe38')
      c.restore()
    }
  }
}

export function postScene(){
  const rock=sprite(80,slab),present=sprite(90,packet),target=sprite(100,lotus),hero=sprite(84,courier)
  const footsteps=new Map<number,{x:number;y:number;dx:number;dy:number;start:number}>()
  let face=1
  return (c:Brush,objects:Sprite[],time:number,finished:boolean,still:boolean)=>{
    const tick=still?0:time
    for(let i=0;i<20;i++){
      const x=(i%2?750:50)+Math.cos(i*29+tick*.023)*40,y=240+Math.sin(tick*.016+i*37)*215
      const r=2+Math.cos(i*.9+tick*.08)*1.1
      glow(c,x,y,r*4,'#ffe97873')
      oval(c,x,y,r*.57,r*.57,'#fffcd5')
    }
    const flowers=objects.filter(s=>s.id==='flower')
    const filled=(s:Sprite)=>flowers.some(f=>s.x===f.x&&s.y===f.y)
    for(const f of flowers){
      const wave=Math.sin(tick*.085+f.uid)
      c.save()
      c.translate(f.x,f.y)
      c.scale(f.w/60,f.h/60)
      c.rotate(wave*.09)
      target(c,0,0,.97+.055*wave)
      glint(c,21,-19,5+wave*3)
      c.restore()
    }
    for(const s of objects){
      if(s.id==='wall'){
        c.save()
        c.translate(s.x,s.y)
        c.scale(s.w/64,s.h/64)
        oval(c,0,23,35,14,'#071e2d8f')
        rock(c,0,0)
        c.restore()
      }
    }
    // Interpolate the grid step independently of the rules. Snap on reset
    // and on the final frame so the exact saved positions remain visible.
    for(const id of ['parcel','player'])for(const s of objects){
      if(s.id!==id)continue
      const last=footsteps.get(s.uid)
      const dx=last?s.x-last.x:0,dy=last?s.y-last.y:0
      if(!last||dx||dy){
        footsteps.set(s.uid,{x:s.x,y:s.y,dx,dy,start:tick})
        if(id==='player'&&dx)face=Math.sign(dx)
      }
      const move=footsteps.get(s.uid)!
      const t=still||finished||Math.abs(move.dx)+Math.abs(move.dy)!==80?1:Math.min(1,Math.max(0,(tick-move.start)/2.7))
      const x=s.x-(1-t)**2*move.dx,y=s.y-(1-t)**2*move.dy
      const size=id==='player'?52:56
      c.save()
      c.translate(x,y)
      c.scale(s.w/size,s.h/size)
      c.translate(-x,-y)
      oval(c,x,y+22,27,10,'#071c2aa6')
      if(id==='parcel'){
        const delivered=filled(s)&&t===1
        if(delivered)glow(c,x,y,50,'#86ffbbee')
        present(c,x,y,delivered?.85:1)
        if(delivered){
          oval(c,x+20,y-19,12,12,'#084738','#abffb1',2)
          c.save()
          c.translate(x+20,y-19)
          shape(c,'M-8 0 L-5 -3 L-2 1 L5 -6 L8 -3 L-2 7 Z','#c9ffae')
          c.restore()
        }else glint(c,x-18,y-18,5+Math.sin(s.uid+tick*.11)*3)
      }else{
        const breath=1.2*Math.sin(tick*.1)
        c.save()
        c.translate(x,y+breath-Math.sin(t*Math.PI)*7)
        c.scale(face,1)
        hero(c,0,0)
        const blink=tick%97>94
        for(const side of [-1,1]){
          oval(c,1+side*7,-1,2.7,blink?.7:4.2,'#21233e')
          if(!blink)oval(c,1+side*7.2,-3,1,1,'white')
        }
        c.restore()
      }
      c.restore()
    }
  }
}
