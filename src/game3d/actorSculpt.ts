import {Sculpture,ink,steel,gold,silver,shine,sides,type V} from '../arena/frostveil/modelGeometry'

// Every costume is authored in the same 32-unit bind space. Face +Z,
// ground y=0, origin between the feet. Cloth spans two joints. Plate,
// crystals and accessories stay rigid to preserve their silhouette.
export type Costume='knight'|'scout'|'robot'|'guard'|'beast'|'boss'|'drone'
export const bindPoints:[string,number,V][]=[
  ['Pelvis',-1,[0,12,0]],['Spine',0,[0,15,0]],['Neck',1,[0,22,0]],['Head',2,[0,24,0]],
  ['Mantle',1,[0,21,-3]],['Hem',4,[0,14,-5]],['Plume',3,[0,30,-1]],
]
for(const sign of sides){
  const side=sign<0?'Right':'Left',i=bindPoints.length
  bindPoints.push(
    [side+'Arm',1,[sign*5.4,20,0]],[side+'Elbow',i,[sign*6,16,.4]],[side+'Wrist',i+1,[sign*6,13,2]],
    [side+'Thigh',0,[sign*2.2,12,0]],[side+'Knee',i+3,[sign*2.2,6.6,.65]],[side+'Foot',i+4,[sign*2.2,2,0]],
  )
}
// Greyscale white is the tint mask. Geometry can be shared even when a
// script continuously changes team colours or flashes a damaged opponent.
const dye=0xffffff,leather=0x753e31,ice=shine(0x4bfffa,2),ember=shine(0xff4c2a,2),cream=0xffedbf
export function costume(shape:Costume){
  const g=new Sculpture(false,true)
  const drone=shape==='drone',machine=shape==='robot'||shape==='guard',boss=shape==='boss'
  const beast=boss||shape==='beast',knight=shape==='knight',scout=shape==='scout'
  const trim=machine?silver:gold
  const glow=beast||shape==='guard'?ember:ice
  if(drone){
    // Gimballed central optic, rear stabilizer and two independent weapon pods.
    g.attach(1)
    g.finishAs('steel')
    g.stone(0,16,0,10,8,9,steel,14)
    g.skin([[0,17,0,10,9],[0,20,0,11,10],[0,23,-1,8,7],[0,24,-2,5,4]],dye,16)
    g.ring(0,12,0,8,1,silver,16,9)
    g.ring(0,9,0,5,3,ink,12,7)
    g.finishAs('crystal')
    g.ring(0,7,0,4,.95,ice,16,5)
    g.attach(2)
    g.finishAs('steel')
    g.shaft([0,16,7],[0,16,10],5.4,4.5,ink,16)
    g.shaft([0,16,10],[0,16,10.6],4.6,4.2,silver,16)
    g.finishAs('crystal')
    g.stone(0,16,10.7,3.5,3.5,1.6,dye,12)
    g.gem(.7,16.7,12.2,.91,.91,.5,shine(cream,2))
    for(const [i,s] of sides.entries()){
      g.attach(7+6*i)
      g.finishAs('steel')
      g.stone(s*11,16,0,3,3,6,ink)
      g.skin([[s*13,14,-1,1.7,4],[s*13,17,0,3,6],[s*13,20,-1,2,4],[s*14,23,-6,.3,.6]],dye,9)
      g.shaft([s*12,16,4],[s*12,16,9],1.85,1.38,silver,10)
      g.finishAs('crystal')
      g.rod([s*12,16,8.9],[s*12,16,9.4],.88,ember,10)
      g.attach(8+6*i)
      g.finishAs('steel')
      g.shaft([s*12,15,0],[s*14,9,-4],1.6,.45,dye)
      g.attach(3)
      g.rod([s*4,21,-2],[s*6,29,-5],.33,silver)
      g.gem(s*6,29,-5,.8,1,.8,dye)
    }
    return g.finish()
  }
  // Segmented cuirass, harness, shoulder mantle and belt.
  g.attach(0,[0,0,0],1,y=>(y-13)/5)
  g.finishAs(machine?'steel':beast?'leather':'mail')
  g.skin([[0,10.4,0,3.7,2.5],[0,13,0,4.1,2.8],[0,15.6,0,3.4,2.4],[0,19,.2,5,3.3],[0,21,0,5,2.75],[0,22,0,2.2,2]],ink,14)
  g.attach(0)
  g.finishAs('leather')
  g.skin([[0,12.25,0,4.38,3.08],[0,13.75,0,4.33,3.09]],leather,16)
  g.finishAs('steel')
  g.stone(0,13,3.04,1.24,.99,.4,trim)
  for(const s of sides){
    g.finishAs('leather')
    g.stone(s*3.35,12,2,1.36,1.71,1.02,leather,8)
    g.finishAs('steel')
    g.rod([s*3.92,12.5,2.78],[s*2.92,12.5,2.91],.24,trim)
    g.gem(s*3.44,12,3.01,.32,.47,.12,trim)
  }
  g.attach(1)
  g.finishAs(scout?'cloth':beast?'leather':'steel')
  g.skin([[0,15,.3,2.5,2.3],[0,16,.25,4.3,2.8],[0,19.6,.3,5.4,3.6],[0,21.5,0,5,2.8],[0,22,0,2.6,2.46]],dye,14)
  for(const s of sides){
    g.finishAs('steel')
    g.rod([0,17,3.7],[s*3.76,20.68,2.85],.36,trim)
    g.rod([0,16,-3],[s*4,20,-2],.24,trim)
    for(let i=0;i<3;i++)g.gem(s*(2.4+i*.55),19+i*.46,3.59-i*.3,.3,.37,.26,gold)
  }
  g.finishAs('crystal')
  g.gem(0,18.9,4,1.15,1.68,.73,glow,8)
  if(knight||boss){
    g.attach(0)
    g.finishAs('cloth')
    g.skin([[0,6.82,3.43,.31,.19],[0,8.48,3.4,2.15,.34],[0,12.44,2.84,2.01,.4]],dye)
    g.finishAs('steel')
    g.gem(0,9.94,3.81,.69,1.3,.11,gold)
  }
  if(machine){
    g.attach(1)
    g.finishAs('steel')
    for(const s of sides)for(let i=0;i<3;i++){
      g.rod([s*1.3,17.46+i*.6,3.82],[s*2.72,18.16+i*.6,3.42],.16,ink)
    }
  }
  g.attach(2)
  g.finishAs(machine?'steel':'cloth')
  g.ring(0,22,0,3.8,2,machine?steel:dye,12,4.27)
  g.ring(0,23,0,3.97,.46,trim,12)
  g.attach(3)
  g.finishAs(machine||knight?'steel':beast?'leather':'cloth')
  g.skin([[0,22.93,.8,2.7,2.5],[0,24,.7,4.4,4],[0,27.8,0,5.28,4.86],[0,30,-.4,4.47,3.83],[0,31.27,-.32,2.8,2.67]],knight?silver:dye,16)
  g.finishAs(machine?'steel':'mail')
  g.stone(0,26.45,2.5,4.6,2.96,2.79,ink,14)
  if(scout){
    g.finishAs('skin')
    g.stone(0,26.38,3.1,3.95,2.48,2.81,0xeaa473,16)
    g.finishAs('cloth')
    g.skin([[0,22.4,.87,3.8,3.56],[0,24.65,1.6,4.15,4.57],[0,25.1,1.59,3.87,4.47]],dye,16)
  }
  if(knight){
    g.finishAs('steel')
    g.skin([[0,22.83,3.67,1.66,.37],[0,24,3.81,3.54,1.07],[0,25.55,4,3.81,1.59]],steel,12)
    for(let i=-2;i<=2;i++)g.rod([i*.84,23.87,4.95-Math.abs(i)*.1],[i*.92,25.36,5.57-Math.abs(i)*.12],.14,gold)
    g.rod([0,26.4,5.45],[0,30.34,3],.52,gold)
    g.rod([0,30.34,3],[0,30.35,-3.7],.63,gold)
    g.ring(0,30.9,0,2,.96,gold,12,1.3)
    g.attach(6)
    g.finishAs('cloth')
    g.skin([[0,30,-7,.3,.2],[0,31.6,-3,1,3.6],[0,33.75,-2,1.41,3.16],[0,34.6,-1.8,.5,1.68]],dye,10)
  }
  for(const s of sides){
    g.attach(3)
    g.finishAs('steel')
    g.stone(s*4.77,26.41,.42,1.01,1.81,1.56,trim,9)
    if(machine){
      g.rod([s*4.67,27,-.44],[s*5.65,32,-2],.24,silver)
      g.stone(s*4.34,25.37,1.56,1.48,1.68,1.56,ink)
      g.shaft([s*4.38,25.78,2.62],[s*4.39,25.78,3.61],1.16,.87,silver,10)
      g.finishAs('crystal')
      g.gem(s*5.65,32,-2,.37,.73,.42,glow)
      g.gem(s*4.38,25.78,3.67,.78,.68,.29,glow)
    }
    if(beast){
      g.finishAs('leather')
      g.stone(s*1.34,24.53,4.3,2.23,1.45,1.72,dye,10)
      g.stone(0,25.45,5.94,1.16,.84,.82,ink)
      g.shaft([s*1.86,23.94,4.81],[s*3.74,19.02,2.66],1.42,.08,ink,8)
      g.finishAs('rock')
      g.shaft([s*3.6,28,0],[s*6.25,30,-1],2.14,1.32,cream,9)
      g.tip([s*6.25,30,-1],[s*(boss?9:7.14),boss?35:33,-2],1.38,cream,9)
      g.tip([s*2.21,24.65,5.46],[s*2.51,21.5,5.45],.67,cream)
      if(boss){
        g.finishAs('steel')
        g.shaft([s*3.28,28.67,3.35],[0,29,4.81],.55,.72,gold)
        g.shaft([s*3.14,28.67,3.42],[s*3.53,32.25,3.31],.92,.09,gold)
        g.shaft([0,28.42,4.54],[0,33.63,3.2],1.45,.08,gold)
        g.finishAs('crystal')
        g.gem(0,30,4.86,.74,1.26,.59,ember)
      }
    }
    if(scout){
      g.finishAs('cloth')
      g.shaft([s*.14,29.21,3.45],[s*3.87,28.48,3.69],1.08,.82,dye)
      g.stone(s*3.73,25.69,3.5,.88,2.46,1.24,leather,9)
      g.finishAs('steel')
      g.ring(s*3.73,24.73,3.5,1.01,.61,gold,10)
      g.finishAs('skin')
      g.stone(s*1.77,26.5,5.46,.52,.87,.45,ink,10)
      g.gem(s*1.69,26.8,5.94,.18,.22,.17,cream)
    }else{
      g.finishAs('steel')
      g.shaft([s*.74,26.59,4.81],[s*3.56,beast?27.61:26.86,4.11],.74,1.08,ink,10)
      g.finishAs('crystal')
      g.shaft([s*.86,26.56,5.32],[s*3.28,beast?27.46:26.75,4.77],.34,.49,glow,9)
    }
  }
  // Two weighted mantle sections. Front-facing crest repeated on the back
  // so the chase camera sees the selected palette and gear.
  if(machine){
    g.attach(1)
    for(const s of sides){
      g.finishAs('steel')
      g.ring(s*2,18.44,-3,1.59,7.36,steel,9)
      g.ring(s*2,20,-3,1.76,2.6,dye,9)
      g.finishAs('crystal')
      g.ring(s*2,14.62,-3,1.04,.56,ice)
    }
  }else{
    g.attach(4,[0,0,0],5,y=>(18-y)/9)
    g.finishAs('cloth')
    g.skin([[0,6.36,-7,6,.66],[0,9,-6,6.34,1.25],[0,15,-4.55,5.2,1.24],[0,21.6,-2.7,4.47,.82]],dye,12)
    for(const s of sides){
      g.rod([s*5.61,6.8,-7],[s*4.15,21,-3.05],.32,trim)
      g.rod([0,10,-7.58],[s*3.44,15.4,-5.89],.33,trim)
      g.rod([0,19.68,-4.51],[s*3.44,15.4,-5.89],.33,trim)
    }
    g.finishAs('crystal')
    g.gem(0,15.47,-5.89,1.52,2.7,.44,glow)
  }
  for(const [i,s] of sides.entries()){
    const arm=7+6*i,x=6*s,k=2.2*s
    g.attach(arm,[0,0,0],arm+1,y=>(18-y)/4)
    g.finishAs('mail')
    g.shaft([s*5.4,20,0],[x,14.8,.89],1.65,1.32,ink,10)
    g.attach(arm)
    g.finishAs('steel')
    g.stone(x,20,0,2.4,2.22,2.46,trim,10)
    g.stone(s*6.13,20.81,0,2.44,1.93,2.31,dye,10)
    if(knight||shape==='guard'){
      for(let j=0;j<3;j++){
        g.skin([[s*(6.2+j*.21),18.97+j*.8,0,2.59,2.75],[s*(6.24+j*.21),20.04+j*.8,0,2.38,2.44]],j===1?trim:dye,12)
      }
      g.stone(s*6.67,20.38,2.33,1.4,1.24,.47,trim)
      g.finishAs('crystal')
      g.gem(s*6.67,20.38,2.84,.69,.82,.46,glow)
      g.finishAs('steel')
    }
    if(boss)for(let j=0;j<3;j++)g.tip([x,21,j-1],[s*(10-j*.7),24+2*j,j-2],1.07,cream)
    g.attach(arm+1)
    g.finishAs(machine?'steel':'leather')
    g.shaft([x,16,.4],[x,13,2],1.13,1.47,machine?silver:leather,10)
    g.finishAs('steel')
    for(let j=0;j<3;j++)g.ring(x,15.54-j*.82,.78+j*.44,1.4+j*.09,.54,j===0?trim:dye,10)
    g.attach(arm+2)
    g.finishAs('leather')
    g.stone(x,12.71,2,1.49,1.63,1.56,ink)
    for(let j=0;j<3;j++)g.stone(x+(j-1)*.78,12.6,3.14,.52,.86,.46,machine?silver:leather)
    g.attach(arm+3,[0,0,0],arm+4,y=>(8-y)/3)
    g.finishAs(machine?'steel':'mail')
    g.shaft([k,12.4,0],[k,5.58,.57],1.97,1.39,steel,10)
    g.attach(arm+4)
    g.finishAs('leather')
    g.shaft([k,6.77,.65],[k,1.53,0],1.34,1.71,machine?ink:leather,10)
    g.finishAs('steel')
    g.stone(k,6.27,1.53,1.63,1.68,1.45,dye)
    g.ring(k,3.06,.16,1.85,.71,trim,10)
    g.attach(arm+5)
    g.finishAs(machine?'steel':'leather')
    g.skin([[k,.11,.78,1.84,2.63],[k,.78,.89,1.98,2.94],[k,1.86,1.05,1.88,2.8],[k,2.4,.44,1.59,1.98]],ink,10)
    g.stone(k,1.4,2.24,1.83,.83,1.77,machine?silver:leather)
  }
  return g.finish()
}

export function heldItem(boomerang:boolean){
  const g=new Sculpture(false,true)
  g.finishAs('steel')
  if(boomerang){
    for(const s of sides){
      g.shaft([0,0,0],[0,s*4,-4],1.26,.6,gold)
      g.tip([0,s*4,-4],[0,s*5,-7],.68,ice)
    }
  }else{
    g.rod([0,-1,0],[0,2,0],.79,ink)
    g.shaft([0,1,-1],[0,1,6],1.31,.79,steel,10)
    g.rod([0,1,1],[0,1,4],1.46,gold,10)
    g.finishAs('crystal')
    g.rod([0,1,5.9],[0,1,6.6],.84,ice,10)
  }
  return g.finish()
}
