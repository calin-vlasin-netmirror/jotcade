import {Group, type ShaderMaterial} from 'three'
import type {StageEnvironment} from './environment'
import type {Palette} from './sky'
import {mix,random,Sculpt,turn,type Point} from './sculpt'

type Landing={x:number;y:number;z:number;depth:number}
type Glow=(x:number,y:number,z:number,tint:number,size:number,opacity:number)=>void
type Animation=(t:number,glow:Glow)=>void
type Decoration=StageEnvironment['decor'][number]
const bark=0x794044,coal=0x201b39

// Points are local to a single outcrop. Light effects use the shared sprite
// pool after the player, collectibles and combat feedback have been drawn.
function outcrop(env:StageEnvironment,p:Palette,r:()=>number,side:number,feature:Decoration|undefined,
  mobile:boolean,material:ShaderMaterial){
  const m=new Sculpt(),lights:Animation[]=[]
  const accent=parseInt(env.accent.slice(1),16)
  const snow=env.biome==='tundra',sand=env.biome==='desert',hot=env.biome==='volcanic'
  const turf=snow?0xe2f4ff:sand?0xe7b86e:hot?0x492c4e:p.grass
  const lip=mix(turf,p.dark,.33)
  const radius=2.25+r()*.49
  const phase=r()*turn
  const cascade=feature==='waterfall'||feature==='lava'
  const flowSide=(x:number,z:number)=>-z*side*.88-x*.475
  const stone=mix(p.rock,coal,.25)
  m.rings(0,0,0,8,[
    [-radius*(2+r()),0,0,stone,0,.5,side*.68],
    [-2.5,radius*.73,radius*.75,stone],
    [-.53,radius*.94,radius*.98,p.rock],
    [-.19,radius,radius,lip],[0,radius*.96,radius*.96,turf],[0,0,0,turf],
  ],phase)
  for(let i=0;i<7;i++){
    const a=phase+turn*i/7,x=radius*Math.cos(a)*.85,z=radius*Math.sin(a)*.83
    m.rings(x,-.45,z,5,[[-1.9-r()*2,0,0,stone,0,-x*.34,-z*.33],
      [-.32,.49,.46,mix(p.rock,p.stone,r()*.4)],[0,.31,.4,stone],[.11,0,0,lip]])
  }

  function lamp(x:number,y:number,z:number,color:number,size:number,speed=2.1){
    lights.push((t,glow)=>glow(x,y,z,color,size,.54+Math.sin(t*speed+x+phase)*.16))
  }

  function mushroom(x:number,z:number,h:number,tint:number){
    const cap= .36*h,stem=mix(tint,0xfff2cf,.68),shine=mix(tint,0xffffff,.42)
    m.rings(x,0,z,8,[
      [0,h*.16,h*.16,stem],[h*.24,h*.1,h*.1,stem,.23],
      [h*.62,h*.12,h*.12,stem,.47],[h*.72,cap,cap,shine,1],
      [h*.76,cap,cap,tint,1],[h*.93,cap*.62,cap*.62,tint,.51],
      [h,0,0,mix(tint,0xffffff,.36),.56],
    ],phase)
    for(let i=0;i<5;i++){
      const a=phase+i*turn/5
      m.ball(x+Math.cos(a)*cap*.775,h*.845,z+Math.sin(a)*cap*.775,cap*.14,cap*.095,cap*.14,0xfff9da,4,1)
    }
    lamp(x-.26*h,h*.69,z-.23*h*side,tint,h*1.31)
  }

  function crystals(x:number,z:number,h:number){
    for(let i=-1;i<=1;i++){
      const c=i===0?accent:mix(accent,p.cyan,.75)
      const scale=h*(i===0?1:.67)
      m.rings(x+i*h*.073,0,z+i*.037*h,5,[
        [-.22,.12*h,.12*h,p.rock],[scale*.68,.13*h,.13*h,c,.39,h*i*.142,i*.13],
        [scale,0,0,mix(0xffffff,c,.33),.88,h*i*.19,i*.17],
      ],phase)
    }
    lamp(x-.14*h,h*.68,z-.08*h*side,accent,h)
  }

  function bloom(x:number,y:number,z:number,h:number){
    for(let i=0;i<5;i++){
      const a=i*turn/5+phase
      m.tri([x,y,z],[x+h*Math.cos(a),y+.71*h,z+h*Math.sin(a)],
        [x+.65*h*Math.cos(a+.83),y+h,z+.65*h*Math.sin(a+.83)],mix(accent,0xff85bf,.38),.72)
    }
    m.cone(x,y,z,h*.18,h*.34,h*.8,0xffef82,4,.91)
  }

  function plant(x:number,z:number,h:number){
    const lightLeaves=mix(p.leaves,p.foliage,r()*.6)
    switch(env.vegetation){
      case 'cacti': {
        const green=mix(0x33bd89,p.leaves,.26)
        m.cone(x,0,z,h*.11,h*.085,h,green)
        for(const s of [-1,1]){
          const y=h*(s>0?.42:.28)
          const a:Point=[x+s*h*.1,y,z+s*h*.15]
          m.beam([x,y-h*.085,z],a,h*.062,h*.059,green)
          m.cone(...a,h*.07,h*.05,h*.31,green)
        }
        bloom(x,h,z,h*.11)
        break
      }
      case 'palms': {
        const dx=h*.16
        m.rings(x,0,z,6,[[0,h*.089,h*.089,bark],[h*.34,h*.066,h*.066,bark,0,-h*.026],
          [h*.67,h*.046,h*.046,0xa35b39,0,dx*.29],[h*.86,h*.042,h*.042,bark,0,dx]])
        for(let i=0;i<9;i++){
          const a=i*turn/9+phase,k=i%2?.57:.4
          const point=(distance:number,up:number,w=0):Point=>[
            x+dx+h*(distance*Math.cos(a)-w*Math.sin(a)),h*up,z+h*(distance*Math.sin(a)+w*Math.cos(a))]
          const base=point(0,.84),tip=point(k,i%2?.65:.82),ridge=point(k*.42,i%2?.91:1)
          for(const s of [-1,1]){
            const edge=point(.26,(i%2?.91:1)-.063,s*.093)
            m.tri(base,ridge,edge,s===1?p.leaves:lightLeaves,.25)
            m.tri(tip,ridge,edge,s===1?lightLeaves:p.foliage,.21)
          }
        }
        break
      }
      case 'pines':
        m.cone(x,0,z,.08*h,.038*h,h*.52,bark,6)
        for(let i=0;i<3;i++){
          const y=h*(.15+i*.205),w=(.27-.057*i)*h,c=mix(p.dark,lightLeaves,.32+i*.33)
          m.rings(x,y,z,8,[[0,0,0,c],[0,w,w,c],[.073*h,w*.92,w*.92,c],
            [.096*h,w*.97,w*.97,snow?0xdaf4ff:c],[h*.46,0,0,snow?0xf6fcff:c]],phase+.24*i)
        }
        break
      case 'oaks': {
        m.rings(x,0,z,6,[[0,.17*h,.17*h,bark],[.18*h,.085*h,.086*h,bark],
          [.42*h,.069*h,.07*h,bark,0,-.056*h],[.74*h,.045*h,.04*h,bark]])
        for(let i=0;i<3;i++){
          const a=turn*i/3+phase
          const end:Point=[x+h*.22*Math.cos(a),.65*h,z+h*.22*Math.sin(a)]
          m.beam([x-.047*h,h*.41,z],end,.055*h,.026*h,bark,5)
          m.ball(...end,h*.217,h*.2,h*.2,mix(p.dark,lightLeaves,.41+i*.21),6)
        }
        m.ball(x,h*.81,z,h*.28,h*.22,h*.27,lightLeaves,7)
        m.ball(x-.12*h,h*.91,z+.042*h,h*.16,h*.14,h*.17,mix(lightLeaves,p.foliage,.59),6)
        break
      }
      case 'crystals':crystals(x,z,h*.83);break
      case 'mushrooms':mushroom(x,z,h*.84,accent);break
    }
  }

  if(env.vegetation!=='none' && env.density>0){
    const big=feature==='arches'||feature==='ruins'
    const h=(4.62+2.14*r())*(big?.74:1)*(env.density===1?.69:1)
    plant(big?1.18:.66,side*1.1,h)
    if(env.density>1)plant(-1.1,side*.85,h*(.45+r()*.14))
    if(env.density===3 && !cascade)plant(1.65,-side*.46,h*.59)
    if(env.density===3){
      // Stagger the outer canopy. Gaps between islets read as a deeper
      // forest while the playable route still has a clear silhouette.
      const x=-2.1+r()*3.5,z=side*(6.4+r()*1.1)
      m.rings(x,0,z,7,[[-22,3.2,3.2,stone],[-4,4,3.7,p.rock],
        [-.38,3.65,3.44,stone],[0,3.57,3.37,lip],[0,0,0,turf]],phase)
      plant(x-.89,z,h*(.98+r()*.41))
      if(!mobile)plant(x+1.51,z+side*.64,h*(.59+r()*.37))
    }
    for(let i=0;i<env.density*(mobile?6:11);i++){
      const a=r()*turn,x=1.8*Math.cos(a),z=1.8*Math.sin(a)
      if(cascade && flowSide(x,z)>0 && Math.abs(x*.88-z*side*.475)<1.37)continue
      const h=.16+r()*.38
      for(const sign of [-1,1]){
        m.tri([x-.095,0,z],[x+.095,0,z+.062],[x+h*.34*sign,h,z+h*.36*sign],i%2?p.leaves:p.foliage,.17)
      }
    }
  }

  if(cascade){
    // Bend each strip over the lip, down into the distant valley. The
    // surface shader's animated emissive band uses 2 as its flow channel.
    const lava=feature==='lava',c= lava?0xff4e12:0x308ada
    const shine=lava?0xffd140:0xa1ffff
    const end=side*2.41
    const width=2.26/(mobile?8:13)
    const at=(x:number,k:number,y:number):Point=>[x-k*.49,y,-k*end*.86-x*side*.545]
    // A rocky spring and banks hide the seam where the flow leaves the
    // island. Their widths follow the diagonal run of the stream.
    for(let i=-2;i<=2;i++){
      const h=.32+r()*.55
      m.ball(...at(i*.56,-.093,.06),.58,h,.55,stone,5)
      m.ball(...at(i*.53,.093,.14),.38,.11,.32,i%2===0?c:shine,5,.92)
    }
    for(const sign of [-1,1])for(let i=0;i<4;i++){
      const x=sign*(1.25+r()*.06),k=i*.22+.16
      m.ball(...at(x,k,.02),.34,.14+r()*.27,.52,mix(stone,p.rock,r()),5)
    }
    for(let i=0;i<(mobile?8:13);i++){
      const edge=-1.15+i*width
      const body=mix(c,shine,r()*.66)
      let a=at(edge,.06,.08),b=at(edge+width,.06,.08)
      for(const [k,y] of [[.93,.07],[1.16,.046],[1.24,-.25],[1.29,-.82],[1.31,-2.7],[1.34,-6],[1.38,-11],[1.43,-30]]){
        const d=at(edge,k,y),e=at(edge+width,k,y)
        m.quad(a,b,e,d,k===1.24?shine:body,2)
        a=d;b=e
      }
      if(i%2===0)m.ball(...at(edge,.99,.068),width*.7,.134,width*.7,shine,5,.84)
    }
    lights.push((t,glow)=>{
      for(let i=0;i<5;i++){
        const q=(i*.2+t*(lava?.33:.72))%1
        const [x,y,z]=at(Math.sin(i*4.32)*.83,1.35,-6.8*q*q)
        glow(x,y,z,shine,lava?1.4:.57,1-q)
      }
    })
  }else if(feature==='torches'||feature==='lanterns'){
    for(const sign of [-1,1]){
      const x=sign*.97,z=-side*.95,y=sign===1?2.36:1.67
      m.cone(x,0,z,.29,.17,.62,p.stone,6)
      m.cone(x,.58,z,.101,.108,y-.51,bark)
      if(feature==='torches'){
        m.cone(x,y-.07,z,.14,.36,.24,coal)
        m.rings(x,y+.17,z,6,[[0,.21,.21,0xff6719],[.33,.28,.28,0xffc343,1],
          [.63,.131,.11,0xff6821,1,.048],[.93,0,0,0xff3511,1,-.12]])
        lamp(x-.28,y+.5,z,0xff8013,2.71,11)
      }else{
        m.rings(x,y,z,6,[[0,.34,.34,bark],[.1,.32,.32,0xffb435,.55],[.66,.38,.38,0xffed81,1],
          [.75,.48,.48,coal],[.99,.1,.1,mix(bark,accent,.37)],[1.16,0,0,0xffcd66,.67]])
        lamp(x-.35,y+.42,z-side*.21,0xffb23d,2.87)
      }
    }
  }else if(feature==='arches'||feature==='ruins'){
    const h=feature==='arches'?2.34:3.85
    for(const sign of [-1,1]){
      const x=sign*1.37,y=sign===-1&&feature==='ruins'?1.63:h,z=-side*.73
      m.box(x,.26,z,.97,.52,.97,p.stone)
      m.cone(x,.49,z,.35,.32,y-.49,p.stone,8)
      m.box(x,y,z,.96,.37,.96,p.stone)
      m.box(x,y-.33,z,.74,.113,.74,accent,.88)
    }
    if(feature==='arches'){
      const point=(i:number,radius:number):Point=>[Math.cos(Math.PI*i/9)*radius,h+Math.sin(Math.PI*i/9)*radius,-side*.73]
      for(let i=0;i<9;i++){
        m.beam(point(i,1.37),point(i+1,1.37),.41,.41,i%2?p.rock:p.stone,6)
        m.beam(point(i,.96),point(i+1,.96),.053,.053,accent,5,.97)
      }
      m.ball(0,h+1.37,-side*1.13,.24,.41,.22,accent,5,.88)
      lamp(0,h+1.37,-side*1.3,accent,2.34)
    }else{
      for(let i=0;i<4;i++)m.box(-.62+i*.38,.14,-side*(.45+r()),.31,.28,.58,p.stone)
    }
  }else if(feature==='rocks'){
    for(let i=0;i<5;i++){
      const h=.65+r()*2.35
      m.rings(-1.34+i*.61,0,-side*(.55+r()),5,[[0,.68,.67,p.rock],
        [h*.69,.54,.41,i%2?p.stone:p.rock],[h,.22,.18,p.stone],[h,0,0,snow?0xffffff:p.stone]],r()*turn)
    }
  }else if(feature==='mushrooms'){
    mushroom(-.3,-side*.91,2.83,mix(accent,0xff30a5,.51))
    mushroom(1,-side*1.22,1.6,accent)
    mushroom(-1.36,-side*.96,.87,p.cyan)
  }else if(feature==='crystals'){
    crystals(-.38,-side*.92,3.44)
  }else if(feature==='flowers'){
    for(let i=0;i<(mobile?12:19);i++){
      const a=r()*turn,x=Math.cos(a)*1.57,z=Math.sin(a)*1.57,h=.34+r()*.51
      m.cone(x,0,z,.046,.036,h,p.leaves,4)
      bloom(x,h,z,.24+r()*.27)
    }
  }
  const mesh=m.mesh(material)
  return {mesh,lights}
}

