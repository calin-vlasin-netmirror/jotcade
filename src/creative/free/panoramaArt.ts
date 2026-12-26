import {random,turn} from '../../game3d/sculpt'
import type {backdropKinds} from './api'

type Kind=(typeof backdropKinds)[number]
type Brush=CanvasRenderingContext2D
type Ink=CanvasGradient|string
type Rng=()=>number
type Scene={c:Brush,r:Rng}
const W=1920,H=640
const {cos,sin,PI}=Math

function wash(c:Brush,y:number,to:number,...colors:string[]){
  const g=c.createLinearGradient(0,y,0,to)
  colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color))
  return g
}
function oval(c:Brush,ink:Ink,x:number,y:number,rx:number,ry=rx,angle=0){
  c.fillStyle=ink
  c.beginPath()
  c.ellipse(x,y,rx,ry,angle,0,turn)
  c.fill()
}
function shape(c:Brush,ink:Ink,...p:number[]){
  c.fillStyle=ink
  c.beginPath()
  for(let i=0;i<p.length;i+=2)c.lineTo(p[i],p[i+1])
  c.fill()
}
function glow(c:Brush,x:number,y:number,size:number,color:string){
  const g=c.createRadialGradient(x,y,0,x,y,size)
  g.addColorStop(0,color)
  g.addColorStop(1,color.slice(0,7)+'00')
  c.fillStyle=g
  c.fillRect(x-size,y-size,size*2,size*2)
}

// Repaint edge-crossing features using the same seed on the opposite side.
function wrap(scene:Scene,x:number,margin:number,draw:(x:number,r:Rng)=>void){
  const seed=scene.r()*4294967296
  draw(x,random(seed))
  if(x<margin)draw(x+W,random(seed))
  if(x>W-margin)draw(x-W,random(seed))
}
function wave(x:number,cycles:number,offset=0){
  return sin(turn*cycles*x/W+offset)
}
function ridge(c:Brush,ink:Ink,line:(x:number)=>number,step=4){
  c.beginPath()
  c.moveTo(0,H)
  for(let x=0;x<=W;x+=step)c.lineTo(x,line(x))
  c.lineTo(W,H)
  c.fillStyle=ink
  c.fill()
}
function stars({c,r}:Scene,n:number,h:number){
  for(let i=0;i<n;i++){
    const x=r()*W,y=r()*h
    const a=r()**4
    if(a>.92){
      glow(c,x,y,9,'#b7efff51')
      shape(c,'#d2faffbb',x-5,y,x-.75,y-.75,x,y-7,x+.75,y-.75,x+5,y,x+.75,y+.75,x,y+7,x-.75,y+.75)
    }
    oval(c,a>.35?'#fffbe5dd':i%2?'#8fdfff88':'#e3a2f68f',x,y,.48+a)
  }
}
function rays(c:Brush,x:number,y:number,length:number,tint:string,r:Rng){
  const fade=tint.slice(0,7)+'00'
  const gradient=wash(c,y,y+length,fade,tint,fade,fade)
  for(let i=0;i<17;i++){
    const slope=(r()-.67)*.83
    const size=3+r()**2*45
    shape(c,gradient,x+slope*240,y,x+slope*240+size,y,
      x+slope*length+size*2,y+length,x+slope*length,y+length)
  }
}

