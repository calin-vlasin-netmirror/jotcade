import type {Paint} from './paint'

function ribbons({c,random,range}:Paint){
  // The ribbon folds back twice. Rasterize the overlapping curtains
  // into a small additive layer instead of building thousands of gradients.
  const lights=document.createElement('canvas')
  lights.width=498
  lights.height=129
  const layer=lights.getContext('2d',{alpha:false,willReadFrequently:true})
  if(!layer)return
  const field=layer.createImageData(lights.width,lights.height)
  function curtain(yAt:(x:number)=>number,red:number,green:number,blue:number,phase:number){
    const data=field.data
    for(let x=0;x<lights.width;x++){
      const y=yAt(2*x-18)/2
      const h=41.5+16.5*Math.cos(phase+x*.07)+range(0,22.5)
      const alpha=.62+.35*Math.sin(phase+x*.07)
      const ray=.38+random()*.64
      const end=Math.min(lights.height,y+14)
      for(let j=Math.max(0,Math.floor(y-h));j<end;j++){
        const dy=j-y
        // A soft hem under hundreds of tapering light shafts.
        const edge=Math.max(0,1-Math.abs(dy+3)/16)
        const beam=Math.max(0,1-Math.abs(dy+8.5)/(dy<-8.5?h-8.5:10))
        const amount=alpha*(edge*edge*.67+beam*ray*.66)
        const i=4*(j*lights.width+x)
        data[i]+=amount*red
        data[i+1]+=amount*green
        data[i+2]+=amount*blue+(beam-edge*edge)*ray*23
        data[i+3]=255
      }
    }
  }
  curtain(x=>56+42*Math.sin(x*.0094-.8)+12*Math.cos(x*.019),77,130,253,3)
  curtain(x=>75+x*.103+43*Math.sin(x*.0113-.5)+19*Math.cos(x*.023+.6),44,250,192,1)
  curtain(x=>202-.16*x+37*Math.sin(x*.008+3)+11*Math.sin(x*.027),55,228,205,6)
  layer.putImageData(field,0,0)
  c.save()
  c.globalCompositeOperation='lighter'
  c.transform(2,0,.25,2,-32,0)
  c.drawImage(lights,0,0)
  c.restore()
  lights.width=0
}