export function environmentDetails(env:StageEnvironment,seed:number,mobile:boolean,material:ShaderMaterial,
  palette:Palette,route:Landing[]){
  const group=new Group()
  const features=env.decor.filter(key=>key!=='fireflies')
  const planted=env.vegetation!=='none' && env.density>0
  // The left and right banks are always outside the entire local jump
  // corridor, including adjacent platforms, lifts, and the wider boss arena.
  const anchors=(!features.length && !planted?[]:route).map((tile,i)=>{
    const side=i%2===0?1:-1
    const r=random(seed+983*i)
    const bound=route.slice(Math.max(0,i-2),i+3).reduce(
      (n,ledge)=>Math.max(n,ledge.z*side+ledge.depth/2),0)
    const feature=features.length?features[i%features.length]:undefined
    const x=tile.x+(i===0?2.6:(r()-.5)*1.34)
    const y=tile.y+((feature==='waterfall'||feature==='lava')?.63:-2.46)+r()*1.45
    const z=side*(bound+4.04+r()*.39)
    const local=seed+7919*(i+1)
    let island:ReturnType<typeof outcrop>|undefined
    return (t:number,hx:number,glow:Glow)=>{
      const ahead=x-hx,fade=Math.min((ahead+6)/3,((mobile?36:51)-ahead)/9,1)
      if(fade<=0){
        if(island)island.mesh.visible=false
        return
      }
      if(!island){
        island=outcrop(env,palette,random(local),side,feature,mobile,material)
        island.mesh.position.set(x,y,z)
        group.add(island.mesh)
      }
      island.mesh.visible=true
      island.mesh.scale.setScalar(fade)
      if(fade===1 && ahead<28){
        const emit:Glow=(u,h,v,c,d,a)=>glow(x+u,y+h,z+v,c,d,a)
        for(const light of island.lights)light(t,emit)
      }
    }
  })
  return {group,update(t:number,hx:number,glow:Glow){
    for(const draw of anchors)draw(t,hx,glow)
  }}
}
