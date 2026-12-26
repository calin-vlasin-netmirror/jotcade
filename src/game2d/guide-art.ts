import { Brush } from './smooth-sprites'

type Context=CanvasRenderingContext2D
const ink='#191836',cream='#fffbe4'
const colors=['#9bf95d','#49ead5','#be9bff']

// The guide hovers behind the starting ledge, outside the hero's jump path.
// Use its fixed centre even when restoring a save halfway across the map.
export function guidePosition(objects:readonly {id:string;x:number;y:number}[],width:number){
  const start=objects.find(s=>s.id==='path0')
  if(!start)return
  const direction=start.x<width/2?1:-1
  const behind=start.x-direction*46
  const x=behind<26 || behind>width-26?start.x+direction*46:behind
  return {x,y:Math.max(64,start.y-78),flip:x>start.x}
}

function eyes(b:Brush,x:number,y:number,r:number,blink:boolean){
  for(const side of [-1,1]){
    const u=x*side
    if(blink){
      b.ctx.save()
      b.ctx.translate(u,y)
      b.line('M-8 2 Q0 -8 8 2',ink,4.5)
      b.ctx.restore()
    }else{
      b.oval(u,y,r,r*1.15,ink)
      b.oval(u+1,y+r*.47,r*.66,r*.45,'#604179')
      b.oval(u-2,y-r*.39,r*.38,r*.38,cream)
      b.oval(u+4,y+3,1.6,1.6,cream)
    }
    b.oval(u+side*10,y+r+3,6,3.6,'#ff9786')
  }
}

// Pip has a leaf crown and heart-shaped facial disc.
function owl(b:Brush,blink:boolean){
  for(const side of [-1,1])b.oval(side*16,46,10,6,'#ffaf45',ink,3)
  b.oval(0,17,38,31,b.grad(0,-2,0,51,'#66cb56','#157563'),ink,4)
  b.oval(0,26,24,18,b.grad(0,12,0,42,'#fecc55',cream))
  b.line('M-11 30 L-7 34 L-3 30 M3 30 L7 34 L11 30','#f69346',3)
  b.fill('M-34 1 Q-57 16 -48 37 Q-24 36 -24 6Z',b.p.shade,ink,3)
  b.fill(blink?'M33 -2 Q57 6 53 27 Q38 33 26 10Z':'M34 -2 Q43 4 55 -11 Q64 12 45 23 Q31 26 24 10Z',
    b.grad(38,-8,42,23,b.p.light,'#44b355'),ink,3)
  b.fill('M-42 -38 Q-22 -38 -12 -32 Q0 -37 14 -33 Q26 -40 42 -39 L36 -23 Q56 16 12 25 Q-16 31 -37 15 Q-52 4 -37 -22Z',
    b.grad(-8,-36,0,24,b.p.light,'#68d446','#13896d'),ink,4)
  b.fill('M-1 -23 Q-11 -48 8 -55 Q13 -41 4 -34 Q17 -46 27 -42 Q23 -29 -1 -23Z',b.p.color,ink,3)
  b.line('M1 -32 L5 -45','#3da754',2)
  b.fill('M0 -9 C-28 -41 -54 6 -23 15 Q-7 19 0 23 Q7 19 23 15 C55 6 29 -41 0 -9Z',cream)
  eyes(b,17,0,10,blink)
  b.fill('M-6 7 Q0 1 6 7 L0 16Z','#ff9c25',ink,2)
}

// Nori holds a scallop beneath a pale muzzle.
function otter(b:Brush,blink:boolean){
  b.fill('M24 47 Q65 44 52 10 Q45 33 23 25Z',b.p.shade,ink,4)
  b.oval(0,25,33,26,b.grad(0,12,4,52,'#4cdcbb','#067383'),ink,4)
  for(const side of [-1,1]){
    b.oval(side*15,47,11,6,'#218f94',ink,3)
    b.oval(side*34,-27,14,14,b.p.color,ink,4)
    b.oval(side*34,-27,8,8,'#28a6ac')
  }
  b.fill('M-41 -10 Q-39 -34 -11 -39 L-16 -48 Q-3 -48 3 -41 Q10 -50 18 -46 L14 -39 Q42 -32 41 -9 C56 33 -58 32 -41 -10Z',
    b.grad(0,-40,0,17,b.p.light,'#34d2c8','#1a91a3'),ink,4)
  b.line('M-29 -24 L-24 -28 M-17 -30 L-14 -32',cream,3)
  b.oval(0,10,23,13,cream)
  eyes(b,22,-7,7.7,blink)
  b.fill('M-7 2 Q0 -2 7 2 Q4 10 0 9 Q-5 8 -7 2Z',ink)
  b.line('M-9 11 Q-6 15 0 9 Q6 15 9 11',ink,2.3)
  b.line('M-31 7 L-50 3 M-29 11 L-49 14 M31 7 L50 3 M29 11 L49 14',cream,2.4)
  b.fill('M-9 45 L-19 32 Q-21 22 -12 24 Q-7 18 0 21 Q7 18 12 24 Q21 22 19 32 L9 45Z',
    b.grad(0,21,0,45,'#fffbaa','#ff8188'),ink,3)
  b.line('M-10 27 L-4 38 M0 25 L0 38 M10 27 L4 38','#e86573',2)
  b.oval(-22,34,10,7,b.p.color,ink,3,.36)
  b.oval(22,34,10,7,b.p.color,ink,3,-.36)
}