function aurora(scene:Scene,near:boolean){
  const {c,r}=scene
  if(!near){
    c.fillStyle=wash(c,0,410,'#090c2c','#1f2354','#2d4582','#4790b5','#fec5d5')
    c.fillRect(0,0,W,H)
    glow(c,1320,184,222,'#b146ae88')
    glow(c,538,256,225,'#2dd8c26a')
    c.globalCompositeOperation='screen'
    for(let i=0;i<2;i++){
      const curtain=wash(c,-1,.28,'#341e9d00',i?'#2d457344':'#69328844',i?'#24d79aaa':'#67448eb0','#94fffecd','#42eae500')
      c.fillStyle=curtain
      for(let x=0;x<W;x+=2){
        const y=218+wave(x,2,i*3)*53+wave(x,5,i)*29+wave(x,8,i)*13+wave(x,17)*6+i*57
        const h=158+wave(x,7)*50+wave(x,13,i)*14+r()*27
        c.save()
        c.translate(x,y)
        c.scale(1,h)
        c.globalAlpha=.47+r()*.23+wave(x,8)*.15
        c.fillRect(0,-1,2,1.28)
        c.restore()
      }
    }
    c.globalCompositeOperation='source-over'
    stars(scene,730,300)
    const moon=1292
    glow(c,moon,211,110,'#b2edff72')
    oval(c,wash(c,175,247,'#ffffff','#d7fff9','#b9d8fc'),moon,211,36)
    for(let i=0;i<24;i++){
      const a=r()*turn,d=r()*26
      oval(c,'#84b6cc42',moon+cos(a)*d,211+sin(a)*d,r()**3*6+1)
    }
    for(let i=0;i<2;i++){
      const line=(x:number)=>322+i*50+wave(x,4,2*i)*28+wave(x,8,i)*17+wave(x,20)*9+wave(x,51,i)*5+wave(x,155)*2
      ridge(c,wash(c,265,413,i?'#1d3264':'#39538e',i?'#32597d':'#828ec2'),line,2)
      for(let x=0;x<W;x+=6){
        const y=line(x)
        const snow=Math.max(0,320+i*50-y)
        if(line(x+6)>y||snow>8){
          shape(c,i?'#87dff480':'#d7f4ffac',x,y,x+6,line(x+6),x-5,y+3+snow*r()*.48)
          shape(c,'#aff7ff1e',x,y,x-16,y+snow+8,x-5,y+snow*.5)
        }
      }
    }
    c.fillStyle=wash(c,395,H,'#6aaac5','#293d73','#11203a')
    c.fillRect(0,395,W,H-395)
    for(let i=0;i<48;i++){
      const y=395+i*1.7
      c.fillStyle='#c7f5ff57'
      c.fillRect(moon-29+r()*35,y,4+r()*43,1+r())
    }
    for(let i=0;i<380;i++) {
      c.fillStyle=i%2?'#bbf3ff55':'#171e5044'
      c.fillRect(W*r(),395+101*r(),2+r()*33,.5+r())
    }
  }else{
    const line=(x:number)=>477+wave(x,3,1)*39+wave(x,5)*11+wave(x,8)*6+wave(x,32)*4
    ridge(c,wash(c,412,H,'#132f50','#09102a'),line)
    for(let i=0;i<210;i++){
      const base=r()*W
      wrap(scene,base,40,(x,r)=>{
        const y=line(x)+7,h=27+r()**3*125
        const ink=r()>.42?'#0d1e39':'#132946'
        for(let j=1;j<=6;j++){
          const v=y-h+h*j*.154,b=h*(.03+j*.024)
          shape(c,ink,x,v-h*.25,x-b,v+4,x,v,x+b,v+4)
          shape(c,'#4886ae85',x,v-h*.25,x-b*.83,v,x-b*.27,v-h*.08)
        }
        if(r()>.88){
          const v=y-17+r()*56
          glow(c,x,v,7,'#ffae5a81')
          oval(c,'#ffdf84',x,v,1.2)
        }
      })
    }
  }
}

