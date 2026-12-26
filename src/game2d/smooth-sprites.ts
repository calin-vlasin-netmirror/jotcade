import type { Sprite, Theme } from './rules'

// All paths are hand-drawn in local coordinates. Cache the geometry, never
// a raster image, so the same art works at game, cover and fullscreen sizes.
type Paint = string | CanvasGradient
type Context = CanvasRenderingContext2D
const paths = new Map<string,Path2D>()
function path(d:string) {
  let p=paths.get(d)
  if (!p) {
    p=new Path2D(d)
    paths.set(d,p)
  }
  return p
}

const ink='#211937'
const white='#fffdf2'
const reflected:Record<Theme,string>={
  space:'#7fb9ff', dusk:'#ffa578', ocean:'#7dfdf7', garden:'#fcffad', neon:'#ff99e3',
}
function mix(base:string, light:string, amount:number) {
  const a=parseInt(base.slice(1),16), b=parseInt(light.slice(1),16)
  const channel=(n:number)=>Math.round(((a>>n)&255)*(1-amount)+((b>>n)&255)*amount)
  return '#'+((1<<24)+(channel(16)<<16)+(channel(8)<<8)+channel(0)).toString(16).slice(1)
}
function palette(color:string,theme:Theme) {
  return {
    color, light:mix(color,white,.64), rim:mix(color,reflected[theme],.66),
    shade:mix(color,'#331654',.46), deep:mix(color,'#190e39',.74),
  }
}
const colors=new Map<string,ReturnType<typeof palette>>()
function material(color:string,theme:Theme) {
  const key=color+theme
  let paint=colors.get(key)
  if (!paint) {
    // Bounded across games and gallery thumbnails.
    if (colors.size>=128) colors.clear()
    paint=palette(color,theme)
    colors.set(key,paint)
  }
  return paint
}

export class Brush {
  ctx:Context
  p:ReturnType<typeof palette>
  constructor(ctx:Context,color:string,theme:Theme) {
    this.ctx=ctx
    this.p=material(color,theme)
  }
  grad(x:number,y:number,u:number,v:number,...stops:string[]) {
    const g=this.ctx.createLinearGradient(x,y,u,v)
    stops.forEach((c,i)=>g.addColorStop(i/(stops.length-1),c))
    return g
  }
  round(x:number,y:number,r:number,...stops:string[]) {
    const g=this.ctx.createRadialGradient(x,y,0,x,y,r)
    stops.forEach((c,i)=>g.addColorStop(i/(stops.length-1),c))
    return g
  }
  fill(d:string,paint:Paint,edge?:Paint,width=3.5) {
    const c=this.ctx
    c.fillStyle=paint
    c.fill(path(d))
    if (edge) this.line(d,edge,width)
  }
  line(d:string,paint:Paint,width=3) {
    const c=this.ctx
    c.strokeStyle=paint
    c.lineWidth=width
    c.stroke(path(d))
  }
  oval(x:number,y:number,rx:number,ry:number,paint:Paint,edge?:Paint,width=3,angle=0) {
    const c=this.ctx
    c.beginPath()
    c.ellipse(x,y,rx,ry,angle,0,Math.PI*2)
    c.fillStyle=paint
    c.fill()
    if (edge) {
      c.strokeStyle=edge
      c.lineWidth=width
      c.stroke()
    }
  }
  sparkle(x:number,y:number,size:number) {
    const c=this.ctx
    c.save()
    c.translate(x,y)
    c.scale(size,size)
    this.fill('M0 -1 Q.05 -.08 .85 0 Q.07 .06 0 1 Q-.08 .07 -.85 0 Q-.07 -.07 0 -1Z',white)
    c.restore()
  }
}

