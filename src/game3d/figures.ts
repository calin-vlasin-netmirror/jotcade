import { Group, type ShaderMaterial } from 'three'
import type { CoinArt } from '../game2d/coinArt'
import type { ModelSpec } from '../modelSpec'
import { generatedModel, poseModel } from './generatedModel'
import { Sculpt, mix, turn, type Point } from './sculpt'
import type { Scene3D } from './spec'

const ink=0x221a42,navy=0x293067,gold=0xffb423,cream=0xfff3b5,gem=0x6bffff,red=0xff3953

function weapon(m:Sculpt,type:string,x:number,y:number,z:number){
  if(type==='boomerang'){
    for(const side of [-1,1]){
      m.beam([x,y,z],[x-.26,y+side*.27,z],.095,.039,gold,5,.3)
      m.beam([x-.12,y+side*.124,z],[x-.16,y+side*.16,z],.085,.08,red)
    }
    m.ball(x,y,z,.1,.1,.1,gem,6,1)
  }else{
    m.beam([x-.1,y,z],[x+.45,y,z],.12,.094,navy,8)
    m.beam([x+.12,y,z],[x+.36,y,z],.125,.122,gold,8)
    m.beam([x+.43,y,z],[x+.48,y,z],.105,.096,gem,8,1)
    m.box(x+.12,y+.11,z,.12,.06,.08,0x36efff,1)
  }
}

