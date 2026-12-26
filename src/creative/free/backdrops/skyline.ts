import type {Paint} from './paint'

export function skyline(p:Paint){
  const {c,backdrop,vertical,gradient,range,random,choice,glow,oval,path,rect,polygon,stars}=p
  backdrop('#151442','#4b307d','#ba4f89','#ee8084','#331961')
  stars(136,196)
  glow('#4a87ef6b',157,131,243)
  glow('#f95c8992',788,134,178)
  glow('#fd8f867c',427,287,278,.61)
  // A luminous city in the last minutes before the rain.
  oval(vertical(59,181,'#ffe7bc','#ffb198','#ed748f'),788,128,70)
  for(let i=0;i<4;i++){
    rect('#d76691',694,127+14*i,183,i+1)
  }
  for(let i=0;i<27;i++){
    const x=range(-100,935),y=range(34,203),k=range(36,192)
    polygon(choice(['#f09cd236','#995bba5a','#f7b8e130']),
      [x,y,x+k*.29,y-3,x+k*.43,y-9,x+k*.69,y-10,x+k*.72,y-6,x+k,y-4,x+k*.68,y+1,x+k*.24,y+3])
  }
  // The towers are projected as three layers. Distant glass only catches
  // the sky while nearer structures have lit windows and dark returns.
  function tower(x:number,y:number,w:number,depth:number){
    const h=531-y
    const shade=['#753e789b','#442d66','#1d2455'][depth]
    const facade=depth===0?vertical(y,342,'#834985','#b06298'):
      depth===1?vertical(y,384,'#493677','#83497d'):vertical(y,492,'#22215a','#3e2e68')
    rect(facade,x,y,w,h)
    rect(shade,x,y,w*.29,h)
    const neon=choice(['#29e7fe','#ff62a6','#aea0ff','#ffc190'])
    if(random()<.66)rect(shade,x+w*.14,y-9,w*.4,10)
    if(random()<.58){
      rect(shade,x+w*.27,y-31,1.4,28)
      oval('#ff6b80',x+w*.27,y-31,1.6)
      glow('#ff435991',x+w*.27,y-31,8)
    }
    rect(depth?neon+'82':'#ffa5b366',x+w*.29,y,w*.71,depth===2?2:1)
    if(depth===0)return
    if(random()<.43){
      rect(neon+'be',x+w*.89,y,2,h)
      rect(neon+'5a',x+w*.75,y,2,h)
    }
    for(let j=y+6;j<450;j+=depth===2?10:7){
      for(let k=x+4;k<x+w-7;k+=depth===2?10:7){
        if(random()<.55)continue
        const size=depth===2?5:3
        rect(choice(['#fead9964','#ffbfa271','#ffb999c0','#95bdf276','#7596f57c',neon+'88']),k,j,size,size*.47)
      }
    }
    if(depth===2&&w>58){
      rect('#140f40',x+w*.28,y+22,12,h)
      rect(neon,x+w*.28+5,y+23,2,h)
      for(let j=y+49;j<422;j+=49)rect('#27205a',x-2,j,w+3,7)
    }
  }

  for(let depth=0;depth<3;depth++){
    const base=[256,328,413][depth]
    for(let x=-20;x<960;){
      const w=range(19,50)+depth*14
      const y=base-range(0,72)-Math.pow((503-x)/491,2)*104
      tower(x,y,w,depth)
      x+=w-range(0,15)
    }
  }
  glow('#ff84ba8f',563,284,324,.4)
  glow('#1417547b',321,323,328,.24)
  // Broadcast spire with concentric beacons.
  path('#26255a','M161 364L195 141L209 29H212L219 135L255 367Z')
  path('#151843','M209 125L209 273L195 301Z')
  path('#32cce0','M211 47L225 201L247 316L231 309L220 207Z')
  rect('#ff6e8f',210,22,1,48)
  oval('#fff3d6',210,24,2)
  glow('#ff326c',210,24,13)
  for(let i=0;i<3;i++){
    const r=19+9*i,y=91+i*25
    oval('#322557',210,y+6,r*.82,10)
    oval('#15193f',210,y,r,8)
    oval(i===1?'#79f6fc':'#ff7bba',210,y,r,5.7)
    oval('#12163c',210,y-2,r*.94,5)
    glow(i===1?'#6bfbffac':'#ff398bc0',210,y+4,r+20,.21)
  }
  path('#c664c8','M195 148L181 249L194 160L222 163L231 217L224 150Z')
  tower(103,193,81,2)
  tower(227,247,56,2)
  tower(681,204,78,2)
  tower(822,130,68,2)
  tower(763,278,69,2)
  // Skyrail and distant flying trams.
  function tram(x:number,y:number,w:number,tail:string){
    rect(gradient(x-w*2,y,x,y,tail+'00',tail),x-w*2,y,w*2,1.6)
    polygon('#362457',[x-2,y+2,x+6,y-4,x+w*.67,y-4,x+w,y,x+w*.75,y+3,x+5,y+3])
    rect('#d0fbff',x+w*.6,y-2,w*.27,1)
    glow(tail,x,y,12,.47)
    oval('#fffbd8',x-1,y+1,2,1)
  }
  tram(325,221,29,'#fc5795')
  tram(653,136,35,'#b9a4ff')
  path('#171841','M-9 341Q280 420 947 342L972 366Q313 446 -20 356Z')
  path('#fd70bb','M-9 346Q289 425 961 346',2)
  for(let i=0;i<6;i++){
    const x=i*184+41,y=375-33*((x-394)/581)**2
    rect('#15133a',x,y+4,16,141)
    polygon('#191944',[x-22,y+12,x+34,y+12,x+16,y+51,x,y+51])
  }
  for(let i=0;i<11;i++){
    const x=368+i*24,y=383-20*((x-402)/527)**2
    rect('#32204e',x,y-13,23,15)
    rect('#ffd199',x+1,y-10,20,5)
    rect('#ff709e',x,y-2,24,2)
  }
  glow('#fc648962',488,375,189,.17)
  for(let i=0;i<2;i++){
    c.save()
    if(i===1){c.translate(960,0);c.scale(-1,1)}
    const cyan=i===1?'#fd528c':'#22e8ff'
    const edge=i===1?240:174
    const j=i===1?233:176
    rect('#111138',-4,j,88,382)
    rect('#111332',61,j+107,edge-66,303)
    rect('#211948',8,j+21,72,162)
    rect('#0c1231',24,j-48,8,56)
    rect('#131236',32,j-35,25,36)
    // Two different spans, each held by a rooftop insulator.
    if(i===1){
      rect('#121235',112,87,4,45)
      rect('#121235',106,91,16,4)
      path('#0f1030','M0 24Q72 137 114 93M0 38Q78 180 114 93M0 68Q74 192 158 215Q210 243 234 213',1.7)
      path('#0f1030','M0 117Q142 275 249 238',3)
    }else{
      rect('#121235',135,142,5,54)
      rect('#121235',128,148,19,5)
      path('#0f1030','M0 88Q65 198 138 150M0 59Q56 176 138 150M138 150Q151 189 191 150',1.5)
      path('#0f1030','M0 76Q44 149 84 158Q123 169 138 150',3)
    }
    rect('#1b1b49',69,j+117,edge-87,104)
    for(let k=0;k<9;k++)rect('#303367',78,j+126+k*7,edge-113,4)
    rect(cyan,55,j+106,edge-60,2)
    rect('#0d1030',8,j+18,103,58)
    rect(cyan,12,j+22,95,48)
    rect('#101735',14,j+24,91,44)
    glow(cyan+'5f',61,j+46,77,.72)
    c.save()
    c.translate(15,j+30)
    if(i===1){
      for(let k=0;k<3;k++){
        polygon('#ffa693',[k*20+16,3,k*20+28,16,k*20+16,31],4)
      }
    }else{
      path('#65fff0','M6 24H19L28 8L36 29L46 1L55 22L63 14L68 24H81',3)
    }
    c.restore()
    rect('#101330',0,j+91,18,190)
    for(let k=0;k<4;k++)rect(cyan+'a6',2,j+98+k*32,8,24)
    c.restore()
  }
  // The foreground service roof, dark enough for bright player sprites.
  rect('#090e29',0,442,960,98)
  rect('#22245a',0,436,960,12)
  rect('#8477cd',0,437,960,1.5)
  rect(gradient(42,441,915,442,'#22f7ff','#695eab','#ff6fbd'),0,441,960,3.5)
  for(let x=0;x<960;x+=79){
    rect('#191c44',x,450,67,11)
    rect('#51548c',x+1,450,5,11)
    polygon('#16173d',[x+37,467,x+68,467,x+18,545,x,545])
  }
  for(let i=0;i<2;i++){
    const color=i?'#fe3a9a':'#50eaff'
    const x=i?871:106
    glow(color+'6e',x,442,213,.38)
    rect('#090d27',x-47,376,96,67)
    rect('#232353',x-44,382,89,49)
    for(let j=0;j<6;j++)rect('#0c1135',x-40,388+j*7,75,4)
    rect(color,x-48,376,97,2)
    rect('#0e1131',x+16,321,15,55)
    oval(color,x+23,320,12,4)
    glow(color+'a8',x+23,320,21)
    for(let j=0;j<9;j++)rect(color+'6a',x+range(-21,31),range(459,536),range(7,51),1.8)
  }
}