// A hooded trail explorer. The feet pivot independently of the hood and
// scarf, so an idle breathing cycle never moves the boots off their ledge.
function explorer(b:Brush,s:Sprite,tick:number) {
  const {ctx:c,p}=b
  const friend=s.id==='goal'
  const air=s.vy<0 || s.vy>2
  const running=!air && s.vx!==0
  const phase=tick*.48
  const idle=Math.sin(tick*.13+s.uid)
  const step=air ? (s.vy<0 ? 1 : -.7) : running ? Math.sin(phase) : 0
  const lift=air ? -1 : running ? -Math.abs(Math.cos(phase))*2 : idle*1.25
  if (s.vx<0 || friend) {
    c.translate(100,0)
    c.scale(-1,1)
  }
  // The hero's natural proportions are 100 × 120.
  c.scale(1,1/1.2)
  c.save()
  c.translate(0,lift)
  c.translate(41,73)
  c.rotate((air ? -.28 : running ? -.14 : 0)+idle*.07)
  c.translate(-41,-73)
  b.fill('M43 68 C26 66 19 83 4 77 Q5 86 13 89 L6 95 Q22 102 45 83Z',
    b.grad(18,74,31,98,'#ffcc59','#ff6035','#9d1947'),ink,3.5)
  b.line('M10 82 Q20 86 30 78','#ffb445',2.5)
  c.restore()
  // Split stance and turned-up leather boots.
  for (const side of [-1,1]) {
    c.save()
    c.translate(51+side*(13+step*6),105-Math.max(0,step*side)*8)
    c.rotate(step*side*.24)
    b.fill('M-8 -16 L8 -16 L7 4 L-8 4Z','#352449',ink,3)
    b.fill('M-9 -6 Q0 -9 9 -6 L10 0 Q18 2 15 10 Q7 14 -10 11 Q-13 7 -9 -6Z',
      b.grad(-4,-4,5,11,'#bd6f41','#724032','#452438'),ink,3.5)
    b.line('M-8 -4 L7 -4','#ffc368',3.5)
    b.line('M-8 8 Q0 10 12 8','#d47a44',2.2)
    c.restore()
  }
  c.save()
  c.translate(0,lift)
  // The front arm lifts when leaping. The stranded companion waves.
  c.save()
  c.translate(70,78)
  c.rotate(friend ? -1.04+idle*.31 : air ? -.95 : step*.32)
  b.fill('M-5 3 Q-1 -8 9 0 L17 12 L6 20Z',p.shade,ink,3)
  b.oval(13,14,8,9,b.grad(9,8,18,20,'#fff1b0','#d57848'),ink,3)
  b.line('M9 12 Q9 10 12 9','#fff4c4',1.8)
  c.restore()
  b.fill('M35 69 L67 69 Q66 83 78 98 Q56 109 26 99 Q35 83 35 69Z',
    b.grad(32,83,73,95,p.light,p.color,p.shade,p.deep),ink,4)
  b.line('M30 97 Q49 103 72 97','#ffdb74',2.8)
  b.fill('M33 86 Q51 92 69 86 L71 92 Q53 99 31 92Z','#653144',ink,1.8)
  b.fill('M50 89 H61 V95 H50Z','#ffcd5d','#8c4231',1.5)
  c.save()
  c.translate(36,77)
  c.rotate(air ? .75 : -step*.52)
  b.fill('M5 4 Q3 -7 -9 0 L-17 13 L-3 19Z',b.grad(-13,1,-5,15,p.light,p.color,p.shade),ink,3)
  b.oval(-12,15,8,9,b.grad(-14,10,-10,22,'#ffefb0','#dc7743'),ink,3)
  b.line('M-16 13 Q-15 11 -13 11','#fff4c4',1.8)
  c.restore()
  // Rounded, lined cowl with a curled tip and reflected light.
  b.fill('M22 68 Q3 55 13 34 Q17 23 34 15 Q44 10 38 4 Q55 2 65 14 Q88 18 93 44 Q98 70 72 75 Q48 82 22 68Z',
    b.round(36,21,64,white,p.light,p.color,p.shade,p.deep),ink,4.5)
  b.line('M16 40 Q20 25 41 17 M69 20 Q82 25 86 36',p.light,3.8)
  b.line('M16 56 Q19 65 33 69',p.rim,3)
  b.fill('M25 45 Q29 27 56 31 C74 28 88 34 88 51 Q88 72 57 72 Q24 73 25 45Z',
    b.grad(50,29,50,72,p.deep,ink,p.shade),ink,3)
  // Face, bangs and highlights.
  b.fill('M30 48 C31 29 76 27 83 44 Q94 68 58 70 Q28 70 30 48Z',
    b.round(54,58,30,'#fff4cd','#ffdaa0','#ffad72'),ink,2)
  b.fill('M29 50 C27 33 44 26 64 31 Q81 29 84 46 Q74 44 68 37 Q67 44 56 45 L58 39 Q51 46 38 46 L39 41Z',
    b.grad(48,30,49,48,'#b55831','#743332','#472038'),ink,2)
  b.line('M39 37 Q43 34 49 34','#ffac64',2.2)
  b.oval(38,60,5,2.8,'#ff826cbf')
  b.oval(79,59,4.5,2.8,'#ff826cbf')
  const blink=tick>0 && (tick+11*s.uid)%117<3
  if (blink) b.line('M40 54 Q45 57 50 54 M68 54 Q73 57 77 54',ink,3.2)
  else {
    for (const x of [45,73]) {
      b.oval(x,53,5.3,7.2,ink)
      b.oval(x+.1,56.4,3.6,2.4,'#63518c')
      b.oval(x-1.3,50.8,2.1,2.4,white)
    }
  }
  b.line('M54 60 Q58 65 63 60','#6d3035',2.5)
  // Brass feather pin on the explorer, blossom pin on the companion.
  if (friend) {
    for (let i=0;i<5;i++) b.oval(24+Math.cos(i*1.257)*8,30+Math.sin(i*1.257)*8,6,6,'#fff1dc','#eb6485',1.5)
    b.oval(24,30,5,5,'#ff9b39','#b94242',1.8)
  } else {
    b.fill('M26 36 Q8 34 6 14 Q22 15 26 27 Q26 14 36 10 Q39 29 26 36Z',
      b.grad(15,13,23,35,'#fff5a7','#ffcb43','#f27429'),ink,2.7)
    b.line('M13 21 L24 33','#fff6b4',2.2)
    b.oval(25,35,5,5,'#f96b39','#772638',2.4)
  }
  // A small knotted scarf and raised, gilded clasp.
  b.fill('M28 65 Q50 75 75 67 L72 78 Q49 87 26 75Z',
    b.grad(54,70,53,82,'#ff9950','#ff482f','#b71c43'),ink,3)
  b.line('M34 70 Q49 76 63 72','#ffbb60',2)
  b.oval(45,77,7,7,b.grad(42,72,48,84,white,'#ffd340','#cb611d'),'#70273c',2.4)
  b.oval(45,77,3,3,p.deep)
  c.restore()
}