function grove(scene:Scene,near:boolean){
  const {c,r}=scene
  if(!near){
    c.fillStyle=wash(c,0,H,'#183959','#87c983','#ffdd96','#458778','#1b4f53')
    c.fillRect(0,0,W,H)
    for(const x of [246,1153,1685]){
      glow(c,x,200,235,'#fff891cc')
      glow(c,x,200,106,'#fffdde')
    }
    ridge(c,wash(c,286,498,'#619d6e','#99c880'),x=>353+wave(x,2)*27+wave(x,6)*37+wave(x,14)*17+wave(x,79)*3)
    ridge(c,wash(c,361,490,'#297465','#6ead77'),x=>402+wave(x,5)*41+wave(x,11)*15+wave(x,56)*7)
  }
  for(let i=0;i<(near?7:23);i++){
    const pos=near?[14,302,799,850,1390,1485,1876][i]:i*W/23+r()*24
    wrap(scene,pos,220,(x,r)=>{
      const lean=(r()-.5)*76
      const trunk=near?16+r()*32:5+r()*27
      const ink=near?'#102f37':'#19524f55'
      const top=r()*122
      c.beginPath()
      c.moveTo(x-trunk*1.9,H)
      c.bezierCurveTo(x+lean-trunk,405,x-lean-trunk,234,x-trunk,-10)
      c.lineTo(x+trunk,-10)
      c.bezierCurveTo(x-lean+trunk*.64,234,x+lean+trunk,405,x+trunk*2,H)
      c.fillStyle=ink
      c.fill()
      c.save()
      c.clip()
      for(let k=0;k<10;k++){
        const u=x+(r()-.5)*trunk*2
        c.strokeStyle=near?'#34916937':'#42866a33'
        c.lineWidth=1+r()*4
        c.beginPath()
        c.moveTo(u,H)
        c.bezierCurveTo(u+lean,405,u-lean,234,u,-10)
        c.stroke()
      }
      c.restore()
      for(const side of [-1,1]){
        const end=x+side*(55+r()*60)
        c.strokeStyle=ink
        c.lineWidth=trunk*.62
        c.beginPath()
        c.moveTo(x-lean*.33,178)
        c.quadraticCurveTo(x+side*45,top+44,end,top)
        c.stroke()
        for(let j=0;j<18;j++){
          const u=end+(r()-.6)*110,y=top-32+r()*95
          oval(c,near?'#154539':'#33765683',u,y,22+r()*24,16+r()*22)
          for(let k=0;k<6;k++)oval(c,near?'#348156b0':'#91cc6a99',u+r()*55-30,y+21,3+r()*8,3+r()*5,r())
        }
      }
      if(near){
        for(let j=0;j<32;j++){
          const u=(r()-.5)*190
          oval(c,j%2?'#17574a':'#217255',x+u,502+r()*128,6+r()*10,21+r()*48,u*.014)
        }
      }
    })
  }
  if(!near){
    for(const x of [480,1137,1680])rays(c,x,4,640,'#fff4af52',r)
    c.fillStyle=wash(c,150,513,'#98d49200','#bdf79874','#7ecf8a00')
    c.fillRect(0,150,W,363)
  }else{
    ridge(c,wash(c,440,H,'#093d36','#091c2a'),x=>542+wave(x,3)*58+wave(x,13)*13+wave(x,111)*5)
    for(let i=0;i<34;i++){
      const x=30+r()*(W-60),y=542+wave(x,3)*58+wave(x,13)*13
      const s=2+r()**2*12
      c.fillStyle='#e8be88'
      c.fillRect(x-s*.22,y-s, .44*s,1.21*s)
      oval(c,'#e06a47',x,y-s,s,s*.59)
      oval(c,'#ffc86f',x-s*.38,y-s*1.22,s*.22,s*.11,-.3)
    }
    for(let i=0;i<140;i++){
      const x=r()*W,y=170+r()*410
      glow(c,x,y,10,'#efff6c77')
      oval(c,'#ffffaa',x,y,.7+r()*1.6)
    }
  }
}

