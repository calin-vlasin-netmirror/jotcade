import type * as Phaser from 'phaser'
import {START_X,type Run} from './engine'

type Ink=CanvasRenderingContext2D
type Color=string|CanvasGradient

// The course is the physics model's. All ridge caps start at exactly roof.y,
// and all hanging foliage is inside the leading or trailing edge.
const sunset={edge:'#ffe8a4',sun:'#ff9463',tile:'#be4250',fold:'#632441',dark:'#201332',glow:'#ffc458',
  far:'#633357',haze:'#462245',leaf:'#32615b',tip:'#afc075',mote:0xffbd67}
const themes=[
  {edge:'#fff1bc',sun:'#ffad76',tile:'#c56655',fold:'#70364d',dark:'#1c2741',glow:'#ffe495',
    far:'#296185',haze:'#034867',leaf:'#117170',tip:'#8ab644',mote:0xfff2c6},
  {edge:'#fff0c8',sun:'#d5a2bc',tile:'#776485',fold:'#462e58',dark:'#23132f',glow:'#ff9672',
    far:'#63335e',haze:'#5c335b',leaf:'#992967',tip:'#ff92b9',mote:0xff9dce},
  {edge:'#e2faff',sun:'#5998d5',tile:'#374880',fold:'#1f2250',dark:'#0d102b',glow:'#68ebff',
    far:'#172354',haze:'#131741',leaf:'#147995',tip:'#5ffada',mote:0x91eaff},
  {edge:'#ffe891',sun:'#ec8035',tile:'#764033',fold:'#411925',dark:'#1e1123',glow:'#ff7b22',
    far:'#591833',haze:'#5a122b',leaf:'#992d35',tip:'#ffad37',mote:0xffac32},
]
type Theme=typeof sunset
function random(seed:number){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
}
function band(c:Ink,y:number,h:number,...colors:string[]){
  const paint=c.createLinearGradient(0,y,0,y+h)
  colors.forEach((color,i)=>paint.addColorStop(i/(colors.length-1),color))
  return paint
}
function path(c:Ink,color:Color,points:number[]){
  c.beginPath()
  for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1])
  c.closePath();c.fillStyle=color;c.fill()
}
function oval(c:Ink,color:Color,x:number,y:number,rx:number,ry:number,angle=0){
  c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,angle,0,Math.PI*2);c.fill()
}
function halo(c:Ink,x:number,y:number,color:string,size:number){
  const light=c.createRadialGradient(x,y,0,x,y,size)
  light.addColorStop(0,color+'9e');light.addColorStop(.45,color+'34');light.addColorStop(1,color+'00')
  c.fillStyle=light;c.fillRect(x-size,y-size,size*2,size*2)
}
function texture(scene:Phaser.Scene,name:string,w:number,h:number,draw:(c:Ink)=>void){
  const image=scene.textures.createCanvas(name,w,h)!
  draw(image.getContext())
  image.refresh()
}

// A separate skyline scrolls behind the course. All details are baked once,
// including shadows and lighting. Only the texture offset moves every frame.
function skyline(c:Ink,p:Theme,art:number){
  const rng=random(77+art)
  const temple=art===1||art===3
  for(let i=-1;i<23;i++){
    const x=i*48,y=90+rng()*76,spire=i%5===2
    c.fillStyle=p.far;c.fillRect(x,y,50,220)
    if(temple){
      for(let j=0;j<(spire?3:1);j++){
        const top=y-j*20,over=15-j*4
        c.fillStyle=p.far;c.fillRect(x+5,top-15,38,25)
        path(c,p.far,[x-10,top+3,x-over,top-8,x,top-6,x+24,top-20,x+48,top-6,x+48+over,top-8,x+58,top+3])
        c.fillStyle=p.glow+'8f'
        for(let k=1;k<=4;k++)c.fillRect(x+k*9,top+3,5,5)
      }
    }else{
      c.fillStyle=p.far
      c.fillRect(x+12,y-23,7,27)
      path(c,p.far,[x-4,y+2,x+18,y-17,x+52,y+2])
      if(spire){
        c.fillRect(x+15,y-50,23,53)
        if(art===0)oval(c,p.far,x+26,y-47,12,12)
        else path(c,p.far,[x+10,y-50,x+26,y-98,x+43,y-50])
        c.fillRect(x+25,y-(art===0?73:106),2,27)
      }
    }
    c.fillStyle=p.glow+'99'
    for(let k=0;k<14;k++)if(rng()<.53)c.fillRect(x+4+k%5*9,y+14+Math.floor(k/5)*12,3,6)
  }
  c.fillStyle=band(c,0,256,p.haze+'00',p.dark+'88',p.dark)
  c.fillRect(0,0,1024,256)
}