// The local +X axis points forward. Limbs rotate at shoulders and hips and
// both feet share a fixed ground plane when standing still.
export function adventurer(s:Scene3D,material:ShaderMaterial,gun:string,model?:ModelSpec){
  if(model){
    const root=new Group(),body=generatedModel(model,material)
    root.rotation.order='YXZ'
    body.rotation.y=Math.PI/2
    body.scale.setScalar(Math.min(2,1.75/body.userData.height))
    root.add(body)
    const item=gun?firstWeapon(gun).mesh(material):undefined
    if(item)root.add(item)
    return {root,animate(t:number,speed:number,air:boolean,firing:boolean,dash:boolean,flying:boolean,interacting=false){
      poseModel(body,t,air ? .25:speed,undefined,firing?'attack':air?'jump':interacting?'interact':undefined)
      root.rotation.z=dash?-.24:air?-.085:-.04*speed
      if(item){
        item.visible=!flying
        item.position.set(firing ? .36:.26,.65+.05*Math.sin(15*t)*speed,.39)
        item.rotation.z=firing ? .12:-.16
      }
    }}
  }
  const root=new Group(),torso=new Group()
  root.add(torso)
  const color=parseInt(s.heroColor.slice(1),16),dark=mix(color,0x660b38,.54)
  const fabric=color===0xff9b3f?red:color
  const robot=s.hero==='robot',knight=s.hero==='knight'
  const metal=robot?0x6d83bd:0xb4caef
  const body=new Sculpt()
  body.rings(0,0,0,10,[[.33,0,0,ink],[.35,.28,.33,navy],[.4,.29,.33,gold],
    [.53,.21,.25,dark],[.59,.23,.27,ink],[.78,.24,.32,color],[.87,.14,.18,navy]])
  body.box(.221,.556,0,.05,.11,.15,gold)
  body.ball(0,.858,0,.29,.114,.36,fabric,10)
  body.ball(.283,.822,0,.058,.07,.066,gold,7,.43)
  const chest=body.mesh(material)
  torso.add(chest)
  const hood=new Sculpt()
  hood.ball(-.04,.014,0,.432,.432,.472,knight?metal:color,12)
  hood.ball(.203,.009,0,.258,.325,.39,ink,12)
  if(!robot){
    hood.ball(.254,-.017,0,.234,.263,.339,0xffbc79,12,.32)
    for(const side of [-1,1]){
      hood.ball(.439,.01,side*.136,.048,.083,.047,ink,8)
      hood.ball(.479,.041,side*.136,.011,.025,.017,0xfffdde,6,1)
      hood.ball(.428,-.076,side*.207,.022,.031,.052,0xff795f,7,.48)
      hood.beam([.475,-.104,0],[.466,-.087,side*.046],.012,.012,ink,5)
    }
    for(let i=-2;i<=2;i++)hood.beam([.31,.228,i*.104],[.436,.104+(i%2)*.022,i*.108-.028],.097,.034,0x602548)
  }else{
    for(const side of [-1,1])hood.ball(.436,.003,side*.125,.026,.103,.05,gem,7,1)
  }
  if(knight){
    hood.rings(-.02,0,0,12,[[.126,.47,.49,ink],[.161,.481,.505,gold],[.214,.463,.481,color],
      [.354,.341,.357,metal],[.454,.147,.156,metal],[.48,0,0,gold]])
    hood.beam([.45,.171,0],[.036,.454,0],.042,.04,gold)
    hood.beam([.036,.454,0],[-.474,.17,0],.04,.034,gold)
    hood.ball(0,.457,0,.09,.068,.09,gold,7)
    hood.beam([0,.49,0],[-.136,.68,0],.066,.118,color,7)
    hood.beam([-.136,.68,0],[-.44,.564,0],.119,.09,mix(fabric,color,.4),7)
    hood.beam([-.44,.564,0],[-.61,.32,0],.094,.006,fabric,7)
  }
  for(const side of [-1,1]){
    const z=side*.415
    hood.ball(.045,-.028,z,.137,.185,.067,knight?gold:dark,7)
    hood.ball(.053,-.018,z*1.1,.085,.114,.047,robot?gem:color,7,.44)
    if(robot)hood.beam([.025,.11,z],[-.225,.49,z],.044,.012,gem,6,.83)
  }
  const head=hood.mesh(material)
  head.position.y=1.225
  torso.add(head)
  const capeArt=new Sculpt()
  capeArt.rings(0,0,0,8,[[-.62,.076,.362,gold,0,-.22],[-.568,.077,.363,gold,0,-.203],
    [-.3,.091,.314,fabric,0,-.112],[0,.068,.268,mix(fabric,color,.4)]])
  capeArt.star(-.247,-.29,0,.137,cream)
  const cape=capeArt.mesh(material)
  cape.position.set(-.205,.874,0)
  torso.add(cape)
  const limbs=[-1,1].map(side=>{
    const arm=new Sculpt()
    arm.ball(0,0,0,.167,.144,.158,knight?metal:color)
    arm.cone(0,-.268,0,.104,.118,.24,navy,7)
    arm.cone(0,-.23,0,.138,.142,.062,gold,7)
    arm.ball(.036,-.308,0,.114,.12,.122,robot?metal:0x7a3f34)
    const hand=arm.mesh(material)
    hand.position.set(0,.756,side*.333)
    torso.add(hand)
    let item
    if(side===1 && gun){
      const art=new Sculpt()
      weapon(art,gun,0,0,0)
      item=art.mesh(material)
      item.position.set(.098,-.297,0)
      hand.add(item)
    }
    const leg=new Sculpt()
    leg.cone(0,-.266,0,.109,.108,.28,navy)
    leg.cone(0,-.348,0,.122,.14,.193,robot?metal:0x7e3941)
    leg.cone(0,-.219,0,.144,.139,.047,gold)
    leg.ball(.052,-.308,0,.181,.11,.125,robot?metal:0x873928)
    leg.box(.044,-.375,0,.301,.065,.212,ink)
    const foot=leg.mesh(material)
    foot.position.set(0,.402,side*.157)
    root.add(foot)
    return {side,hand,foot,item}
  })
  return {root,animate(t:number,speed:number,air:boolean,firing:boolean,dash:boolean,flying:boolean){
    const step=Math.sin(t*15)
    torso.position.y=.024*Math.sin(t*3.6)+Math.abs(step)*speed*.072
    torso.rotation.z=dash?-.32:air?-.095:-.08*speed
    head.rotation.y=.082*Math.sin(t*2.3)
    head.rotation.z=.032*Math.sin(t*2.6)
    cape.rotation.z=-.16-.6*speed-.15*Math.sin(t*7)-(air?.32:0)
    for(const {side,hand,foot,item} of limbs){
      foot.rotation.z=side*(air?.52:step*speed*.8)
      hand.rotation.z=item && firing?1.31:air?.73:-side*step*speed*.61+.15
      hand.rotation.x=-side*(air?.91:.12)
      if(item){
        item.visible=!flying
        item.rotation.z=-hand.rotation.z*.94
      }
    }
  }}
}