function reef(scene:Scene,near:boolean){
  const {c,r}=scene
  if(!near){
    c.fillStyle=wash(c,0,H,'#94eacf','#15a2b1','#1969a0','#183766','#111239')
    c.fillRect(0,0,W,H)
    for(let i=0;i<490;i++){
      const x=r()*W,y=r()*141
      oval(c,'#adfaeb30',x,y,r()*58+2,r()*1.45+.5,wave(x,11)*.062)
    }
    for(const x of [385,889,1500]){
      glow(c,x,32,276,'#aafde576')
      rays(c,x,-131,676,'#acfffc42',r)
    }
    for(let i=0;i<2;i++)ridge(c,wash(c,240,555,i?'#164575':'#177899','#161846'),x=>393+66*i+wave(x,3,i)*49+wave(x,5)*28+wave(x,15)*13+wave(x,54)*9)
    for(const x of [292,796,1230,1750]){
      const y=170+r()*143
      for(let i=0;i<22;i++){
        const u=x+r()*187,v=y+r()*56+sin(u*.021)*28
        const s=r()*8+3
        oval(c,'#093e5ebc',u,v,s,s*.37)
        shape(c,'#093e5ebc',u-s*.6,v,u-s*1.4,v-s*.47,u-s*1.4,v+s*.47)
      }
    }
  }else{
    for(const x of [245,682,734,1265,1673]){
      const y=112+r()*183,s=11+r()*15
      glow(c,x,y,s*2.62,'#c1a8ff4b')
      c.strokeStyle=wash(c,y,y+3*s,'#ffcdffb1','#f3beff11')
      c.lineWidth=1.3
      for(let j=-4;j<=4;j++){
        const u=x+j*s*.18
        c.beginPath()
        c.moveTo(u,y)
        c.bezierCurveTo(u+s*.6,y+s,u-s,y+2*s,u+s*.25,y+(2+r())*s)
        c.stroke()
      }
      c.fillStyle=wash(c,y-s,y,'#ffdeffca','#ffc6f447')
      c.beginPath()
      c.ellipse(x,y,s,s,0,PI,turn)
      c.fill()
      oval(c,'#ffc7ff99',x,y,s,s*.22)
      oval(c,'#ffffff93',x-s*.39,y-s*.67,s*.28,s*.115,-.58)
    }
    function branch(x:number,y:number,a:number,len:number,steps:number,ink:string){
      const u=x+sin(a)*len,v=y-cos(a)*len
      c.strokeStyle=ink
      c.lineWidth=.9+steps*1.4
      c.lineCap='round'
      c.beginPath()
      c.moveTo(x,y)
      c.lineTo(u,v)
      c.stroke()
      if(steps>1){
        branch(u,v,a-r()*.74,len*.78,steps-1,ink)
        branch(u,v,a+r()*.74,len*.79,steps-1,ink)
      }else oval(c,'#ffc877',u,v,1.6)
    }
    for(let i=0;i<15;i++){
      const x=155+i*111,y=510+wave(x,3,1)*50
      branch(x,y,0,23+r()*28,6,i%2?'#cf538d':'#766db1')
    }
    ridge(c,wash(c,423,H,'#153066','#090f2a'),x=>469+wave(x,3,1)*50+wave(x,15)*12+wave(x,79)*6)
    const bank=(x:number)=>507+wave(x,3,1)*50+wave(x,17)*11+wave(x,51)*6+wave(x,111)*2
    for(let i=0;i<36;i++){
      const x=40+r()*(W-80),y=bank(x)
      for(let j=0;j<6;j++){
        const u=x+(j-2.5)*5,v=y-6-r()**2*48,w=1.6+r()*1.4
        shape(c,wash(c,v,y+12,'#42b9bc','#1c4275'),u-w,v,u+w,v,x+8,y+30,x-8,y+30)
        oval(c,'#69fbdf',u,v,w,1.4)
        oval(c,'#146575',u,v,w*.61,.85)
      }
    }
    ridge(c,wash(c,435,H,'#0d2857','#080b27'),bank)
    for(let i=0;i<110;i++){
      const x=24+r()*(W-48),y=bank(x)+12+r()*46
      oval(c,i%2?'#193e6991':'#070f2fa8',x,y,r()*14+3,r()*6+2)
    }
    for(let i=0;i<124;i++){
      const x=r()*W,y=r()*H,b=.5+r()**6*7
      oval(c,'#bcfff839',x,y,b)
      oval(c,'#d3ffffb3',x-b*.24,y-b*.42,b*.21)
      if(b>4)glow(c,x,y,b*3,'#5af8e82a')
    }
  }
}