const star='M50 4 Q54 4 56 10 L67 32 L91 35 Q101 37 93 45 L75 62 L79 87 Q80 97 71 93 L50 82 L29 93 Q20 97 21 87 L25 62 L7 45 Q-1 37 9 35 L33 32 L44 10 Q46 4 50 4Z'
function coin(b:Brush) {
  const {ctx:c,p}=b
  const gold=mix(p.color,'#ffb31f',.78)
  b.oval(50,52,45,45,b.grad(6,50,94,50,'#e47013','#ffca2e','#af4815','#ffac16','#c7611c'),'#7e311b',4)
  b.oval(50,47,45,44,b.grad(30,6,66,87,'#fff7ac','#ffc12b','#ff9a0e','#fff590'),'#be5218',2.5)
  b.oval(50,47,35,35,b.grad(32,16,66,82,'#bd5310','#ffe558'),'#fff3a0',2.5)
  b.oval(50,49,31,30,b.grad(43,16,65,81,'#d67112',gold,'#ffe269'))
  c.save()
  c.translate(24,20)
  c.scale(.52,.55)
  b.fill(star,b.grad(40,8,60,85,white,'#ffeb8d','#ffbd16'),'#b65a14',7)
  b.line('M14 40 L38 37 L50 12 L62 36','#ffffcb',4)
  c.restore()
  b.line('M10 46 Q12 20 39 10 M72 79 Q80 74 85 64','#fffbd4',4.5)
  b.line('M57 9 L65 11','#ffffe1',3.5)
}

function crystal(b:Brush) {
  const {p}=b
  b.fill('M24 10 H76 L97 39 L50 94 L3 39Z',b.grad(25,13,63,88,p.light,p.color,p.deep),ink,4)
  b.fill('M5 38 L24 12 L31 38Z M50 94 L30 39 H70Z',p.shade)
  b.fill('M26 12 L48 12 L31 38Z M31 38 L50 13 L69 38Z',p.light)
  b.fill('M31 38 L50 13 L58 38Z M70 38 L76 12 L94 38Z',p.color)
  b.fill('M50 12 H76 L70 38Z M31 38 L48 84 L6 39Z',b.grad(36,14,35,79,p.color,p.light,p.color))
  b.fill('M50 91 L70 39 H94Z',p.deep)
  b.fill('M31 39 L47 80 L43 39Z M70 39 L56 81 L86 39Z','#ffffff66')
  b.line('M8 38 H91 M26 13 H48 L32 36',white,2.8)
}

