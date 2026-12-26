import type {Wardrobe} from './modelHeroes'
import type {Rig} from './characterRig'
import {dark,gold,ink,shine,sides,silver,tint,white,type Sculpture,type V} from './modelGeometry'

export function drakeHead(g:Sculpture,{accent,mail,trim,ice,pattern}:Wardrobe,face?:Rig['ids']){
  const scales=dark(accent,.24)
  const crown=(pattern>>>11)%3
  g.skin([[0,23,1,2.9,3.56],[0,27,1,5.61,5.48],[0,30,-.7,4.47,4.89],[0,32,-2,2.92,2.26]],scales,9)
  if(face)g.attach(face.jaw)
  g.stone(0,24.38,5.82,3.16,1.31,3.24,mail)
  if(face)g.attach(face.head)
  g.stone(0,26.33,5.99,3.75,1.56,3.6,accent)
  for(const s of sides){
    g.shaft([s*3.77,29,-1.2],[s*6.1,33.4,-4],1.87,1.21,trim)
    g.tip([s*6.1,33.4,-4],[s*(5.94+1.8*crown),37.68-crown,-7.35],1.32,white)
    if(crown===1)g.tip([s*4.2,29,-2],[s*10,32,-5.4],1.35,trim)
    if(crown===2)g.tip([s*3.8,29,-3],[s*5.1,36,-5],1.5,accent)
    g.tip([s*4.4,26.5,-.65],[s*9.9,29,-6.97],1.91,accent)
    g.tip([s*3.3,26,-1.6],[s*7.7,25,-6.9],1.61,trim)
    if(face)g.attach(s<0?face.eyeL:face.eyeR)
    g.gem(s*2.78,28.31,4.89,1.85,1.12,.88,ink)
    g.gem(s*2.78,28.31,5.16,1.52,.92,.89,ice)
    g.gem(s*2.61,28.31,5.96,.23,.71,.19,ink,4)
    if(face)g.attach(face.head)
    g.shaft([s*.66,28.87,5.17],[s*4.04,30.04,3.54],.48,1.04,scales)
    g.tip([s*4.04,30.04,3.54],[s*6.63,31.15,-.64],1.03,scales)
    g.tip([s*1.09,29.06,5.24],[s*5.12,30.76,2.43],.25,trim)
    g.tip([s*3.55,26.58,3.72],[s*7.11,27.63,1.21],1.28,scales)
    g.gem(s*1.19,26.95,8.88,.44,.42,.66,ink)
    g.tip([s*2.14,25.66,8.01],[s*1.9,23.31,8.4],.55,white)
  }
  for(let i=0;i<4;i++)g.tip([0,30,-1.76*i],[0,35-i*.81,-3.64-2*i],1.51,i%2?trim:accent)
  g.gem(0,30.16,3.83,1.38,2.52,.88,trim)
  g.gem(0,30.16,4.32,.91,1.79,.73,ice)
}
export function wing(g:Sculpture,{accent,mail,trim}:Wardrobe,s:number){
  // The two halves of the cloak rig drive the left and right wings here.
  // Each spar carries its own fan of membrane panels.
  const wrist:V=[s*12.5,8.8,-6.68]
  g.shaft([s*2,0,-1],wrist,1.91,1.3,mail)
  g.tip(wrist,[s*15,13.87,-8],1.29,trim)
  for(let i=0;i<4;i++){
    const x=5.8+i*5.29
    const bottom=-13+i*3.97
    const tip:V=[s*x,bottom,-11.21]
    g.finishAs('leather')
    g.skin([[s*x,bottom+.11,-11.01,.18,.22],[s*(x+.46),bottom+4,-9.83,3.27,.55],
      [s*(x*.75+3),bottom+8,-8.5,3.07,.54],[wrist[0],wrist[1],wrist[2],.94,.37]],dark(accent,.47-i*.12),5)
    g.finishAs()
    g.tip(wrist,tip,1.26,mail)
    g.gem(...tip,.49,1.26,.47,trim)
  }
  g.shaft(wrist,[s*18,8.55,-9.4],1.36,.74,accent)
  g.tip([s*18,8.55,-9.4],[s*23,5.2,-10.91],.91,trim)
}
export function claws(g:Sculpture,c:Wardrobe,s:number){
  for(let j=0;j<3;j++){
    const x=s*(.28+j*1.34)
    g.rod([s,-5.5,5],[x,-4.5,8],.96,c.mail)
    g.tip([x,-4.5,8],[x*1.44,-2.34+j*.53,13.5-j],.99,j===1?shine(c.accent):white)
  }
}

export function mechanicalHead(g:Sculpture,{accent,mail,trim,ice,pattern}:Wardrobe,face?:Rig['ids']){
  g.finishAs('steel')
  g.skin([[0,22,0,3.26,3.54],[0,25,0,5.66,4.84],[0,31,0,5.8,4.92],[0,33,-1,4.33,3.69]],mail,8)
  g.ring(0,30.15,0,5.57,1.54,trim,8)
  g.skin([[0,26.73,3.9,3.68,1.8],[0,29.12,4.42,4.88,1.79]],ink,6)
  g.finishAs()
  g.rod([-3.8,27.86,5.98],[3.8,27.86,5.98],.49,ice,6)
  const visor=(pattern>>>11)%3
  if(visor===0)g.gem(0,27.91,6.06,1.42,1.25,.82,shine(white))
  if(visor===1)g.rod([0,25.78,6.03],[0,30.16,6.03],.46,ice)
  if(face)g.attach(face.jaw)
  for(let i=-1;i<=1;i++)g.rod([i,23.88,4.01],[i,26.46,4.86],.35,silver)
  if(face)g.attach(face.head)
  for(const s of sides){
    g.rod([s*4.15,27,0],[s*6.34,27,0],2.43,trim,8)
    g.rod([s*6.36,27,0],[s*6.97,27,0],1.37,accent,8)
    if(face)g.attach(s<0?face.eyeL:face.eyeR)
    if(visor===2)g.gem(s*2.21,27.91,6.16,1.09,1.21,.82,shine(white))
    else if(face)g.gem(s*2.81,27.91,6.21,.67,.78,.54,shine(accent))
    if(face)g.attach(face.head)
    const ear:V=[s*(7.1+visor*1.4),33.12-1.5*visor,-2.85]
    g.rod([s*5.62,28,-1.3],ear,.71,gold)
    g.gem(...ear,1.06,1.49,1.04,ice)
    g.tip([s*4,30.17,2.2],[s*2.56,33.55,-.6],1.86,accent)
  }
}
export function cannon(g:Sculpture,c:Wardrobe,s:number){
  const z=s<0?6.25:10.82
  g.finishAs('steel')
  g.rod([s,-5,3],[s,-5,z],3.38,c.mail,8)
  g.rod([s,-5,z],[s,-5,z+1.57],3.72,c.trim,8)
  g.rod([s,-5,z+1.57],[s,-5,z+1.87],2.89,ink,8)
  g.finishAs()
  g.gem(s,-5,z+2,1.76,1.76,.75,c.ice)
  if(s<0){
    for(const j of [-1,0,1])g.shaft([s,-5+j*1.9,z],[s*3.83,-5+j*2.8,z+3],.95,.54,tint(c.trim,c.accent,.28))
  }else for(const i of [5,7,9])g.rod([s,-5,i],[s,-5,i+.87],3.59,c.accent,8)
}