function dunes(scene:Scene,near:boolean){
  const {c,r}=scene
  if(!near){
    c.fillStyle=wash(c,0,430,'#47346a','#ac5480','#f99069','#ffbd73','#ffeea2')
    c.fillRect(0,0,W,H)
    const sun=712
    glow(c,sun,231,294,'#ffbe55dc')
    glow(c,sun,231,161,'#fff392')
    oval(c,wash(c,148,314,'#fffce6','#ffef9a','#ffc265'),sun,231,83)
    for(const x of [590,1245]){
      for(let i=0;i<6;i++){
        const v=152+r()*80,u=x+r()*183-30
        c.lineWidth=2
        c.strokeStyle='#4a2050b2'
        c.beginPath()
        c.moveTo(u-8,v-r()*5)
        c.quadraticCurveTo(u-1,v-4,u,v+2)
        c.quadraticCurveTo(u+2,v-4,u+8,v-r()*5)
        c.stroke()
      }
    }
    for(let i=0;i<36;i++){
      const x=125+r()*(W-250),y=104+r()*176
      oval(c,'#fff2b234',x,y,r()*123+4,r()*2+.5)
    }
    for(let i=0;i<2;i++){
      const line=(x:number)=>324+42*i+wave(x,4,i*2)*31+wave(x,10,i)*14+wave(x,18,3*i)*7
      const color=wash(c,225,406,i?'#864359':'#bc6261',i?'#e8875e':'#ffc579')
      for(let j=0;j<14;j++){
        const x=85+r()*(W-170),y=line(x)-12,w=15+r()*35,h=21+r()**2*120
        shape(c,color,x-w*1.4,y+150,x-w,y-h*.61,x-w*.8,y-h*.7,x-w*.7,y-h,x+w*.54,
          y-h,x+w*.6,y-h*.6,x+w*.8,y-h*.56,x+w*1.55,y+150)
        shape(c,'#ffbf6e71',x-w*.64,y-h,x-w*.52,y-h,x-w*.6,y-h*.44,x-w*.75,y-h*.67)
        shape(c,'#6123553b',x+w*.24,y-h,x+w*.51,y-h,x+w*.55,y-h*.59,x+w*.79,y-h*.55,x+w*.94,y+69,x+w*.45,y+64)
      }
      ridge(c,color,line)
    }
  }else{
    for(let i=0;i<4;i++){
      const y=388+52*i
      const line=(x:number)=>y+wave(x,2,i*1.69)*47+wave(x,4,i)*28
      ridge(c,wash(c,y-40,y+82,['#fb9b4d','#ee7b53','#b64650','#602c56'][i],['#d66e5c','#a93e4f','#782d52','#24163f'][i]),line)
      c.beginPath()
      for(let x=0;x<=W;x+=4)c.lineTo(x,line(x))
      c.strokeStyle='#ffda7e9c'
      c.lineWidth=1.7
      c.stroke()
      for(let x=W;x>=0;x-=4)c.lineTo(x,line(x)+Math.max(0,Math.min(52,(line(x-5)-line(x))*33)))
      c.fillStyle='#4b18502e'
      c.fill()
    }
    for(let i=0;i<96;i++){
      c.fillStyle='#ffdc84a1'
      c.fillRect(r()*W,310+186*r(),1+r()*8,.9)
    }
  }
}