function heart(b:Brush) {
  const {p}=b
  b.fill('M50 24 C31 -3 2 11 4 38 C5 57 26 75 46 90 Q50 94 54 90 C74 75 95 57 96 38 C98 11 69 -3 50 24Z',
    b.round(30,27,75,p.light,p.color,p.color,p.shade,p.deep),ink,3.8)
  b.fill('M8 40 L31 51 L50 88 Q20 68 8 40Z M69 51 L93 38 Q79 66 50 88Z',p.shade)
  b.fill('M31 51 L50 35 L69 51 L50 85Z','#ffffff30')
  b.fill('M50 36 L73 17 L69 51Z','#ffffff55')
  b.line('M14 41 Q11 28 23 22 M57 29 Q68 17 80 23',p.light,5)
  b.oval(23,24,9,5,white,undefined,0,-.52)
  b.line('M60 77 L72 67',p.rim,3)
}

function starGem(b:Brush) {
  const {p}=b
  b.fill(star,b.grad(42,5,64,87,p.light,p.color,p.shade),ink,4)
  b.fill('M50 8 L50 53 L35 34Z M8 40 L50 53 L27 61Z M25 89 L50 53 L50 79Z M50 53 L73 62 L76 89Z M50 53 L66 35 L92 39Z','#ffffff68')
  b.line('M13 40 L37 36 L49 12 M28 82 L30 69',p.light,4)
  b.oval(45,34,4,8,white,undefined,0,.36)
}

function orb(b:Brush) {
  const {p}=b
  b.oval(50,50,46,46,b.round(37,34,63,p.light,p.color,p.shade,p.deep),p.light,3)
  b.oval(50,50,40,40,b.round(51,58,46,white,p.rim,p.color+'00'))
  b.fill('M10 49 C21 80 81 66 89 38 C92 74 35 98 10 49Z','#ffffff55')
  b.fill('M15 32 Q39 0 75 19 C37 14 39 52 15 32Z','#ffffff87')
  b.oval(30,22,11,6,white,undefined,0,-.45)
  b.line('M65 88 Q83 79 88 60',p.rim,4)
  b.sparkle(53,54,21)
}

function flower(b:Brush) {
  const {ctx:c,p}=b
  b.fill('M49 58 Q18 51 6 87 Q36 91 49 69 Q79 93 96 75 Q80 51 49 58Z',
    b.grad(30,58,45,87,'#8bea80','#278e73'),ink,3)
  c.save()
  c.translate(50,48)
  const petal=b.grad(0,-44,0,-6,p.light,p.color,p.shade)
  for (let i=0;i<6;i++) {
    b.fill('M0 1 C-46 -28 -6 -58 12 -37 Q26 -17 0 1Z',petal,p.deep,3)
    b.line('M-12 -25 Q-13 -34 -5 -37','#ffffffa0',4)
    c.rotate(Math.PI/3)
  }
  c.restore()
  b.oval(50,48,18,18,b.round(44,40,24,'#fffad3','#ffdc42','#ff8a14'),'#813947',3)
  b.oval(45,42,6,4,white)
}

function key(b:Brush) {
  const {p}=b
  b.fill('M34 40 H91 Q96 40 96 47 V73 Q96 79 88 79 H81 V61 H71 V71 H60 V60 H34Z',
    b.grad(56,40,58,75,p.light,p.color,p.shade),ink,4)
  b.line('M45 46 H90',white,4)
  b.oval(28,50,25,32,b.grad(24,18,36,81,p.light,p.color,p.shade),ink,4)
  b.oval(28,50,13,17,p.deep,p.light,3)
  b.fill('M28 36 L37 49 L28 64 L19 49Z',b.grad(24,39,31,58,white,p.rim,p.color))
  b.line('M10 49 Q11 31 25 25',white,4)
}

function bolt(b:Brush) {
  const {p}=b
  b.fill('M50 1 C4 8 -10 38 50 99 C110 38 96 8 50 1Z',
    b.grad(50,0,50,100,p.light,p.color,p.color+'00'))
  b.fill('M50 8 Q10 22 50 71 Q90 22 50 8Z',white)
}