function roof(c:Ink,p:Theme,art:number){
  const rng=random(519+art)
  const moon=art===2,temple=art===1||art===3
  c.fillStyle=band(c,62,146,p.dark,p.fold,p.dark);c.fillRect(0,0,512,256)
  // Window recesses, mullions and lit glass.
  for(let i=0;i<4;i++){
    const x=64+128*i,top=99,h=moon?77:61
    const arch=(margin:number,color:Color)=>{
      const w=20+margin
      c.fillStyle=color;c.beginPath();c.moveTo(x-w,top+h)
      if(temple)c.lineTo(x-w,top-margin)
      else {
        c.lineTo(x-w,top+13)
        if(moon)c.quadraticCurveTo(x-w,top-8,x,top-17-margin)
        else c.arc(x,top+13,w,Math.PI,2*Math.PI)
      }
      c.lineTo(x+w,temple?top-margin:top+13);c.lineTo(x+w,top+h);c.fill()
    }
    arch(7,p.tile);arch(5,p.dark);arch(0,band(c,top-6,h,p.glow,p.edge,p.sun))
    c.fillStyle=p.dark
    for(const dx of temple?[-11,0,11]:[0])c.fillRect(x+dx-2,top-14,4,h+15)
    for(const y of [top+14,top+40])c.fillRect(x-20,y,40,4)
    c.fillRect(x-30,top+h,60,8)
    halo(c,x,top+20,p.glow,52)
    c.fillStyle='#130c226b';c.fillRect(x-64,81,11,131)
    c.fillStyle=p.tile;c.fillRect(x-54,85,2,93)
  }
  c.fillStyle=band(c,92,80,'#0b0c1800',p.dark+'e5');c.fillRect(0,92,512,164)
  // Three overlapping rows of glazed barrel tiles or slate shingles.
  for(let j=2;j>=0;j--){
    const y=10+j*19
    for(let i=-1;i<17;i++){
      const x=i*32+(j%2)*16,slant=temple?-5:-9
      c.fillStyle=band(c,y,24,p.fold,(rng()>.48?p.tile:p.fold),p.tile)
      c.beginPath()
      c.moveTo(x,y);c.lineTo(x+32,y);c.lineTo(x+32+slant,y+18)
      c.quadraticCurveTo(x+18+slant,y+29,x+slant,y+18)
      c.closePath();c.fill();c.strokeStyle=p.dark+'cb';c.lineWidth=1.6;c.stroke()
      path(c,p.sun+'a3',[x+1,y,x+7,y,x+4+slant,y+20,x+slant,y+18])
      c.strokeStyle=p.sun;c.lineWidth=1.5;c.beginPath();c.moveTo(x+1+slant,y+17)
      c.quadraticCurveTo(x+8+slant,y+22,x+20+slant,y+21);c.stroke()
    }
  }
  c.fillStyle=band(c,70,12,p.tile,p.fold,p.dark);c.fillRect(0,70,512,14)
  c.fillStyle=p.sun;c.fillRect(0,71,512,1.5)
  c.fillStyle=band(c,0,20,p.edge,p.sun,p.tile,p.fold,p.dark);c.fillRect(0,0,512,20)
  for(let i=0;i<16;i++){
    const x=32*i
    path(c,p.dark+'ad',[x,0,x+2,0,x-3,18,x-6,18])
    path(c,p.edge+'c0',[x+2,0,x+4,0,x,13])
    c.fillStyle=p.edge;c.fillRect(x+3,1,27,1)
  }
}

function cap(c:Ink,p:Theme,art:number){
  const rng=random(47+art)
  c.fillStyle=p.dark+'a6';c.fillRect(86,6,10,150)
  c.fillStyle=p.tile;c.fillRect(90,4,4,68)
  // Hot highlights mark the jump edge.
  c.fillStyle=p.edge;c.fillRect(48,0,48,4)
  for(let x=49;x<95;x+=13)path(c,p.edge,[x,4,x+8,4,x+4,11,x-2,11])
  if(art===3||art===1){
    c.fillStyle=p.dark;c.fillRect(56,72,4,42)
    halo(c,58,108,p.glow,54)
    oval(c,'#8d1931',58,109,17,22)
    oval(c,'#fc5824',58,107,15,19)
    oval(c,'#ffb938',58,107,11,19)
    oval(c,p.edge,58,106,6,18)
    for(const dy of [84,128]){
      c.fillStyle=p.dark;c.fillRect(49,dy,18,6)
      c.fillStyle=p.sun;c.fillRect(50,dy,15,2)
    }
    c.fillStyle=p.glow;c.fillRect(56,134,4,13)
  }
  for(let j=0;j<5;j++){
    let x=25+j*14
    const extent=1+(j*j+art+6)%4+j
    for(let k=0;k<extent;k++){
      x+=rng()*4-2
      const y=11+11*k,dx=k%2===0?1:-1
      oval(c,p.dark,x,y+3,5,11,-dx)
      oval(c,p.leaf,x,y,5,10,-dx)
      oval(c,p.tip,x+1,y-2.5,3,8,-dx)
      if(art===1||art===0&&rng()<.24){
        for(let z=0;z<4;z++)oval(c,z%2?'#f76596':'#ffb5c7',x+5*Math.sin(z*1.6),y+5*Math.cos(z*1.6),4,4)
        oval(c,p.edge,x,y,2.3,2.3)
      }
    }
  }
}

