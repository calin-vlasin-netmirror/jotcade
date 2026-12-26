import type {Paint} from './paint'

export function dunes(p:Paint){
  const {c,range,choice,backdrop,rect,path,oval,polygon,glow,vertical,gradient}=p
  backdrop('#282357','#864771','#cb6272','#ff9261','#f6ac52')
  glow('#ff9d3b88',263,242,339)
  glow('#ffceb44a',568,271,435,.4)
  // Painterly contrails, lit from below.
  for(let i=0;i<23;i++){
    const x=range(-193,800),y=range(40,222),w=range(57,355)
    polygon(gradient(x,y,x+w,y,choice(['#f9928930','#fba89831','#ff8b903b']),'#fb987e00'),
      [x,y,x+w*.15,y-7,x+w*.29,y-8,x+w*.35,y-17,x+w*.55,y-13,x+w*.85,y-23,x+w,y-19,x+w*.7,y-7])
    polygon('#f4a18254',[x,y,x+w*.22,y-1,x+w*.6,y-6,x+w*.22,y+1.5])
  }
  glow('#ffc54da8',275,220,171)
  oval(vertical(141,290,'#fffdd4','#ffeb91','#feae59'),275,220,78)
  for(let i=0;i<4;i++){
    rect('#ec8d6777',144,217+i*12,267,1+i*.7)
    rect('#fdba72b8',145,224+i*12,158,1)
  }
  path('#ffe08a90','M182 199L254 198L261 196L285 198L300 202H189ZM291 221L331 219L350 213L376 218H464L439 222H302Z')
  // Eroded tablelands. A thin lip and strata lines give the sandstone scale.
  function mesa(x:number,y:number,w:number,h:number,front:string,edge:string,shadow:string){
    c.save()
    c.translate(x,y)
    const silhouette=new Path2D('M-33 100L-14 82L-2 46L2 43L5 12L10 1L54 1L72 5L80 2L91 0L92 7L98 17L97 27L93 32L96 54L113 72L130 100Z')
    c.scale(w/100,h/100)
    path(front,silhouette)
    c.clip(silhouette)
    path(shadow,'M31 0L39 12L29 25L31 47L37 43L32 69L50 85L48 50L55 42L59 22L67 15L70 7L64 5L82 0H114L150 103H-4L18 71L24 23Z')
    path(shadow,'M84 0L93 21V44L124 86L97 52L91 42Z')
    path(edge,'M89 0L91 12L86 30L89 53L94 62L88 66L81 49L84 12L77 16L80 32L75 43L73 10Z')
    path(edge,'M-27 100L-5 56L11 40L6 72L22 58L-11 98Z')
    path(edge,'M0 0H102V7L66 4L31 7L13 4L7 26L2 38Z')
    for(let j=0;j<12;j++){
      const a=range(2,71),b=range(5,92)
      polygon(j%3?'#34154422':'#ffab6825',[a,b,a+45,b-range(0,4),a+31,b+2,a+7,b+1])
    }
    c.restore()
  }
  for(let i=0;i<11;i++){
    const x=-40+i*99,y=range(222,288)+Math.sin(.3*i)*38
    mesa(x,y,range(33,164),385-y,'#bf6366','#e3825f','#ac5364')
  }
  mesa(718,163,218,205,'#c05757','#fa925f','#763967')
  mesa(637,208,54,134,'#b04452','#ef8756','#743169')
  mesa(131,249,115,108,'#b54b5a','#ff9155','#823663')
  glow('#ffb35e9b',277,263,188,.68)
  // Desert watchtower perched on the orange rim.
  rect('#592449',784,81,55,88)
  rect('#ad414b',784,81,13,88)
  rect('#4f2449',779,74,64,11)
  rect('#ea815a',779,74,64,3)
  path('#532148','M780 75L810 38L842 75Z')
  path('#eb8254','M779 75L809 37L801 75Z')
  path('#331234','M799 138V108Q811 83 824 108V138Z')
  rect('#fda445',802,111,6,26)
  glow('#fdb33c91',806,124,24)
  rect('#542443',809,6,2,37)
  path('#ec543b','M810 6C853 8 840 29 891 21Q874 34 840 28L811 20Z')
  for(const x of [735,873,893]){
    rect('#6a2d51',x,126,22,38)
    rect('#f18b4d',x,126,4,38)
    rect('#542544',x-4,121,30,8)
  }
  path('#4b2241','M749 123Q760 133 796 109M818 104Q843 132 890 124',1.2)
  path('#5a2550','M764 167V156H860V168L840 174L780 176Z')
  polygon('#ef7851',[765,156,843,156,837,159,771,160])
  for(let i=0;i<5;i++)rect('#552044',777+i*17,148,8,11)
  rect('#e77649',784,82,1.8,72)
  for(let i=0;i<9;i++){
    const x=824+6*i,y=110+i*3.55-i*i*.22
    polygon(i%2?'#fcc656':'#e36539',[x,y,x+6,y+2,x+5,y+9])
  }
  path('#974153','M0 289L192 306L342 345L601 308L742 319L960 221V425H0Z')
  path(vertical(310,412,'#e6785c','#b03e50'),'M0 310Q112 373 336 345C545 318 587 359 802 335Q948 306 960 310V451H0Z')
  path('#ff9a58','M185 355Q305 332 467 340Q565 350 639 337Q585 367 448 348Q312 342 185 355')
  for(let i=0;i<130;i++){
    const x=range(70,850),y=range(335,390)
    polygon(choice(['#80395456','#ffd17b73','#f7b14a83']),[x,y,x+range(3,54),y+range(-2,3),x+3,y+range(1,3)])
  }
  path(gradient(553,309,431,531,'#ffa252','#c44845','#681c49'),'M0 408Q223 399 380 364Q535 340 713 395L960 358V540H0Z')
  path(vertical(365,546,'#ffab57','#ffcf67','#ff9348'),'M424 550Q365 438 593 388Q643 365 424 363Q697 346 682 387Q672 406 552 435Q434 470 580 540Z')
  path('#ffe484','M450 521Q386 469 538 413Q349 469 450 521M516 360Q685 360 640 385Q706 357 516 360Z')
  path('#ff975477','M523 536Q449 470 556 438Q405 475 523 536Z')
  for(let i=0;i<15;i++){
    const t=i*Math.PI/29,x=617-Math.sin(t)*154,y=399+66*(1-Math.cos(t))
    oval('#fff6ae96',x+Math.cos(i*1.8)*19,y,4+i*.49,.52+i*.041)
  }
  path('#772649','M0 413Q231 339 505 386Q292 376 113 458H0Z')
  path('#ffb560','M28 421Q261 342 505 386Q276 355 131 422Z')
  path('#9d3e4e','M489 539Q467 463 695 421Q565 477 715 540Z')
  path('#ffa454','M529 539Q503 464 803 430Q604 458 587 540Z')
  mesa(-96,130,201,308,'#85334c','#d85243','#431c43')
  mesa(59,212,73,197,'#712444','#ef6b38','#4e193e')
  mesa(916,166,137,271,'#632443','#f5583d','#3f1b3c')
  for(let i=0;i<6;i++){
    const x=range(431,634),y=range(131,224),w=range(3,9)
    path('#512c4a',`M${x-w} ${y}Q${x} ${y} ${x} ${y+w*.56}Q${x} ${y} ${x+w} ${y-2}`,1.4)
  }
  for(let i=0;i<2;i++){
    c.save()
    if(i){c.translate(960,0);c.scale(-1,1)}
    path('#481b3d','M0 349L61 376L170 399L220 466L272 466L428 551H0Z')
    path('#b54744','M0 348L63 370L170 399L207 434L144 411L85 415L77 379L39 383Z')
    path('#2e1739','M0 408L95 447L148 450L168 484L327 506L381 554H0Z')
    for(let j=0;j<13;j++){
      const x=range(7,274),y=366+x*.57+range(1,40)
      const w=range(3,21)
      polygon('#2d1536',[x-w,y+3,x-w*.52,y-w*.43,x+w*.32,y-w*.56,x+w,y+6])
      polygon('#b64740',[x-w*.52,y-w*.43,x+w*.32,y-w*.56,x+.2*w,y-w*.38])
      if(j%2===0){
        for(let k=0;k<9;k++){
          const a=range(-.97,.97),h=range(8,36)
          polygon('#421435',[x-2,y,x+Math.sin(a)*h,y-Math.cos(a)*h,x+2,y])
        }
      }
    }
    c.restore()
  }
  c.save()
  c.translate(25,-10)
  path('#2c1433','M128 431V333Q135 319 143 333L141 373Q156 375 157 362V338Q163 329 168 338V366Q166 385 140 386L142 431ZM129 361Q119 361 119 344V321Q113 314 108 321V349Q109 369 129 373Z')
  path('#ea7252','M135 328Q144 324 142 357M162 335Q169 332 167 350',1.9)
  oval('#e75a4c',113,318,5,3)
  oval('#ff9355',164,334,4,5)
  path('#2c1433','M111 318Q102 313 100 306Q110 308 113 314Q115 307 123 303Q125 311 111 318')
  path('#763146','M135 339V430M130 361Q108 361 112 323',1)
  path('#2e1739','M74 416L125 415L165 423L184 447L111 460Z')
  path('#ef805465','M91 422L125 415L169 424L132 421Z')
  c.restore()
  glow('#f1733375',93,295,168)
  // Wind-cut sage on the shadow face.
  for(const [x,y] of [[798,429],[757,469],[894,416]]){
    for(let i=0;i<12;i++){
      const a=i*.206-1.17,k=22+Math.sin(i*7)*16
      polygon('#2c1433',[x-5,y,x+Math.sin(a)*k,y-Math.cos(a)*k,x+4,y])
      polygon('#fd98566b',[x-4,y,x+Math.sin(a)*k,y-Math.cos(a)*k,x-2,y])
    }
  }
  for(let i=0;i<49;i++){
    const x=range(66,938),y=range(307,503)
    rect('#ffc472aa',x,y,range(.7,3),range(.4,1.2))
  }
}
