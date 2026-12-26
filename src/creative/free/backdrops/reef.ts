import type {Paint} from './paint'

export function reef(p:Paint){
  const {c,backdrop,range,random,choice,oval,path,polygon,glow,vertical,rect,gradient}=p
  backdrop('#1ea9bb','#087895','#08547a','#06365b','#091430')
  glow('#52ecdb77',371,39,419,.69)
  glow('#b9ffef80',280,17,186,.53)
  // Caustics around the surface, only diffuse sunbeams deeper down.
  for(let i=0;i<4;i++){
    const y=18*i
    for(let x=-20;x<970;x+=42){
      const y1=y+range(-9,10),k=range(27,87)
      polygon(choice(['#b5fff738','#74ffeb28','#56e4df48']),[x,y1,x+k*.65,y1-5,x+k,y1+2,x+k*.41,y1])
      polygon('#ccffff30',[x+6,y1+4,x+k*.6,y1+6,x+k*.3,y1+10])
    }
  }
  for(let i=0;i<40;i++){
    const x=range(100,800),w=range(2,36)
    const target=304+1.69*(x-304)
    polygon(vertical(18,range(122,427),'#92fbec22','#7ef4ff00'),[x,0,x+w,0,target+w*1.6,446,target,446])
  }
  const fish=new Path2D('M0 0Q8 -6 17 -1L22 -4L21 0L22 4L16 1Q7 5 0 0Z')
  // A pair of distant rays.
  function ray(x:number,y:number,s:number){
    c.save();c.translate(x,y);c.scale(s,s)
    path('#0e5f74ab','M-76 15Q-49 -15 -25 -20L-20 -29L-19 -22Q-8 -20 -4 -19L2 -24L-1 -18C34 -17 41 -6 75 -3Q45 12 17 8Q-9 13 -17 -6Q-46 -10 -76 15Z')
    path('#0e5f74ab','M9 4Q34 28 59 20Q89 13 98 29Q82 13 61 21Q36 32 3 6Z')
    path('#68d9d36a','M-72 11Q-46 -17 -26 -20L-21 -24Q-31 -18 -22 -21Q-42 -14 -72 11')
    c.restore()
  }
  ray(724,123,.99)
  ray(640,141,.46)
  for(let i=0;i<43;i++){
    const x=range(146,432),y=124+Math.sin(x*.018)*33+range(-34,34)
    c.save()
    c.translate(x,y);c.rotate(Math.sin(x*.024)*.39)
    const size=range(.22,.87)
    c.scale(size,size)
    path(choice(['#0a536f92','#115a7477','#147786bb']),fish)
    c.restore()
  }
  // Offshore cliff and submerged horseshoe arch.
  path(vertical(175,382,'#14738c','#075175'),'M0 162H122L159 219L214 226L309 346L486 357L646 327L782 214L903 225L960 192V470H0Z')
  path('#0b4469','M960 150L885 203L770 228L700 272L642 388H712L733 306L778 270L842 249L883 303L859 379L960 387Z')
  path('#1a7f8c','M899 201L767 235L700 276L663 347L648 366L694 263L766 217L906 180Z')
  path('#0d4871','M0 215L52 211L113 240L178 255L279 347L396 374L0 414Z')
  glow('#1fa9b73c',484,337,268,.64)
  path(vertical(336,497,'#126a87','#0b4671','#0a2649'),'M0 340Q151 379 409 353Q656 340 751 391L960 378V540H0Z')
  for(let i=0;i<120;i++){
    const x=range(152,792),y=367+range(6,112)
    const w=range(10,82)
    polygon(choice(['#55cdd828','#0d396144','#1e88a330']),[x,y,x+w*.26,y-2,x+w,y-6,x+w*.42,y+2])
  }
  function kelp(x:number,y:number,h:number,w:number,dark:boolean){
    const points:number[]=[],right:number[]=[]
    const phase=range(-2,3),bend=range(-40,60)
    for(let i=0;i<=22;i++){
      const q=i/22
      const px=x+Math.sin(q*8+phase)*h*.07+q*bend
      const radius=w*(.16+.75*Math.sin(q*Math.PI))*(.8+.2*Math.sin(q*30))
      points.push(px-radius,y-q*h)
      right.unshift(px+radius,y-q*h)
    }
    polygon(dark?vertical(y-h,y,'#21b5a2','#086680','#072143'):'#0a4969b6',points.concat(right))
    if(dark)polygon('#87fbdd8c',points,.8)
  }
  // Coral fans, thin tapering arms, tiny polyps on the near tips.
  function corals(x:number,y:number,h:number,colors:string[]){
    c.save();c.translate(x,y);c.scale(h,h)
    function arm(x:number,y:number,a:number,k:number,branches:number){
      const u=x+Math.sin(a)*k,v=y-Math.cos(a)*k
      const bend=k*Math.sin(a*9+branches*.81)*.11
      const mid=(x+u)*.5+bend,rise=(y+v)*.5
      c.lineWidth=k*(branches===0 ? .115 : .19)
      c.strokeStyle=colors[branches]
      c.beginPath()
      c.moveTo(x,y)
      c.quadraticCurveTo(mid,rise,u,v)
      c.stroke()
      polygon('#ffeaa060',[x+.031*k,y,mid+.01*k,rise,u+.028*k,v],k*.035)
      if(branches===0){
        oval(colors[0],u,v,.012)
        if(a>.2){
          oval('#ffe6ab',u,v-.012,.008)
          oval(colors[0],u-.017,v+.014,.011)
        }
        return
      }
      arm(u,v,a*.77+range(.14,.87),k*range(.64,.87),branches-1)
      arm(u,v,a*.83-range(.16,.76),k*range(.64,.87),branches-1)
    }
    for(const angle of [-.84,-.37,.38,.89])arm(0,0,angle,.31,4)
    c.restore()
  }
  function sponge(x:number,y:number,h:number){
    c.save();c.translate(x,y);c.scale(h,h)
    for(let i=0;i<6;i++){
      c.save()
      c.rotate(i*.23-.61)
      const r=range(.086,.15),k=range(.48,1.03)
      path(gradient(-r,0,r,0,'#452875','#e54c9b','#592273'),`M${-r*.7} 0Q0 ${-k*.41} ${-r} ${-k}H${r}Q${r*.22} ${-k*.56} ${r} 0Z`)
      oval('#f8a0bf',0,-k,r,.041)
      oval('#6b216c',0,-k,r*.71,.027)
      c.restore()
    }
    c.restore()
  }
  for(let side=0;side<2;side++){
    c.save()
    if(side){c.translate(960,0);c.scale(-1,1)}
    for(let i=0;i<26;i++)kelp(range(20,205),402,range(64,274),range(2,8),false)
    for(let i=0;i<9;i++)kelp(range(-7,122),371,range(105,296),range(6,17),true)
    path('#082849','M0 258L68 265L113 327L150 342L189 408L277 421L324 492L477 523L457 557H0Z')
    path('#165771','M0 284L85 313L120 357L187 386L263 425L311 442L286 433L243 441L191 436L146 405L92 386L79 362L17 336Z')
    for(let i=0;i<24;i++){
      const x=range(0,242),y=303+x*.57+range(4,33)
      oval(choice(['#097387','#176181','#20508a']),x,y,range(11,39),range(9,23))
    }
    corals(114,359,side?174:132,side?
      ['#f3d089','#ff9966','#fa725a','#e33f62','#86295d']:
      ['#ff99a6','#f85b8a','#ec3388','#a52a83','#7e285e'])
    corals(231,448,side?113:129,['#fbb785','#fb8261','#fa5862','#e94370','#782555'])
    path('#06142d','M0 351Q137 349 162 419L223 464L277 435L346 489L446 528H669L692 554H0Z')
    for(let i=0;i<22;i++)kelp(range(37,244),range(480,540),range(55,152),range(4,13),true)
    sponge(side?163:89,443,side?74:102)
    for(let i=0;i<93;i++){
      const x=range(-14,346),y=435+x*.28+range(-17,24)
      oval(choice(['#0a2951','#091e47','#183a70','#0c5773']),x,y,range(7,29),range(5,18))
      if(i%3===1)oval('#68f7ee97',x,y-6,range(1,3))
    }
    for(let i=0;i<11;i++)kelp(range(-8,180),584,range(100,212),range(9,15),true)
    // A fan of scallop shells anchors the front shoreline.
    c.save()
    c.translate(side?241:175,side?485:471)
    c.rotate(side ? .25 : -.23)
    for(let j=0;j<9;j++){
      const a=(j-4)*.255,r=25-Math.abs(j-4)*2.3
      oval(j%2?'#a54b8c':'#dc628b',Math.sin(a)*r,-Math.cos(a)*r,6,r,a)
      oval('#ffc59c',Math.sin(a)*r*1.82,-Math.cos(a)*r*1.82,3,4,a)
    }
    oval('#582969',0,3,21,6)
    glow('#ff88bb',1,-9,25)
    oval('#f1c6f8',0,-9,8)
    oval('#fff7e8',-3,-13,3)
    c.restore()
    c.restore()
  }
  function tropical(x:number,y:number,s:number,angle:number){
    c.save();c.translate(x,y);c.rotate(angle);c.scale(s,s)
    path('#ef8c33','M16 0L25 -6L23 1L25 7L16 1ZM5 0L10 -7L14 -2L10 2Z')
    path(vertical(-5,4,'#ffe285','#ffb74f','#ff6c3f'),fish)
    path('#ff772f','M8 1L12 5L14 1')
    path('#fff4c0','M6 -3Q4 0 6 2M13 -2Q11 0 13 2',1.6)
    oval('#0e2346',2.5,-.45,.73)
    c.restore()
  }
  tropical(677,260,1.55,.03)
  tropical(647,277,1.03,-.08)
  tropical(694,239,1.06,.18)
  tropical(272,265,-1.18,-.1)
  tropical(254,242,-1.54,.2)
  for(let i=0;i<115;i++){
    const x=range(10,955),y=range(38,506)
    if(random()>.85)glow('#22effc9b',x,y,7)
    oval('#beffef91',x,y,range(.3,1.3))
  }
  for(let i=0;i<24;i++){
    const x=(i%2?162:803)+range(-54,54),y=range(83,410),r=range(1,4.8)
    c.strokeStyle='#bbffff78';c.lineWidth=.8
    c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.stroke()
    oval('#defef7ba',x+r*.38,y-r*.5,.78,r*.36,.76)
  }
}