function flag(c:Ink,p:Theme){
  c.fillStyle=p.dark;c.fillRect(6,15,9,211)
  c.fillStyle=p.sun;c.fillRect(7,14,3,211)
  oval(c,p.glow,10,12,8,8)
  halo(c,10,12,p.glow,23)
  c.fillStyle=p.dark;c.fillRect(15,21,98,56)
  for(let i=0;i<7;i++)for(let j=0;j<4;j++){
    c.fillStyle=(i+j)%2?p.dark:p.edge;c.fillRect(15+i*14,21+j*14,14,14)
  }
  c.fillStyle=p.tile;c.fillRect(15,77,98,5)
}

export function createShowcaseStage(scene:Phaser.Scene,run:Run,reduced:boolean,art=-1, atmosphere?:import('../artKits').ArtKit['atmosphere']){
  const p=themes[art]??sunset
  const sky=scene.add.image(0,0,'sky').setOrigin(0).setDisplaySize(1024,576).setScrollFactor(0)
  texture(scene,'skyline',1024,256,c=>skyline(c,p,art))
  texture(scene,'mist',32,512,c=>{
    c.fillStyle=band(c,0,512,p.dark+'42',p.haze+'00',p.haze+'04',p.haze+'1c',p.dark+'73',p.dark+'cf')
    c.fillRect(0,0,32,512)
  })
  scene.add.image(0,0,'mist').setOrigin(0).setScrollFactor(0).setDisplaySize(960,540)
  const mid=scene.add.tileSprite(0,284,960,256,'skyline').setOrigin(0).setScrollFactor(0).setAlpha(.76)
  texture(scene,'ridge',512,256,c=>roof(c,p,art))
  texture(scene,'cap',96,160,c=>cap(c,p,art))
  texture(scene,'finish',120,225,c=>flag(c,p))
  for(const r of run.roofs){
    scene.add.tileSprite(r.x,r.y,r.end-r.x,164,'ridge').setOrigin(0)
    scene.add.image(r.end,r.y,'cap').setOrigin(1,0)
    scene.add.rectangle(r.x,r.y+5,6,156,0x130b28,.62).setOrigin(0)
  }
  scene.add.image(run.finishX-10,run.roofs.at(-1)!.y,'finish').setOrigin(0,1)
  // Gently rising sparks, drifting petals and starlight. The camera and
  // jump silhouette remain stable even when decorative motion is enabled.
  const rng=random(91+art)
  const rain=atmosphere==='rain', snow=atmosphere==='snow'
  const particles=Array.from({length:reduced?0:rain?95:snow?68:art===1?38:24},()=>{
    const z=.45+rng()*.7
    const flake=scene.add.ellipse(0,0,(rain?2:snow?5:art===1?12:5)*z,(rain?24:snow?5:art===1?6:3)*z,
      rain?0xc0e2ff:snow?0xffffff:p.mote,.72).setScrollFactor(0)
    return {flake,z,x:rng()*1040,y:rng()*490}
  })
  return ()=>{
    if(reduced)return
    const scroll=run.x-START_X
    sky.x=-64*scroll/(run.finishX-START_X)
    mid.tilePositionX=Math.round(scroll*.24)
    for(const {flake,z,x,y} of particles){
      const t=run.tick*z
      const dy=rain?t*10:snow?t*1.4:art===1?t*.64:-t*.55
      const limit=rain||snow?580:490
      const yp=(y+dy+limit*100)%limit
      flake.setPosition(1000-(x+scroll*.24*z+(rain?t*2:9*Math.sin(t*.02)))%1040,yp-25)
      flake.setRotation(rain?.32:t*.035+x)
      flake.setAlpha((rain?.33:.6+.25*Math.sin(t*.06+y))*Math.min(1,(limit-yp)/85))
    }
  }
}