// Lux's antenna and side panels form a five-pointed silhouette.
function robot(b:Brush,blink:boolean){
  const shell=b.grad(-6,-30,6,34,'#f0f1ff',b.p.color,'#7357e4')
  b.oval(0,43,12,14,b.round(0,43,14,cream,'#70dcff','#76caff00'))
  b.fill('M-28 14 H28 L17 41 H-17Z',shell,ink,4)
  b.oval(0,34,7,5,'#73ffff',ink,2)
  for(const side of [-1,1]){
    b.oval(side*37,27,10,15,shell,ink,4,-side*.6)
    b.oval(side*42,-3,11,15,'#ffbf46',ink,4)
  }
  b.fill('M-45 -2 Q-46 -32 -20 -33 H20 Q46 -32 45 -2 Q45 26 23 27 H-23 Q-45 25 -45 -2Z',shell,ink,4)
  b.fill('M-36 0 Q-36 -18 -16 -18 H16 Q36 -18 36 0 Q36 19 16 19 H-16 Q-36 19 -36 0Z',
    b.grad(0,-17,4,19,'#101534','#393267'),ink,3)
  if(blink)b.line('M-25 1 Q-17 -8 -10 1 M10 1 Q17 -8 25 1','#79faff',4)
  else for(const side of [-1,1]){
    b.oval(side*17,-1,5.6,9,'#72f6ff')
    b.oval(side*17-1,-4,2.5,3,cream)
  }
  b.line('M-5 6 Q0 12 5 6 M-28 8 H-23 M23 8 H28','#ffb3ec',3)
  b.fill('M0 -56 L6 -44 L20 -42 L10 -32 L13 -18 L0 -26 L-13 -18 L-10 -32 L-20 -42 L-6 -44Z',
    b.grad(0,-48,0,-23,'#fffabb','#ffc142','#ff793b'),ink,3.5)
  b.sparkle(-4,-39,6)
}

// One shared drawing for the map, gallery, talk dialog and quest log.
export function guideArt(ctx:Context,region:number,x:number,y:number,size:number,smooth=true,blink=false){
  if(!smooth){
    const tile=document.createElement('canvas')
    tile.width=tile.height=24
    guideArt(tile.getContext('2d')!,region,12,12,24,true,blink)
    ctx.save()
    ctx.imageSmoothingEnabled=false
    ctx.drawImage(tile,x-size/2,y-size/2,size,size)
    ctx.restore()
    return
  }
  ctx.save()
  ctx.translate(x,y)
  ctx.scale(size/128,size/128)
  ctx.lineCap='round'
  ctx.lineJoin='round'
  const b=new Brush(ctx,colors[region-1]??colors[0],region===3?'space':region===2?'ocean':'garden')
  b.oval(0,0,63,63,b.round(0,0,63,b.p.color,b.p.color+'af',b.p.color+'00'))
  if(region===3)robot(b,blink)
  else if(region===2)otter(b,blink)
  else owl(b,blink)
  ctx.restore()
}

// Atlas tiles are 32 × 32. No text or font loading in the renderer.
export function guideMarker(ctx:Context,x:number,y:number,status:'new'|'active'|'ready'){
  ctx.save()
  ctx.translate(x,y)
  ctx.lineCap='round'
  ctx.lineJoin='round'
  const b=new Brush(ctx,'#ffcb34','garden')
  const color=status==='new'?'#ffbe28':status==='ready'?'#baff37':'#8aefff'
  b.fill('M-14 -6 Q-14 -14 -6 -14 H6 Q14 -14 14 -6 V3 Q14 10 6 10 H4 L0 15 L-4 10 H-6 Q-14 10 -14 3Z',
    b.grad(0,-15,0,11,cream,color,color),ink,2)
  if(status==='new'){
    b.fill('M-3 -10 H3 L2 0 H-2Z',ink)
    b.oval(0,4,2.2,2.2,ink)
  }else if(status==='ready')b.line('M-7 -2 L-2 3 L7 -7',ink,4)
  else for(const i of [-7,0,7])b.oval(i,-2,2,2,ink)
  ctx.restore()
}
