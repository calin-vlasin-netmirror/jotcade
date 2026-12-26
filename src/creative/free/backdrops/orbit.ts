import type {Paint} from './paint'

export function orbit(p:Paint){
  const {c,backdrop,range,choice,glow,oval,path,rect,polygon,vertical,gradient,stars}=p
  backdrop('#110d32','#151649','#0d1741','#0c1234','#040d20')
  glow('#4b216583',130,170,432)
  glow('#1769b161',857,292,386)
  // Braided filaments and luminous dust in a tilted nebula.
  c.save()
  c.translate(185,176)
  c.rotate(-.72)
  for(let i=0;i<145;i++){
    const x=range(-471,397),y=range(-99,80)+Math.sin(x*.021)*18
    const r=range(30,126)
    glow(choice(['#774dff37','#9045e82f','#b239c939','#245fee48','#d465ba33']),x,y,r,range(.25,1))
  }
  for(let i=0;i<65;i++){
    const x=range(-418,309),y=range(-52,48)+Math.sin(x*.031)*15
    const k=range(33,210)
    path(choice(['#eb9af330','#2e12644d','#847aff3d','#12205f5f']),
      `M${x} ${y}q${k*.41} 17 ${k} -10q${-k*.47} ${range(24,56)} ${-k} 10`)
    glow('#ff889e34',x+33,y+6,range(18,72),.48)
  }
  for(let i=0;i<750;i++){
    const x=range(-449,389),y=range(-126,126)
    oval(choice(['#ffceb57c','#ccdcff70','#c8daff9e']),x,y,range(.12,.75))
  }
  c.restore()
  stars(784,540)
  for(const [x,y,r] of [[266,121,30],[122,225,21],[913,280,28],[358,442,16],[505,43,15]]){
    glow('#a7cfffda',x,y,r)
    oval('#e8f3ff',x,y,r*.57,.48)
    oval('#f4fcff',x,y,.54,r*.66)
    oval('#ffffff',x,y,r*.064)
  }

  c.save()
  c.translate(748,142)
  c.rotate(-.36)
  glow('#785dffb0',0,0,217)
  glow('#ff9579ab',-73,-67,146)
  // Draw annular arcs separately so the planet eclipses the far ring.
  function rings(front:boolean){
    c.save()
    // On the second pass restore just the arc obscuring the globe.
    if(front){
      c.beginPath();c.arc(0,0,101,0,Math.PI);c.clip()
    }
    const g=gradient(-200,0,199,0,'#82eaff','#fcb3ca','#8a6ef8','#4ac4ee')
    for(const [radius,width,alpha] of [[147,31,.28],[137,16,.51],[147,2,.9],[162,4,.66],[171,11,.42],[180,2,.85],[194,4,.38],[211,1,.56]]){
      c.globalAlpha=alpha
      c.beginPath()
      c.ellipse(0,0,radius,radius*.204,0,0,Math.PI*2)
      c.strokeStyle=g
      c.lineWidth=width
      c.stroke()
    }
    c.restore()
  }
  rings(false)
  c.save()
  c.beginPath();c.arc(0,0,101,0,Math.PI*2);c.clip()
  rect(vertical(-101,101,'#fee8c0','#ffb692','#e16c9b','#8d47a7','#453a9c','#261463'),-102,-102,204,204)
  for(let i=0;i<38;i++){
    const y=range(-104,97)
    const h=range(1,10)
    const amp=17-Math.abs(y)*.15
    const start=102-Math.abs(y)*.5
    const d=`M${-start} ${y}q${start} ${amp*2} ${start*2} 0v${h}q${-start} ${amp*2} ${-start*2} 0Z`
    path(choice(['#ffe9976f','#bb3d745b','#ffb76e57','#4c2d9f4d','#ffd1bf68']),d)
  }
  oval('#ffd8ad97',-32,-20,17,5,.08)
  oval('#d85a8c',-32,-20,12,3,.08)
  oval('#ff9b8d',-35,-20,8,1,.08)
  const shade=c.createRadialGradient(-87,-72,3,-78,-68,198)
  shade.addColorStop(0,'#fff6ca80');shade.addColorStop(.32,'#ffefb000')
  shade.addColorStop(.68,'#200957a8');shade.addColorStop(1,'#071343')
  rect(shade,-102,-102,204,204)
  path('#100b4092','M-103 19Q-21 82 103 34L100 49Q-13 103 -103 19Z')
  const edge=c.createRadialGradient(0,0,82,0,0,102)
  edge.addColorStop(0,'#458bfa00')
  edge.addColorStop(.86,'#9c5bff36')
  edge.addColorStop(1,'#efb8ffb9')
  rect(edge,-102,-102,204,204)
  c.restore()
  path('#fff7cb','M-96 -34Q-71 -106 17 -100Q-67 -98 -96 -34Z')
  rings(true)
  glow('#fff0b9e8',-99,23,39,.38)
  glow('#65bafddd',124,18,62,.56)
  c.restore()
  function moon(x:number,y:number,r:number,tint:string){
    glow(tint+'85',x,y,r*1.74)
    const g=c.createRadialGradient(x+r*.28,y+r*.42,r*.23,x,y,r)
    g.addColorStop(0,'#12143c')
    g.addColorStop(.72,'#26246c')
    g.addColorStop(1,tint)
    oval(g,x,y,r)
    for(let i=0;i<17;i++){
      const a=range(-3,3),d=range(.36,.81)*r
      oval('#18114772',x+Math.sin(a)*d,y+Math.cos(a)*d,range(.02,.14)*r)
    }
  }
  moon(606,84,18,'#ffddae')
  moon(861,229,9,'#93f4ff')
  moon(117,336,52,'#8cdcff')
  glow('#76e7ffe1',96,289,23,.24)

  // Faceted, broken debris, lit on the edge facing the gas giant.
  function meteor(x:number,y:number,s:number,a:number){
    c.save()
    c.translate(x,y);c.rotate(a);c.scale(s,s)
    path('#080e26','M-1 .41L-.82 -.32L-.31 -.87L.21 -.8L.53 -.59L.83 -.42L1 .27L.73 .74L-.04 .96L-.69 .68Z')
    path('#212658','M-.82 -.32L-.31 -.87L.21 -.8L.53 -.59L.83 -.42L.53 -.18L-.05 -.27L-.25 .17Z')
    path('#403c7b','M-.31 -.87L.21 -.8L.53 -.59L.83 -.42L.64 -.37L.33 -.46L.19 -.27Z')
    path('#716db8','M-.31 -.87L.21 -.8L.53 -.59L.83 -.42L.39 -.59L.12 -.68Z')
    path('#202655','M.83 -.42L1 .27L.73 .74L.78 .31L.66 .19Z')
    path('#12153c','M-.83 -.28L-.25 .16L.28 .26L.56 .52L-.16 .71L-.69 .64Z')
    path('#7478ed','M-.82 -.32L-.31 -.87L-.58 -.59L-.61 -.48Z')
    path('#a1edff','M-.31 -.87L.21 -.8L.38 -.68L.14 -.75Z')
    if(s>26){
      path('#546cec','M-.18 -.48L-.02 -.43L.12 .01L.49 .13L.14 .1L.04 .26L.09 .04L-.05 -.41Z')
      path('#39dfff','M-.08 -.49L.14 .1L.39 .13L.13 .2L.11 .14Z')
      glow('#8498ef8e',.12,.09,.28)
      for(let i=0;i<24;i++){
        const x=range(-.67,.64),y=range(-.31,.41)
        polygon(choice(['#15183795','#ad86ff40','#046c967a']),[x,y,x+.11,y-.04,x+.07,y+.05])
      }
    }
    c.restore()
  }
  for(let i=0;i<39;i++){
    const x=range(0,960),y=range(402,551)-Math.pow((x-480)/384,2)*101
    meteor(x,y,range(1,10),range(-1.5,.21))
  }
  for(const [x,y,s,a] of [[61,476,102,.52],[177,511,61,.19],[249,448,19,.06],[926,420,100,-.68],[840,521,78,-.17],[768,438,24,-.31],[689,472,16,-.91],[46,235,26,.63]]){
    meteor(x,y,s,a)
  }
}
