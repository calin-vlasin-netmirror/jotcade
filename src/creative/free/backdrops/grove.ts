import type {Paint} from './paint'

export function grove(p:Paint){
  const {c,range,random,choice,backdrop,rect,oval,path,polygon,glow,gradient,vertical}=p
  backdrop('#09202a','#0e5c58','#23837b','#1c6e61','#114844')
  glow('#a8f5cf90',513,173,287,.76)
  glow('#ffd38848',692,97,190)
  // An abandoned conservatory seen from the inside.
  for(const side of [0,1]){
    c.save()
    if(side){c.translate(960,0);c.scale(-1,1)}
    for(let i=0;i<10;i++){
      const x=i*39+range(-10,10),h=range(0,137)
      path('#16473e5a',`M${x} 390Q${x+24} 260 ${x-38} ${h}L${x-30} ${h}Q${x+40} 290 ${x+34} 390`)
      for(let j=0;j<10;j++)oval('#12504d44',x+range(-64,45),range(h-32,h+50),range(29,54),20)
    }
    c.restore()
  }
  const iron=vertical(75,353,'#092934b0','#12494630','#193f4250')
  for(let i=0;i<7;i++){
    const x=168+i*104
    path(iron,`M480 10 Q${x} 50 ${x} 201 L${x} 382`,5)
  }
  path(iron,'M155 353V190C155 99 309 41 480 41S805 99 805 190V353M145 189H814M480 0V350',9)
  path('#8be0c133','M152 196H807M480 43C646 43 794 98 802 190M480 43C323 43 180 92 158 183',1.5)
  c.save()
  c.globalCompositeOperation='screen'
  for(let i=0;i<23;i++){
    const x=range(462,760),w=range(3,45)
    polygon(vertical(30,352,'#ffe99e48','#b2eebb00'),[x,20,x+w,20,x-114+w*1.6,362,x-141,362])
  }
  c.restore()
  // Reuse the same outlines across all fern fronds and vines.
  const blade=new Path2D('M0 0Q11 -12 28 -3Q10 10 0 0')
  const lip=new Path2D('M0 0Q11 -12 28 -3Q18 -4 0 0')
  const vein=new Path2D('M0 0Q11 -3 24 -3')
  function leaf(x:number,y:number,size:number,angle:number,tone:string,light:string){
    c.save()
    c.translate(x,y);c.scale(size,size);c.rotate(angle)
    path(tone,blade)
    path(light,lip)
    if(size>1.2)path('#d7f3b840',vein,.55)
    c.restore()
  }
  function fern(x:number,y:number,h:number,a:number,shade:string,tint:string){
    c.save();c.translate(x,y);c.rotate(a)
    path(shade,`M0 0Q0 ${-h/2} ${h*.4} ${-h}`,h*.027)
    for(let i=1;i<=8;i++){
      const t=i/8
      const xx=t*t*h*.4,yy=-t*h,n=h*.014*(1.12-t*.8)
      leaf(xx,yy,n,-.33-t*.47,shade,tint)
      leaf(xx,yy,n,-2.65+t*.93,shade,tint)
    }
    c.restore()
  }
  // Low, broken arches behind the fountain.
  for(const side of [0,1]){
    c.save()
    if(side){c.translate(960,0);c.scale(-1,1)}
    path('#15504a','M0 224L135 246L301 321L340 328L418 391H0Z')
    for(let i=0;i<29;i++)fern(range(157,364),380,range(38,128),range(-.6,.9),'#10524f','#1d7362')
    rect('#1b5244',204,187,41,198)
    rect('#2f7360',230,190,12,183)
    rect('#18423d',191,160,66,28)
    rect('#28634c',195,169,65,6)
    path('#76c88f','M182 169L206 151L238 158L246 151L270 168L241 165L217 174Z')
    rect('#164c4b',324,310,24,85)
    rect('#397464',320,300,38,13)
    rect('#77b87e',317,302,43,4)
    for(let i=0;i<96;i++){
      const x=range(88,382),y=range(330,391)
      oval(choice(['#125d4f','#106051','#164e49','#245b42']),x,y,range(12,30),range(7,15))
      if(i%2===0)leaf(x,y,range(.35,.88),range(-1.7,0),'#347452','#55b46b')
    }
    c.restore()
  }
  path('#11423f','M0 397L390 344H558L960 400V540H0Z')
  path('#2b8770','M136 399Q475 349 831 400L735 467H177Z')
  for(let i=0;i<5;i++){
    const x=393-i*22,y=349+i*14
    rect('#174d43',x,y,960-2*x,15)
    rect('#418876',x+5,y+2,950-2*x,8)
    rect('#86c996',x,y,960-2*x,2)
    rect('#155349',x+range(35,105),y,4,14)
  }
  rect(vertical(414,540,'#3bb3a2','#0d665f','#092e39'),0,414,960,126)
  glow('#e9fbab55',487,433,158,.24)
  for(let i=0;i<260;i++){
    const x=range(0,960),y=range(416,535)
    rect(i%3?'#8affe661':'#03453862',x,y,range(4,58),range(.5,1.9))
  }
  function lotus(x:number,y:number,s:number){
    oval('#0b463d',x,y,27*s,7*s)
    oval('#53aa76',x,y-2*s,26*s,6*s)
    polygon('#1a6761',[x,y,x+16*s,y+5*s,x+9*s,y+6*s])
    if(s<.85)return
    glow('#ffe49f68',x,y-8*s,40*s,.82)
    for(let j=0;j<5;j++){
      const a=-1.13+j*.57
      oval(j%2?'#ff9c94':'#ffe8c3',x+Math.sin(a)*10*s,y-Math.cos(a)*11*s,3.3*s,9*s,a)
    }
    oval('#ffd583',x,y-4*s,6*s,4*s)
  }
  for(const side of [0,1]){
    c.save()
    if(side){c.translate(960,0);c.scale(-1,1)}
    for(let i=0;i<9;i++)lotus(range(200,385),range(430,524),range(.5,1.1))
    path('#0a252d','M0 0H533Q462 41 326 52L298 70L266 62Q206 69 173 145Q120 263 170 348Q203 397 292 421L242 447L0 470Z')
    path('#143f3c','M34 397Q163 301 92 242Q52 127 139 63L68 178L98 66L222 7L337 11L222 56Q125 95 143 223C150 285 100 352 214 395Z')
    path('#275746','M112 137Q149 45 266 43L164 83L134 172L98 240ZM166 370L144 332Q153 376 232 404Z')
    for(let i=0;i<75;i++){
      const x=range(-13,446),y=22+55*(1-x/393)+range(-34,27)
      oval(choice(['#113b32','#0d3838','#1b4f40']),x,y,range(15,37),range(9,25))
      leaf(x,y,range(.6,1.7),range(-.3,1.9),'#12705b','#50a85e')
    }
    for(let i=0;i<6;i++){
      const x=147+i*42,h=range(71,228)-i*11
      path('#194934',`M${x} 30q-6 57 0 ${h-30}`,1.5)
      for(let y=56;y<h;y+=12)leaf(x-3,y,range(.43,.85),random()>.5?2.32:.97,'#155b3f','#67ad57')
    }
    for(let i=0;i<26;i++){
      const y=range(60,386),x=range(10,132)
      leaf(x,y,range(.9,2.4),range(-1.4,1.6),'#105448','#268258')
    }
    path('#09252b','M0 352L98 373Q204 389 237 421L181 432L226 458L310 523L416 548H0Z')
    for(let i=0;i<20;i++){
      const t=i/20
      fern(t*252,380+119*t,range(39,124),range(-1.1,1.05),'#0c443c','#247f52')
    }
    for(let i=0;i<35;i++){
      const t=random(),y=406+t*144,x=range(-20,t*199+104)
      leaf(x,y,range(1,3.6),range(-1.3,.78),'#073238','#105549')
      if(i%4===0){
        glow('#ffdd6a78',x,y,18)
        oval('#ffe58b',x,y,2.1,4)
      }
    }
    c.restore()
  }
  // Suspended hand-blown lanterns. The stroke is a cage, separate from the bloom.
  function lantern(x:number,y:number,s:number){
    path('#143329',`M${x} 0V${y}`,1.6)
    c.save();c.translate(x,y);c.scale(s,s)
    glow('#ffb85288',0,0,83)
    path('#3a3028','M0 -36L-19 -18L-15 16L0 29L15 16L19 -18Z')
    path(gradient(0,-19,0,19,'#ed8d39','#fffad3','#ff8e3c'),'M-15 -16H15L12 14L0 23L-12 14Z')
    path('#7a461c','M-17 -14Q9 -8 16 10M-17 12Q-10 -2 16 -12M0 -16V24',1)
    glow('#ffce67c4',0,1,31)
    oval('#fffbd1',0,2,4,9)
    oval('#ff9e38',0,32,2,4)
    c.restore()
  }
  lantern(181,204,.98)
  lantern(255,126,.60)
  lantern(778,158,.87)
  lantern(830,270,.54)
  for(let i=0;i<45;i++){
    const x=range(46,925),y=range(95,438)
    glow('#f5ff823e',x,y,range(5,14))
    oval('#ffffa6b0',x,y,range(.6,1.7))
  }
}