export function aurora(p:Paint){
  const {c,backdrop,range,rect,glow,oval,vertical,stars,polygon,path}=p
  backdrop('#090e31','#112858','#244783','#4079a8','#122e55')
  glow('#12489b70',652,145,432,.6)
  glow('#70efff88',478,337,400,.37)
  stars(690,293)
  ribbons(p)
  glow('#5ba9e788',763,138,112)
  glow('#60c9ff50',763,138,56)
  path('#f0fdf5','M780 106A35 35 0 1 0 792 154A32 32 0 0 1 780 106Z')
  for(let j=0;j<2;j++){
    const y=225+j*32
    const ridges=[-10,370]
    for(let i=0;i<=40;i++)ridges.push(i*25,y+range(-20,20)+62*Math.sin(.078*i))
    polygon(j?'#285389':'#4471a1',ridges.concat([1000,370]))
  }
  // Side-lit glacial faces with chipped snow caps and fracture shadows.
  function massif(x:number,y:number,w:number,h:number,mirror=1){
    c.save()
    c.translate(x,y)
    c.scale(w/120*mirror,h/150)
    path(vertical(0,150,'#326099','#142959'),'M-162 150L-123 109L-105 106L-96 84L-78 77L-56 47L-48 45L-22 15L-17 16L0 0L19 23L36 27L71 75L86 80L98 100L114 105L146 150Z')
    path(vertical(0,148,'#85bbd7','#305886'),'M0 0L19 23L36 27L71 75L86 80L98 100L114 105L146 150H0L26 114L8 95L17 66L-1 54L8 36L-9 22Z')
    path('#38609b','M3 7L32 43L30 51L73 112L44 86L40 89L24 53L27 46Z')
    path('#172e56','M-16 16L-39 67L-64 80L-119 146H-85L-53 92L-33 80Z')
    path('#386197','M-42 49L-17 25L-27 52L-41 60L-69 88Z')
    path('#a7e3e8','M-66 62L-56 47L-48 45L-22 15L-17 16L0 0L19 23L36 27L59 59L32 37L35 47L12 22L17 35L-1 13L-14 32L-18 24L-37 45L-43 43Z')
    path('#75b4d8','M-19 20L-32 52L-39 49L-47 63L-54 58L-69 81L-68 72L-59 57L-52 54Z')
    path('#c6f6ef','M-24 23L0 0L8 11L-1 6L-10 18L-11 15Z')
    c.restore()
  }
  massif(373,265,99,96)
  massif(587,247,113,120,-1)
  massif(42,206,140,154)
  massif(887,178,172,196,-1)
  massif(705,227,129,145,-1)
  massif(188,171,165,198)
  glow('#68def040',456,323,420,.19)
  function pine(x:number,y:number,h:number,ink:string,snow:boolean){
    const w=h*.19
    polygon(ink,[x-w*.1,y,x,y-h,x+w*.15,y])
    for(let i=0;i<7;i++){
      const t=i/7,span=w*(t+.38),top=y-h*(1-.74*t)
      const l=span*range(.84,1.08),r=span*range(.76,1.06)
      polygon(ink,[x,top,x-l,top+h*.26,x-l*.26,top+h*.2,x,top+h*.245,x+r*.54,top+h*.205,x+r,top+h*.23])
      if(snow){
        polygon('#4376a4',[x,top,x-l,top+h*.254,x-l*.51,top+h*.16,x-l*.34,top+h*.17])
        polygon('#97d6de',[x-.04*w,top,x-l*.4,top+h*.1,x,top+h*.037])
      }
    }
  }
  path('#142854','M0 287Q213 301 339 335L411 354H542L733 309L960 275V411H0Z')
  for(let n=0;n<116;n++){
    const x=range(0,960),t=Math.abs(x-480)/480
    pine(x,365-t*69,range(20,68)*t,'#112952',false)
  }
  path('#255080','M0 333L283 349L547 355L844 329L960 290V366H0Z')
  rect(vertical(356,540,'#4b94b5','#184d7d','#10274b','#081d3f'),0,356,960,184)
  glow('#41d6b066',392,402,154,.44)
  glow('#98e5e258',656,378,120,.28)
  for(let i=0;i<370;i++){
    const x=range(0,960),y=range(357,510)
    rect(i%4?'#091c432d':'#8ffbff54',x,y,range(2,28),range(.5,2))
  }
  path('#122747','M0 305L240 348L393 376L268 399L154 419L0 408ZM960 333L808 345L618 367L817 386L960 433Z')
  path('#3382ab','M0 378L168 370L346 377L253 384L268 390L122 392ZM618 367L775 354L734 364L825 371Z')
  for(let i=0;i<44;i++){
    const x=range(0,268),h=range(45,145)*(1-x/375)
    pine(x,389-.07*x,h,'#0e2043',true)
    pine(960-x,380-.07*x,h*range(.7,1.3),'#0e2043',true)
  }
  // Watcher's cottage.
  rect('#0a1733',230,338,50,30)
  rect('#081631',243,358,5,-46)
  rect('#0d2247',241,311,9,3)
  path('#e1faff63','M246 311C246 304 257 311 258 302S285 304 292 287Q284 297 278 295C244 288 266 303 247 303Z')
  path('#193661','M217 341L252 319L294 344Z')
  path('#98cedf','M215 342L252 317L294 344L249 325L228 342Z')
  for(let i=0;i<3;i++){
    rect('#ffd388',235+i*15,345,7,11)
    rect('#8f5747',238+i*15,345,1,11)
  }
  rect('#574248',249,351,9,17)
  rect('#ffc778',251,352,5,4)
  rect('#a0c4de',248,367,12,1.6)
  glow('#ffa75170',255,350,43)
  path('#1b3760','M239 366L295 373L307 382L258 379L243 375Z')
  path('#87bad5','M230 367L258 366L278 371L294 370L305 377L283 374L261 376Z')
  path('#172b49','M282 375L316 375L335 380L312 381Z')
  rect('#0d2042',318,366,3,21)
  rect('#0d2042',331,376,3,11)
  rect('#fd9d60',318,364,3,4)
  glow('#ffbd6487',319,366,11)
  for(let i=0;i<16;i++)rect('#fdb47070',range(257,278),range(393,418),range(2,12),1)
  for(const side of [1,-1]){
    c.save()
    if(side===-1){c.translate(960,0);c.scale(-.88,1)}
    path('#09142f','M0 382L148 445L245 478L367 506L434 540H0Z')
    path('#407398','M0 373L55 390L145 437L238 469L210 471L126 449Z')
    path('#112344','M0 425L136 475L235 483L233 509L334 524L377 540H0Z')
    path('#061327','M157 498L190 471L233 489L246 512L295 516L340 540H181Z')
    path('#5687a5','M180 478L190 471L202 473L233 489L213 486L209 483L197 486Z')
    path('#5180a5','M273 514L292 501L329 506L342 515L316 512L309 516L297 507Z')
    for(let i=0;i<9;i++)pine(13+i*23,471+i*5,(251-i*25)*range(.7,1.22),'#07132b',true)
    c.restore()
  }
  for(let i=0;i<84;i++)oval('#b6f0fe87',range(0,960),range(150,540),range(.25,.95))
}