function planet(c:Brush,x:number,y:number,s:number,a:number,ice:boolean,r:Rng){
  c.save()
  c.translate(x,y)
  c.rotate(a)
  c.scale(s,s)
  const glowColor=ice?'#68e9ff':'#ffc47d'
  glow(c,0,0,1.76,glowColor+'64')
  function rings(near:boolean){
    for(let i=0;i<38;i++){
      if(i===6||i===24)continue
      const radius=1.21+i*.019
      c.strokeStyle=i%7===0?'#dff8ffb8':i<23?glowColor+'82':glowColor+'4f'
      c.lineWidth=i%7===0?.021:.012
      c.beginPath()
      c.ellipse(0,0,radius,radius*.21,0,near?0:PI,near?PI:turn)
      c.stroke()
    }
  }
  if(ice)rings(false)
  c.save()
  oval(c,wash(c,-1,1,...ice?['#abffff','#1fc9ff','#292b77']:['#fff699','#ff8d62','#9a3e7a']),0,0,1)
  c.clip()
  for(let i=0;i<64;i++){
    const t=r()*2-1
    c.lineWidth=.006+r()**3*.08
    c.strokeStyle=i%3===0?'#ffddf347':'#2d12433a'
    c.beginPath()
    c.moveTo(-1,t)
    c.quadraticCurveTo(0,t+.38,1,t)
    c.stroke()
  }
  const shade=c.createRadialGradient(-.71,-.87,0,-.48,-.49,1.64)
  shade.addColorStop(0,'#fff9dbaf')
  shade.addColorStop(.32,'#42166418')
  shade.addColorStop(.63,'#17144acc')
  shade.addColorStop(1,'#0d0f2e')
  oval(c,shade,0,0,1)
  c.strokeStyle=glowColor+'a8'
  c.lineWidth=.028
  c.stroke()
  c.restore()
  if(ice)rings(true)
  glow(c,-.75,-.65,.34,'#fffad679')
  c.restore()
}
function orbit(scene:Scene,near:boolean){
  const {c,r}=scene
  if(!near){
    c.fillStyle=wash(c,0,H,'#040922','#1d1543','#342168','#111437','#060920')
    c.fillRect(0,0,W,H)
    c.globalCompositeOperation='screen'
    for(let i=0;i<265;i++){
      const x=r()*W,y=308+wave(x,2)*73+wave(x,3)*56+wave(x,11)*17+(r()-.5)*160
      const ink=x>960?'#dc52a316':'#357fe91c'
      wrap(scene,x,126,(x,r)=>glow(c,x,y,18+r()*105,ink))
    }
    c.globalCompositeOperation='source-over'
    stars(scene,1620,H)
    planet(c,693,232,106,-.37,true,r)
    planet(c,1303,212,62,.23,false,r)
    planet(c,1208,276,19,.04,false,r)
    planet(c,190,285,49,.24,false,r)
    for(let i=0;i<4;i++){
      const x=223+i*442,y=117+r()*172
      const trail=c.createLinearGradient(x,y,x+127,y-75)
      trail.addColorStop(0,'#eff9ffeb')
      trail.addColorStop(1,'#4688df00')
      shape(c,trail,x,y,x+126,y-76,x+127,y-73)
      glow(c,x,y,14,'#95deffa0')
    }
  }else{
    for(let i=0;i<108;i++){
      const x=r()*W,y=456+wave(x,2,2)*91+wave(x,4)*60+(r()-.5)*150
      wrap(scene,x,60,(x,r)=>{
        const s=2+r()**4*46
        c.save()
        c.translate(x,y)
        c.scale(s,s)
        c.rotate(r()*.65)
        shape(c,'#171d42',-.9,-.3,-.22,-.86,.74,-.68,1,.04,.5,.8,-.57,.66)
        shape(c,'#343067',-.9,-.3,-.35,-.01,-.57,.66)
        shape(c,'#72508d',-.9,-.3,-.22,-.86,.74,-.68,-.35,-.01)
        shape(c,'#3d3d7b',-.35,-.01,.74,-.68,1,.04)
        shape(c,'#ec959e',-.9,-.3,-.22,-.86,.74,-.68,-.23,-.72)
        c.restore()
      })
    }
  }
}