export function firstWeapon(type:string){
  const m=new Sculpt()
  m.ball(0,-.14,0,.134,.14,.126,0x7a4135)
  if(type)weapon(m,type,0,0,0)
  return m
}

// Merge like-coloured pixels horizontally. Only exposed contours need side
// walls, so transparent cutouts remain visible from every angle.
export function collectible(art:CoinArt){
  const m=new Sculpt(),colors=art.palette.map(hex=>parseInt(hex.slice(1),16))
  const p=1.04/12,r=.088
  const filled=(i:number,j:number)=>!!Number(art.rows[i]?.[j])
  for(let i=0;i<12;i++){
    const row=art.rows[i],y=(6-i)*p,b=y-p
    for(let j=0;j<12;){
      if(!filled(i,j)){j++;continue}
      const a=j,color=colors[Number(row[j])-1]
      while(j<12 && row[j]===row[a]){
        const v=(j-6)*p
        if(!filled(i-1,j))m.quad([-r,y,v],[-r,y,v+p],[r,y,v+p],[r,y,v],color,.35)
        if(!filled(i+1,j))m.quad([-r,b,v],[r,b,v],[r,b,v+p],[-r,b,v+p],color,.35)
        j++
      }
      const l=(a-6)*p,h=(j-6)*p
      for(const x of [-r,r])m.quad([x,y,l],[x,y,h],[x,b,h],[x,b,l],color,1)
      if(!filled(i,a-1))m.quad([-r,y,l],[r,y,l],[r,b,l],[-r,b,l],color,.3)
      if(!filled(i,j))m.quad([-r,y,h],[-r,b,h],[r,b,h],[r,y,h],color,.3)
    }
  }
  return m
}

export function token(id:string){
  const m=new Sculpt()
  if(id==='boomerang')weapon(m,id,.12,0,0)
  else if(id==='shot'||id==='wave'){
    m.beam([-.56,0,0],[.07,0,0],.014,.213,id==='shot'?gold:red,8,.94)
    m.ball(.08,0,0,.29,.214,.22,id==='shot'?cream:0xff8842,7,1)
    if(id==='wave')m.beam([0,0,-2],[0,0,2],.119,.119,red,8,1)
  }else if(id==='magnet'){
    for(const side of [-1,1]){
      m.box(0,.15,side*.325,.3,.68,.28,red,.32)
      m.box(0,.46,side*.325,.3,.22,.28,0xdcefff)
      m.beam([0,-.176,side*.324],[0,-.397,side*.137],.183,.178,red,7)
    }
    m.beam([0,-.395,-.14],[0,-.395,.14],.182,.182,red,7)
  }else if(id==='ward'){
    m.rings(0,0,0,8,[[-.63,0,0,ink],[-.21,.164,.448,0x127bff],[.38,.165,.574,0x23ddff,.41],
      [.52,0,0,gem,.63]])
    m.star(-.18,.034,0,.296,cream,1,4)
    m.star(.18,.034,0,.296,cream,1,4)
  }else{
    m.beam([-.075,0,0],[.075,0,0],.512,.512,0xff8a13,16,.67)
    for(const side of [-1,1]){
      m.beam([side*.075,0,0],[side*.11,0,0],.507,.443,0xffdf53,16,.94)
      m.beam([side*.109,0,0],[side*.12,0,0],.383,.381,0xe3650f,16,.84)
      m.star(side*.128,0,0,.334,0xffed71)
    }
  }
  return m
}

