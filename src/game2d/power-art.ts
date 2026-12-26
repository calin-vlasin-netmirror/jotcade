import type { Sprite } from './rules'
import { Brush } from './smooth-sprites'

type Context=CanvasRenderingContext2D
export type PowerRole='ward'|'magnet'|'shot'|'boomerang'
type Effect='guard'|'orbit'|'leap'|'dash'|'blaster'|'blade'|'spark'
const ink='#1b1339',cream='#fffde6'

export function powerRole(s:Pick<Sprite,'id'|'shape'>):PowerRole|undefined {
  if(s.shape==='diamond' && (s.id==='ward'||s.id==='magnet'))return s.id
  if(s.shape==='bolt' && (s.id==='shot'||s.id==='boomerang'))return s.id
}

// Each icon has a distinct silhouette at phone size. All poses are painted
// during atlas creation, in a 100-unit square centred on the collision box.
function pickup(b:Brush,shield:boolean) {
  const glow=shield?'#2cdfff':'#ff4598'
  b.oval(0,0,77,77,b.round(0,0,77,glow,glow+'94',glow+'00'))
  if(shield){
    const pane=b.grad(0,-44,0,50,'#dbffff','#39e8ff','#2584ff','#5540c5')
    b.fill('M0 -47 Q18 -36 45 -33 Q46 25 0 49 Q-46 25 -45 -33 Q-19 -36 0 -47Z',pane,ink,6)
    b.fill('M0 -35 L31 -25 Q31 18 0 36 Q-32 17 -31 -25Z',
      b.grad(0,-30,0,36,'#048ada','#3040af','#181976'),'#c2ffff',4)
    b.fill('M0 -31 L28 -22 Q28 14 0 33Z','#019cce')
    b.fill('M0 -25 L7 -6 L22 0 L7 6 L0 24 L-7 6 L-22 0 L-7 -6Z',cream)
    b.sparkle(-34,-29,14)
  }else{
    b.ctx.rotate(.48)
    b.fill('M-42 -41 H-15 V6 A15 15 0 0 0 15 6 V-41 H42 V6 A42 42 0 0 1 -42 6Z',
      b.grad(0,-16,8,47,'#ff94ba','#ff305e','#bf125d'),ink,6)
    b.line('M-34 -12 V9 Q-32 31 -12 36 M25 -10 V6','#ffb3d2',4)
    for(const x of [-28.5,28.5]){
      b.ctx.save()
      b.ctx.translate(x,-31)
      b.fill('M-14 -11 H14 V12 H-14Z',b.grad(-14,0,14,0,'#7fe9ff',cream,'#91bbfa'),ink,5)
      b.ctx.restore()
    }
    b.fill('M4 -53 L-9 -29 H-1 L-5 -12 L10 -36 H2Z','#ffe166')
    b.sparkle(29,-43,15)
  }
}

function blade(b:Brush) {
  b.fill('M-39 -41 Q-9 -36 40 -10 Q53 -3 42 8 Q16 29 -34 42 Q-43 39 -37 32 L1 1 L-39 -32 Q-44 -35 -39 -41Z',
    b.grad(0,-38,25,36,cream,'#ffdb41','#ff8127','#df4e2a'),ink,6)
  b.line('M-21 -33 Q7 -23 34 -9 M-25 36 L13 20',cream,5)
  b.line('M-10 -12 L-1 -24 M-9 14 L0 26','#bc3c23',6)
  b.oval(22,0,10,10,'#54f8ff',ink,4)
  b.oval(21,-3,4,4,cream)
}

function item(b:Brush,role:PowerRole,pose:number) {
  if(role==='ward'||role==='magnet')return pickup(b,role==='ward')
  if(role==='boomerang'){
    b.ctx.rotate(pose*Math.PI/4)
    b.line('M-55 -3 Q-56 -50 -12 -53 M22 51 Q49 41 52 15','#ffe574c7',6)
    return blade(b)
  }
  b.oval(9,0,66,79,b.round(9,0,68,'#ffe368','#ff923589','#ff502600'))
  b.fill('M-78 0 L6 -30 Q50 -37 50 0 Q50 36 5 30Z','#ff9130','#a63c15',4)
  b.fill('M-54 0 L11 -19 Q40 -18 40 0 Q40 22 10 19Z',cream)
  b.sparkle(24,0,26)
}