function skyline(scene:Scene,near:boolean){
  const {c,r}=scene
  if(!near){
    c.fillStyle=wash(c,0,410,'#151340','#4a287b','#bb4a92','#ff8982','#ffd098')
    c.fillRect(0,0,W,H)
    stars(scene,327,204)
    const sun=1064
    glow(c,sun,203,209,'#ff7d59ad')
    oval(c,wash(c,136,270,'#ffec99','#ff8f5b','#ff465e'),sun,203,67)
    for(let i=0;i<10;i++){
      c.fillStyle='#ca528996'
      c.fillRect(sun-67,188+i*9,134,1+i*.58)
    }
    for(let i=0;i<104;i++){
      const x=r()*W,y=278+wave(x,3)*35-r()**3*127
      c.fillStyle='#8f4283'
      const w=8+r()*33
      c.fillRect(x,y,w,H-y)
      if(x+w>W)c.fillRect(x-W,y,w,H-y)
    }
  }
  const middle=near?433:331
  const colors=near?['#192349','#141331','#2a1b4e']:['#532c70','#38215d','#693870']
  for(let i=0;i<(near?27:42);i++){
    const x=i*W/(near?27:42)
    wrap(scene,x,92,(x,r)=>{
      const w=near?47+r()*53:25+r()*35
      const y=middle+wave(x,3,near?0:1)*38-r()**2*(near?142:200)
      const color=colors[Math.floor(r()*colors.length)]
      const neon=r()>.55?'#64ebff':'#ff729c'
      c.fillStyle=color
      c.fillRect(x-w*.5,y,w,H-y)
      c.fillRect(x-w*.36,y-w*.16,w*.47,w*.23)
      if(y<middle-73){
        const u=x-w*.16
        c.fillRect(u,y-45,2,45)
        glow(c,u+1,y-45,9,'#ff486c')
        oval(c,'#ffd6c0',u+1,y-45,1.6)
      }
      c.fillStyle='#100c37a7'
      c.fillRect(x+w*.2,y,w*.3,H-y)
      const unit=near?11:7
      for(let k=0;k<14;k++){
        const v=y+6+unit*k
        if(v>H)break
        c.fillStyle=k%4?'#ffd589ba':neon
        if(r()<.12)c.fillRect(x-w*.42,v,w*.54,2)
        else for(let j=0;j<w*.6/unit;j++){
          if(r()<.44)c.fillRect(x-w*.42+j*unit,v,unit*.48,unit*.32)
        }
      }
      if(i%4===0){
        c.fillStyle=neon
        c.fillRect(x+w*.25,y+3,1.6,w*1.33)
        glow(c,x+w*.25,y+3,28,neon+'5e')
      }
    })
  }
  c.fillStyle=near?wash(c,425,H,'#14102c00','#0c1028'):wash(c,182,426,'#ed6b9900','#bc5095be')
  c.fillRect(0,near?425:182,W,H)
  if(near){
    const track=(x:number)=>482+wave(x,2)*28+wave(x,4)*17
    c.fillStyle='#101132'
    for(let i=0;i<12;i++)c.fillRect(i*W/12,track(i*W/12),12,H)
    for(const [j,ink] of ['#100f2d','#543272','#100f2d','#ff4d97'].entries()){
      c.beginPath()
      for(let x=0;x<=W;x+=4)c.lineTo(x,track(x)-(j===3?6:0))
      c.lineWidth=[18,13,9,1.5][j]
      c.strokeStyle=ink
      c.stroke()
    }
    for(let i=0;i<13;i++){
      const x=100+r()*(W-200),y=track(x)-10
      const tilt=Math.atan2(track(x+5)-track(x-5),10)
      glow(c,x,y,13,'#6dceff8a')
      oval(c,'#9ceafa',x-8*cos(tilt),y-8*sin(tilt),12,1,tilt)
      oval(c,'#f7feff',x,y,1.9)
    }
  }
}

const artists={aurora,grove,reef,dunes,orbit,skyline}

// Packed far and near layers. Keep generation independent of canvas size,
// game RNG and wall clock so a gallery card matches the playable version.
export function paintPanorama(kind:Kind,small:boolean){
  const canvas=document.createElement('canvas')
  const scale=small ? .7 : 1
  canvas.width=W*scale
  canvas.height=H*2*scale
  const c=canvas.getContext('2d')!
  c.scale(scale,scale)
  for(const near of [false,true]){
    c.save()
    if(near)c.translate(0,H)
    c.beginPath()
    c.rect(0,0,W,H)
    c.clip()
    artists[kind]({c,r:random(near?1331:501)},near)
    c.restore()
  }
  return canvas
}