export function foe(world:number,boss:boolean){
  const m=new Sculpt()
  const shell=world===1?0x985439:world===2?0xff505c:0xad78ff
  const trim=world===1?0x70db47:world===2?0x35e8ff:0xf3f2ff
  m.ball(0,0,0,.56,.422,.55,boss?shell:red,10)
  m.ball(.368,.017,0,.231,.261,.462,ink,9)
  for(const side of [-1,1]){
    m.beam([.587,.008,side*.085],[.538,.102,side*.281],.051,.084,world===3?0xff659c:0xffcc4b,6,1)
    m.beam([.471,-.126,side*.172],[.47,-.281,side*.175],.045,.005,cream)
    const z=side*.53
    m.ball(.005,-.14,z,.219,.213,.163,boss?shell:navy,7)
    m.ball(.022,-.336,side*.273,.228,.162,.155,ink,7)
    m.beam([-.047,.163,side*.37],[-.178,.447,side*.651],.136,.002,trim,6)
    if(boss){
      m.ball(.138,-.02,z*1.2,.24,.23,.208,shell,7)
      m.beam([.14,.106,z*1.25],[.23,.34,z*1.49],.152,.012,trim,6)
      m.ball(.364,-.028,z*1.26,.049,.087,.083,trim,7,.74)
    }
  }
  m.cone(0,.262,0,.48,.33,.16,boss?trim:shell,10)
  m.cone(0,.396,0,.342,.314,.1,gold,10,.6)
  m.cone(0,.496,0,.281,.265,.026,cream,10,.93)
  return m
}

export function guide(world:number){
  const m=new Sculpt()
  const color=world===1?0x71d856:world===2?0x32dbc1:0x9964fa
  m.ball(0,-.178,0,.303,.31,.335,color,8)
  m.ball(.247,-.197,0,.104,.207,.203,cream)
  m.ball(0,.124,0,.421,.359,.468,color,10)
  if(world===3){
    m.star(.24,.529,0,.218,gold)
    m.ball(.301,.122,0,.176,.216,.371,ink,10)
    m.ball(0,-.466,0,.112,.16,.109,gem,7,.86)
  }else m.ball(.339,.031,0,.113,.134,.236,cream)
  for(const side of [-1,1]){
    m.ball(.038,-.149,side*.35,.129,.183,.106,color)
    if(world===1){
      m.beam([0,.348,side*.266],[-.088,.547,side*.415],.138,.002,color)
      m.ball(.319,.119,side*.16,.137,.196,.176,cream)
      m.ball(.075,-.435,side*.145,.127,.069,.08,gold,6)
    }else m.ball(0,.327,side*.37,.091,.12,.101,color,7)
    m.ball(.449,.125,side*.161,.041,.087,.064,world===3?gem:ink,7,.73)
    m.ball(.477,.16,side*.158,.022,.026,.016,cream,5,1)
  }
  if(world!==3)m.ball(.46,.034,0,.064,.041,.061,world===1?gold:ink)
  return m
}

export function speech(){
  const m=new Sculpt()
  m.ball(0,0,0,.065,.284,.284,gold,9,.84)
  for(const side of [-1,1]){
    m.box(.069*side,.062,0,.024,.21,.075,ink)
    m.ball(.066*side,-.102,0,.024,.047,.047,ink,6)
  }
  return m
}

export function portal(final:boolean){
  const m=new Sculpt()
  for(const side of [-1,1]){
    m.cone(0,-1,side*1.19,.215,.155,2.2,navy,8)
    for(const y of [-.68,.68,1.1])m.cone(0,y,side*1.19,.24,.24,.125,gold,8,.68)
  }
  for(let i=0;i<14;i++){
    const point=(k:number):Point=>[0,1+1.21*Math.sin(k*Math.PI/14),1.21*Math.cos(k*Math.PI/14)]
    m.beam(point(i),point(i+1),.189,.19,i%2===0?gem:0x7972ff,6,.68)
  }
  if(final){
    for(const side of [-1,1])m.ball(0,.246,side*.247,.158,.312,.31,red,9,.72)
    m.rings(0,0,0,8,[[-.5,0,0,red],[.183,.16,.568,red,.74]])
  }else{
    m.star(0,.267,0,.48,cream)
    for(let i=0;i<10;i++)m.ball(0,.267+.74*Math.cos(turn*i/10),.74*Math.sin(turn*i/10),.062,.062,.062,gem,5,1)
  }
  return m
}