function spike(b:Brush) {
  const {p}=b
  b.fill('M6 80 L37 17 C42 5 56 3 62 16 L94 80 Q100 94 78 95 H22 Q0 95 6 80Z',
    b.grad(23,26,81,85,p.light,p.color,p.shade,p.deep),ink,4)
  b.fill('M53 11 Q55 54 35 87 L12 80 L41 18 Q46 10 53 11Z','#ffffff54')
  b.fill('M57 20 Q65 55 47 89 L87 82Z','#3819435c')
  b.line('M26 58 L42 25 Q45 19 49 19',white,5)
  b.fill('M12 79 Q47 87 88 79 Q100 83 93 93 Q53 101 7 93 Q1 84 12 79Z',
    b.grad(52,80,52,96,p.shade,p.deep),ink,3)
  b.line('M17 84 L34 86',p.light,3)
}

function ship(b:Brush,tick:number) {
  const {ctx:c,p}=b
  for (const side of [-1,1]) {
    c.save()
    c.translate(50,0)
    c.scale(side,1)
    c.save()
    c.translate(26,70)
    c.scale(1,.85+.14*Math.sin(tick*.83))
    b.fill('M-11 1 Q-10 18 0 31 Q11 18 11 1Z',b.grad(0,4,0,31,'#fffdb1','#ffa822','#ff4c45'))
    b.fill('M-6 2 L0 22 L7 2Z',white)
    c.restore()
    b.fill('M7 21 L36 52 L39 32 Q51 49 46 85 L27 72 L8 74Z',
      b.grad(15,28,37,76,p.light,p.color,p.shade,p.deep),ink,3.5)
    b.line('M41 46 L44 66 M19 51 L31 58',p.light,3)
    b.fill('M13 57 L32 59 L36 74 H14Z',p.deep,ink,3)
    b.line('M19 69 H32','#fff7a9',3.7)
    c.restore()
  }
  b.fill('M50 3 C62 9 76 50 65 71 L50 83 L35 71 C24 50 38 9 50 3Z',
    b.grad(29,45,70,50,p.color,p.light,white,p.color,p.shade),ink,4)
  b.fill('M50 18 Q64 34 58 52 L50 57 L42 52 Q36 34 50 18Z',
    b.grad(44,22,56,51,'#cafefe','#42defe','#2971bd','#38265d'),ink,3)
  b.line('M46 40 L49 29',white,3)
  b.fill('M46 65 H54 L50 74Z',p.deep)
}

function drone(b:Brush,tick:number) {
  const {ctx:c,p}=b
  for (const side of [-1,1]) {
    c.save()
    c.translate(50,0)
    c.scale(side,1)
    b.line('M18 26 L29 9',ink,6)
    b.oval(30,9,5,5,'#ff6653',ink,3)
    b.oval(37,71,8,11+Math.sin(tick*.6)*3,b.grad(37,65,37,86,white,p.color,p.color+'00'))
    b.fill('M26 38 Q41 26 46 46 L45 71 Q38 78 28 70Z',b.grad(33,38,47,72,p.light,p.color,p.shade),ink,4)
    b.line('M39 49 L40 60',p.light,3)
    c.restore()
  }
  b.fill('M30 71 L34 91 L47 77 L53 77 L66 91 L70 71Z',p.color,ink,4)
  b.fill('M13 51 C13 9 87 9 87 51 Q87 83 50 80 Q13 83 13 51Z',
    b.grad(47,17,52,78,p.light,p.color,p.shade,p.deep),ink,4)
  b.line('M25 34 Q32 24 48 24',white,3.5)
  b.fill('M22 49 C22 34 77 34 78 49 Q80 70 50 70 Q20 70 22 49Z','#21162e',p.light,2.3)
  b.oval(50,54,20,15,b.round(47,48,20,'#fff7a6','#ff4b4b','#aa1853','#511838'),ink,3)
  b.oval(50,54,10,11,'#2c1237')
  b.oval(45,49,4,4,white)
}