export function powerArt(ctx:Context,s:Sprite,role:PowerRole,pose:number,smooth:boolean) {
  if(!smooth){
    const tile=document.createElement('canvas')
    tile.width=Math.ceil(s.w/2)+8
    tile.height=Math.ceil(s.h/2)+8
    const c=tile.getContext('2d')!
    powerArt(c,{...s,x:tile.width/2,y:tile.height/2,w:s.w/2,h:s.h/2},role,pose,true)
    ctx.save()
    ctx.imageSmoothingEnabled=false
    ctx.drawImage(tile,s.x-tile.width,s.y-tile.height,tile.width*2,tile.height*2)
    ctx.restore()
    return
  }
  ctx.save()
  ctx.translate(s.x,s.y)
  ctx.scale(s.w/100,s.h/100)
  ctx.lineJoin='round'
  ctx.lineCap='round'
  item(new Brush(ctx,s.color,'space'),role,pose)
  ctx.restore()
}

// Small reusable overlays. Use the same geometry on covers and live frames.
export function powerEffect(ctx:Context,effect:Effect,x:number,y:number,w:number,h:number) {
  ctx.save()
  ctx.translate(x,y)
  ctx.scale(w/100,h/100)
  ctx.lineCap='round'
  ctx.lineJoin='round'
  const b=new Brush(ctx,'#52faff','space')
  if(effect==='guard'){
    const shell='M0 -47 L40 -24 L40 23 L0 47 L-40 23 L-40 -24Z'
    b.fill(shell,b.round(0,0,45,'#02edff00','#02edff00','#00eaff60'),'#0667bc',5)
    b.line(shell,'#76fcff',3)
    b.line('M-35 -12 V-21 L-8 -37 M35 11 V19 L24 26',cream,2.5)
    b.sparkle(39,-23,10)
  }else if(effect==='orbit'){
    b.line('M-42 -8 C-53 6 -35 26 -13 31 M42 8 C53 -6 35 -26 13 -31','#fa43a1a8',5)
    b.line('M-43 -3 C-46 7 -36 20 -20 27 M43 3 C46 -7 36 -20 20 -27','#ffc6dc',2)
    for(const side of [-1,1]){
      b.oval(side*14,-side*31,10,10,b.round(side*14,-side*31,10,'#ffffff','#ff3994','#ff338900'))
      b.sparkle(side*14,-side*31,7)
    }
  }else if(effect==='spark'){
    b.oval(0,0,49,49,b.round(0,0,49,'#fffbd1','#fface1ab','#ff338900'))
    b.sparkle(0,0,35)
  }else if(effect==='leap'){
    for(const side of [-1,1]){
      ctx.save()
      ctx.scale(side,1)
      b.fill('M4 10 Q23 5 47 -32 Q46 -10 35 -1 L44 -5 Q40 10 24 16 L34 16 Q24 31 7 20Z',
        b.grad(0,-17,0,26,cream,'#78faff','#559bff'),'#2962c4',2.7)
      b.line('M10 14 Q25 9 36 -7',cream,3)
      ctx.restore()
    }
    b.oval(0,25,28,11,'#69deff66','#cdffff',3)
    b.sparkle(3,23,16)
  }else if(effect==='dash'){
    const trail=b.grad(-49,0,46,0,'#3aaeff00','#14e7ff80','#efffffed')
    b.fill('M-49 -42 L49 -31 L49 32 L-50 36 L-12 14 L-34 6 L3 -10Z',trail)
    b.line('M-37 -38 L31 -34 M-47 36 L18 28 M-15 4 H30',trail,4)
    b.line('M17 -18 L26 0 L17 18 M29 -18 L38 0 L29 18','#c5ffff',4)
  }else if(effect==='blade')blade(b)
  else{
    b.fill('M-43 4 L-32 -22 L7 -29 L34 -14 V16 L-16 23 L-26 42 H-38 L-32 15Z',
      b.grad(0,-33,0,22,'#fffdd3','#ffc233','#de5124'),ink,7)
    b.fill('M18 -25 H44 V22 H18Z',b.grad(0,-25,0,22,'#9ff9ff','#297eb4'),ink,7)
    b.oval(-8,-4,13,16,'#5affff',ink,6)
    b.line('M-5 -19 H5',cream,4)
  }
  ctx.restore()
}