function rock(b:Brush) {
  const {p}=b
  b.fill('M9 38 L29 13 L60 5 L86 19 L96 54 L78 84 L54 95 L23 88 L4 61Z',
    b.grad(31,6,71,92,p.light,p.color,p.shade,p.deep),ink,4.5)
  b.fill('M12 39 L31 15 L59 8 L49 26Z M7 61 L11 42 L26 52 L23 83Z',p.light)
  b.fill('M50 26 L60 8 L84 21 L66 31Z M24 86 L54 91 L45 78 L26 64Z',p.rim)
  b.fill('M70 33 L85 23 L93 54 L78 73Z M24 57 L35 41 L47 45 L39 51Z',p.shade)
  b.fill('M55 92 L62 72 L79 71 L92 54 L76 82Z M66 31 L58 46 L64 54 L53 68 L60 54 L53 46Z',p.deep)
  b.line('M19 34 L33 18 L48 15','#ffffffa8',3.5)
}

function box(b:Brush) {
  const {p}=b
  b.fill('M13 4 H86 Q96 4 96 14 V85 Q96 96 85 96 H15 Q4 96 4 85 V14 Q4 4 13 4Z',
    b.grad(45,4,53,94,p.light,p.color,p.shade,p.deep),ink,4)
  b.fill('M17 16 H83 V82 H17Z',b.grad(50,17,50,86,p.deep,p.color),p.shade,3)
  b.line('M38 21 V78 M62 21 V78',p.deep,3)
  b.line('M16 17 L84 82 M16 82 L84 17',p.deep,16)
  b.line('M16 15 L84 80 M16 80 L84 15',b.grad(50,13,50,86,p.light,p.color,p.shade),11)
  b.line('M14 9 H84 M9 15 V67',p.light,3)
  for (const x of [14,86]) for (const y of [14,84]) {
    b.oval(x,y,6,6,b.grad(x,y-6,x,y+5,white,'#f9be55','#ae5319'),ink,2.5)
  }
}

function gate(b:Brush,tick:number) {
  const {p}=b
  b.fill('M8 91 V45 C8 -9 92 -9 92 45 V91Z',b.grad(17,10,83,89,p.light,p.color,p.shade),ink,4)
  b.fill('M21 90 V46 C21 5 79 5 79 46 V90Z',
    b.round(49,76,60,p.light,p.color,p.shade,p.deep,ink),p.deep,4)
  b.line('M25 85 V45 C25 10 75 10 75 45 V85',p.rim,2.7)
  b.fill('M4 38 H24 V48 H4Z M76 38 H96 V48 H76Z M4 83 H24 V92 H4Z M76 83 H96 V92 H76Z',
    b.grad(43,38,43,90,'#ffe982','#ef9224','#ffdb80'),ink,3)
  b.line('M13 54 V77 M84 54 V77',p.light,4)
  b.fill('M50 2 L61 12 L50 23 L39 12Z',b.grad(46,5,53,19,'#fff5ae','#f6a51e'),ink,3)
  b.oval(50,91,46,6,p.deep,ink,3)
  b.oval(50,89,36,3,p.light)
  b.sparkle(49,54,14+Math.sin(tick*.1)*3)
  b.sparkle(65,39,5)
}

export function paintSmoothSprite(ctx:Context,sprite:Sprite,theme:Theme,tick:number):void {
  const {x,y,w,h,color,shape,uid}=sprite
  if (shape==='bar') return
  ctx.save()
  ctx.translate(x-w*.5,y-h*.5)
  ctx.scale(w/100,h/100)
  ctx.lineJoin='round'
  ctx.lineCap='round'
  const b=new Brush(ctx,color,theme)
  switch (shape) {
    case 'hero': explorer(b,sprite,tick); break
    case 'ship': ship(b,tick); break
    case 'drone': drone(b,tick); break
    case 'coin': coin(b); break
    case 'diamond': crystal(b); break
    case 'star': starGem(b); break
    case 'heart': heart(b); break
    case 'orb': orb(b); break
    case 'rock': rock(b); break
    case 'flower': flower(b); break
    case 'key': key(b); break
    case 'box': box(b); break
    case 'bolt': bolt(b); break
    case 'gate': gate(b,tick); break
    case 'spike': spike(b); break
  }
  if (shape==='coin' || shape==='star' || shape==='diamond' || shape==='heart' || shape==='key') {
    const pulse=Math.sin(tick*.19+uid*1.97)
    if (shape==='key') b.sparkle(17,25,10+pulse*5)
    else b.sparkle(shape==='star'?66:78,shape==='star'?31:19,11+pulse*5)
    if (pulse<-.45) b.sparkle(17,74,-pulse*9)
  }
  ctx.restore()
}
