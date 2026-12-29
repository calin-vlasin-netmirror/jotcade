import {dark,gold,ink,shine,sides,silver,steel,tint,white,type Ink,type Sculpture,type V} from './modelGeometry'
import type {ArenaSpec} from '../types'

export function bastion(g:Sculpture,team:Ink,core:boolean,side=0,spec?:ArenaSpec){
  const radius=core?26:18
  const beam=shine(team,1.84)
  const trim=core?gold:silver
  const arcane=spec?.art?.style==='scifi'||spec?.art?.style==='cyberpunk'||spec?.theme==='neon'
  const stone=tint(side?0x753941:steel,team,.16)
  const crown=side?0x962d22:0x214378
  const crystal=tint(team,spec?.art?.palette??team,.16)
  g.ring(0,1,0,radius,4,ink,10,radius*.94)
  g.ring(0,4.3,0,radius*.95,3,steel,10,radius*.86)
  g.ring(0,6.25,0,radius*.86,1,beam,10)
  g.ring(0,8.65,0,radius*.87,4,ink,10,radius*.77)
  if(!arcane)g.finishAs('masonry')
  g.skin([[0,10,0,radius*.76,radius*.76],[0,14,0,10,10],[0,25,0,8,8],[0,30,0,12,12]],stone,8)
  g.finishAs()
  g.ring(0,14,0,11.4,2,trim)
  g.ring(0,24,0,9.34,2,ink,8,10)
  g.ring(0,26,0,10.1,1.59,beam)
  g.ring(0,29,0,11.36,4.71,ink,8,13.1)
  g.ring(0,31.3,0,13.1,1.39,trim)
  g.ring(0,32.3,0,10,.84,dark(team,.58))
  // Crenellated drum on a stepped plinth. Luminous lancet windows, keystones
  // and tower caps share the fort's vertex buffer and its single draw call.
  const n=core?10:6
  for(let i=0;i<n;i++){
    const a=(i+.5)*Math.PI*2/n
    const p=(r:number,y:number):V=>[r*Math.sin(a),y,r*Math.cos(a)]
    const c=spec?.art?.settlement==='ruins'&&i%3===0
    const spire=core?i%2===0:i%3===0
    const h=spire?core?25:18:13
    const w=core?4.5:3.35
    const r=radius*.77
    const base=p(r,0)
    const tip=(side?-2:1)*w*.6
    const wall=i%2?stone:tint(stone,silver,.22)
    if(!arcane)g.finishAs('masonry')
    g.ring(base[0],5,base[2],w+.87,6,wall,6,w)
    g.finishAs()
    g.ring(base[0],7,base[2],w+.5,1.3,trim,6)
    if(c)continue
    if(!arcane)g.finishAs('masonry')
    g.shaft(p(r,7.5),p(r,h),w,w*.88,wall,side?4:6)
    g.finishAs()
    g.shaft(p(r,h-.5),p(r,h+.5),w,w+1.1,trim,6)
    g.gem(...p(r+w*.84,(7+h)*.5),1.05,spire?3.9:2.2,1.05,shine(crystal,2.1))
    if(arcane){
      g.shaft(p(r,h+.5),p(r,h+4),w*1.21,w*.82,ink,4)
      g.shaft(p(r,h+4),p(r,h+5),w*.82,w,beam,4)
    }else{
      g.tip(p(r,h+.5),p(r+tip,h+w*1.95),w+1,crown,6)
      if(spec?.theme==='ice')g.tip(p(r+tip*.27,h+w*.67),p(r+tip,h+w*2.04),w*.82,white,6)
      g.gem(...p(r+tip,h+w*2.07),.73,1.6,.73,trim)
    }
  }
  // Flying buttresses climb up around the suspended sentry stone.
  for(let i=0;i<(core?6:4);i++){
    const a=(i+.5)*Math.PI/(core?3:2)
    const p=(r:number,y:number):V=>[Math.sin(a)*r,y,Math.cos(a)*r]
    const h=core?54:44
    g.shaft(p(radius*.75,5),p(radius*.46,22),5.2,3.44,ink,6)
    g.shaft(p(radius*.73,10),p(radius*.55,27),4.2,2.54,stone,5)
    g.shaft(p(radius*.72+3,12),p(radius*.55+2.3,26),1.05,.5,beam,4)
    g.shaft(p(radius*.48,25),p(radius*.7,35),3.92,3.1,trim,5)
    const fin=radius*(side?.53:.8)
    g.tip(p(radius*.7,33),p(fin,h),3.54,ink)
    g.tip(p(radius*.7,37),p(fin,h+2),2.51,beam)
    g.gem(...p(radius*.7+2.38,33),1.59,3,1.59,beam)
    if(core){
      g.shaft(p(22,5),p(20,16),3.48,2.84,steel)
      g.tip(p(20,16),p(19,24),2.85,silver)
    }
  }

  // Append ornament after the original vertex stream. Older map edits keep
  // their vertex addresses, and both shader tiers use the same topology.
  // Crown ribs, mullions and traceries run in each turret's radial frame.
  const roofMetal=tint(trim,crown,.42)
  const enamel=side?0xb92c42:0x135699
  for(let i=0;i<n;i++){
    const a=(i+.5)*Math.PI*2/n
    const sin=Math.sin(a),cos=Math.cos(a)
    const r=radius*.77
    const p=(out:number,y:number,across=0):V=>[(r+out)*sin+across*cos,y,(r+out)*cos-across*sin]
    const spire=core?i%2===0:i%3===0
    const h=spire?core?25:18:13
    const w=core?4.5:3.35
    const y=(7+h)*.5
    if(spec?.art?.settlement==='ruins'&&i%3===0)continue
    if(arcane){
      // Glowing emitter rails and rectangular armour, with no medieval roof.
      for(const s of sides){
        g.rod(p(w*.7,7,s*w*.6),p(w*.7,h,s*w*.6),.54,steel,4)
        g.rod(p(w*.81,8,s*w*.6),p(w*.81,h,s*w*.6),.25,beam,4)
      }
      g.ring(...p(0,h+5.5),w*.77,1.12,steel,4)
      g.ring(...p(0,h+6.5),w*.55,.96,beam,4)
    }else{
      const hip=(side?-2:1)*w*.6
      // Folded gable over the lancet, two metal seams up to the finial.
      g.ring(...p(0,h-.8),w*1.08,.72,ink,6)
      for(const s of sides){
        const eave=p(w*.78,h-1,s*w*.63)
        g.rod(eave,p(w+.61,h+.92),.39,trim,4)
        g.rod(p(w*.59,h+.67,s*w*.75),p(hip,h+w*1.96),.25,roofMetal,4)
        if(spire){
          const column=p(w*.86,8.1,s*w*.43)
          g.rod(column,p(w*.82,h-.8,s*w*.43),.47,ink,4)
          g.rod(p(w*.89,8.2,s*w*.43),p(w*.88,h-.8,s*w*.43),.28,trim,4)
        }
      }
      if(spire){
        g.rod(p(w*.77,y-3.8),p(w*.77,y+3.8),1.32,ink,4)
        g.ring(...p(0,y-4.4),w*1.04,.73,trim,6)
      }
    }
  }
  // Faction pennants with a luminous brooch under the buttress capitals.
  const count=core?6:4
  for(let i=0;i<count;i++){
    const a=(i+.5)*2*Math.PI/count
    const p=(r:number,y:number):V=>[Math.sin(a)*r,y,Math.cos(a)*r]
    const r=radius*.7+2.7
    if(!arcane){
      g.finishAs('cloth')
      g.skin([[...p(r+.32,23),.21,.21],[...p(r,27),2,2],[...p(r,32),2.5,2.5]],enamel,4,0)
      g.finishAs()
      g.gem(...p(r+1.84,28),.73,1.87,.73,trim,4)
    }else{
      g.shaft(p(r,23),p(r,32),1.3,2.5,steel,4)
      g.shaft(p(r+1,24),p(r+2,32),.41,.88,beam,4)
    }
    g.ring(...p(radius*.7,34.4),3.6,.87,trim,5)
  }
  // Steps in the stone and a belt of faction seals sit on the exposed
  // drum between turrets. A broken perimeter remains open in ruined cities.
  if(spec?.art?.settlement!=='ruins'){
    g.ring(0,2.86,0,radius*.98,.9,trim,10,radius*.95)
    for(let i=0;i<n;i++){
      const a=i*Math.PI*2/n
      const p=(r:number,y:number):V=>[Math.sin(a)*r,y,Math.cos(a)*r]
      g.gem(...p(radius*.88,6.3),1.36,2.31,1.36,trim,4)
      g.gem(...p(radius*.917,6.3),.77,1.31,.77,beam,3)
    }
  }
}

export function keystone(g:Sculpture,team:Ink,core:boolean,side=0,spec?:ArenaSpec){
  const w=core?10:7.3,h=core?17:12
  g.skin([[0,-h,0,.1,.1],[0,-2,0,w,w],[0,h*.48,0,w*.74,w*.74],[0,h,0,.05,.05]],shine(team,1.44),side?4:6,0)
  g.ring(0,-2,0,w*1.05,1.45,core?gold:ink,6)
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3
    const p=(r:number,y:number):V=>[Math.sin(a)*r,y,Math.cos(a)*r]
    g.tip(p(w,-2),p(w*.69,h*.55),1.23,shine(white))
    if(core){
      g.gem(...p(14,2),1.52,4.5,1.52,shine(team,1.9),5)
      g.gem(...p(13,-6),.69,1.58,.69,gold,4)
    }
  }
  g.gem(0,h+3.6,0,1.7,2.72,1.7,shine(white))
  if(core){
    // Two distinct faction crests, the solar disk and the twin horns.
    const alloy=spec?.theme==='ice'?silver:gold
    if(!side)g.arc(0,0,0,18,.68,alloy,0,Math.PI*2,18)
    for(const s of sides){
      if(side){
        g.shaft([s*12,-6,0],[s*17,3,0],1.5,2.5,alloy)
        g.tip([s*17,3,0],[s*9,17,0],2.51,alloy)
      }else g.gem(s*18,0,0,1.8,3.4,1.5,shine(team))
    }
  }
  // An articulated setting follows the spinning gem, rather than the
  // static tower. Prongs converge on a small star at the upper pole.
  const metal=side?gold:silver
  for(let i=0;i<(side?4:6);i++){
    const a=i*Math.PI/(side?2:3)
    const p=(r:number,y:number):V=>[Math.sin(a)*r,y,Math.cos(a)*r]
    g.shaft(p(w*.77,h*.46),p(.3,h),.59,.21,metal,4)
    g.shaft(p(w*1.04,-2),p(w*.5,-h*.63),.94,.19,metal,4)
    g.gem(...p(w*1.07,-2),1,1.41,1,shine(white,1.69),4)
  }
  g.ring(0,h+.27,0,1.85,1.24,metal,6,.61)
}

// Each miniature wave soldier is rendered in one call.
export function footman(g:Sculpture,team:Ink,ranged:boolean,siege:boolean){
  const trim=siege?gold:silver
  const rune=shine(team,1.75)
  for(const s of sides){
    g.shaft([s*1.77,0,s],[s*1.72,5,0],1.68,1.45,ink)
    g.stone(s*3.93,9,.36,2.12,1.72,2.58,trim,5)
  }
  g.ring(0,6,0,4.97,6,dark(team,.26),6,3.36)
  g.stone(0,12,0,4.73,4.26,4.61,ink)
  g.rod([-2.56,12.14,3.38],[2.56,12.14,3.38],.61,rune)
  g.ring(0,14,0,5.15,2.44,team,7,3.33)
  if(ranged&&!siege){
    g.tip([0,15,0],[0,18.1,-5],3.4,team)
    g.rod([5,2,3],[5,13,3],.62,trim)
    g.gem(5,14,3,1.98,3.17,1.98,rune)
  }else{
    g.tip([0,15,0],[0,19,-2.6],2.47,trim)
    g.shaft([-3.72,7.45,2],[-3.72,7.45,4.5],3.66,3.82,trim,6)
    g.gem(-3.72,7.45,4.62,2.65,3.4,.91,rune,5)
    if(siege){
      g.shaft([4.6,8.2,2],[4.6,9.74,10],2.75,3.22,steel,6)
      g.rod([4.6,9.5,9],[4.6,9.91,10.6],3.51,gold,6)
      g.rod([4.6,9.87,10.4],[4.6,9.96,10.78],2.23,rune,6)
    }else{
      g.rod([5,2,3],[5,15,3],.54,steel)
      g.gem(5,16,3,1.36,3.46,1.36,white,4)
    }
  }
}

/** The wave soldier of the detailed tiers. Crest, shoulders and back cloth carry
 * the team colour, because the battle is seen from high above. */
export function soldier(g:Sculpture,team:Ink,ranged:boolean,siege:boolean){
  const trim=siege?gold:silver,rune=shine(team,1.6)
  const field=dark(team,.3),cloth=dark(team,.5),deep=dark(team,.68),hide=0x5c3b2c,skin=0xd99b74
  const mage=ranged&&!siege
  // Boots, greaves and quilted trousers under a split tunic.
  for(const s of sides){
    g.finishAs('leather')
    g.stone(s*1.9,1,.75,1.62,1.05,2.4,0x3a2721,8)
    g.shaft([s*1.86,1.1,0],[s*1.7,6.2,0],1.24,1.5,0x4a3329,8)
    g.finishAs()
    if(!mage)g.skin([[s*1.88,1.9,.42,1.3,1.22],[s*1.84,3.4,.5,1.52,1.42],[s*1.78,5.1,.55,1.18,1.2]],trim,8)
  }
  g.finishAs('cloth')
  if(mage)g.skin([[0,.9,-.2,4.75,4.3],[0,3.2,-.1,4.2,3.8],[0,6.4,0,3.35,3],[0,9.4,0,2.85,2.5]],cloth,14)
  else g.skin([[0,3.7,-.1,4.35,3.75],[0,5.4,0,3.85,3.35],[0,8.1,0,3.05,2.65]],cloth,14)
  g.ring(0,mage?1.2:3.95,-.15,mage?4.86:4.48,.72,trim,14,mage?4.78:4.36)
  // Belt, buckle, pouch and a heraldic front panel.
  g.finishAs('leather')
  g.ring(0,8.35,0,3.28,1.25,hide,12,3.22)
  g.stone(3.15,7.2,.6,.95,1.1,.85,hide,7)
  g.finishAs('cloth')
  g.skin([[0,mage?1.7:3.1,mage?4.2:3.7,1.25,.34],[0,6,3.32,1.42,.36],[0,8.2,2.95,1.36,.34]],rune,7)
  g.finishAs()
  g.gem(0,8.35,3.32,.86,.86,.4,gold,6)
  // Breastplate for the front line, a layered mantle for casters.
  if(mage){
    g.finishAs('cloth')
    g.skin([[0,8.6,0,3,2.6],[0,11.4,0,3.55,2.9],[0,13.6,0,2.5,2.2]],deep,12)
    g.skin([[0,10.6,-.1,4.95,3.9],[0,12.5,-.1,4.1,3.3],[0,14.2,0,2.2,2]],field,14)
    g.finishAs()
    g.ring(0,10.75,-.1,5.05,.55,gold,14,4.95)
    g.gem(0,12.3,3.4,.95,1.15,.6,rune,6)
  }else{
    g.skin([[0,8.7,0,3.05,2.65],[0,10.9,.18,3.75,3.15],[0,12.7,.1,3.45,2.8],[0,13.9,0,2.1,1.9]],siege?steel:trim,12)
    g.gem(0,11.4,3.34,1,1.3,.42,rune,4)
    g.finishAs('leather')
    g.shaft([-2.7,13.3,1.8],[2.6,9,2.7],.42,.42,hide,5)
    g.finishAs()
  }
  // Short back cloth in the team colour, blown slightly away from the legs.
  g.finishAs('cloth')
  g.skin([[0,3,-5.3,2.9,.36],[0,6.5,-4.35,3.05,.4],[0,10.5,-3.3,2.8,.42],[0,13.4,-2.1,2.3,.5]],field,8)
  for(const s of sides){
    const hand:[number,number,number]=s<0?[-4.55,8.7,3.1]:[4.85,8.9,2.9]
    g.finishAs('cloth')
    g.shaft([s*3.35,12.7,0],[s*4.75,10.3,.7],1.22,1.02,deep,8)
    g.finishAs(mage?'cloth':'leather')
    g.shaft([s*4.75,10.3,.7],hand,1.02,.86,mage?cloth:hide,8)
    g.finishAs('skin')
    g.stone(hand[0],hand[1],hand[2],.92,.9,.95,mage?skin:hide,7)
    g.finishAs()
    if(mage)continue
    g.skin([[s*4.2,11.5,.05,1.75,1.95],[s*4.1,12.5,0,2.22,2.4],[s*3.85,13.7,0,1.75,1.95],[s*3.5,14.35,0,.5,.6]],field,10)
    g.ring(s*4.22,11.42,.05,2,.44,trim,12,2.08)
  }
  // A face with brow and beard shadow, framed by helmet or hood.
  g.finishAs('skin')
  g.skin([[0,13.6,.3,1.35,1.4],[0,14.5,.55,2.1,2.15],[0,16.1,.5,2.45,2.4],[0,17.6,.3,2.2,2.15]],skin,12)
  g.gem(0,15.55,3,.36,.62,.36,skin,5)
  g.finishAs()
  for(const s of sides)g.gem(s*.92,16.05,2.72,.4,.27,.24,mage?rune:ink,5)
  if(mage){
    g.finishAs('cloth')
    g.skin([[0,14.2,-.7,2.95,2.6],[0,16.3,-.75,3.35,3],[0,18.1,-.7,3.05,2.8],[0,19.7,-1.3,1.75,1.7],[0,21,-2.6,.35,.35]],field,14)
    g.finishAs()
    g.arc(0,16.3,2.15,2.6,.34,gold,0,Math.PI,12)
    // Staff with a clawed head and a suspended charge.
    g.finishAs('wood')
    g.shaft([4.85,.7,3.2],[4.85,14.6,2.9],.42,.5,0x6b4326,7)
    g.finishAs()
    g.ring(4.85,14.6,2.9,.92,.8,gold,8,1.15)
    for(let i=0;i<3;i++){
      const a=i*Math.PI*2/3
      g.tip([4.85+Math.cos(a)*.9,14.8,2.9+Math.sin(a)*.9],[4.85+Math.cos(a)*1.35,18,2.9+Math.sin(a)*1.35],.42,gold,5)
    }
    g.gem(4.85,17.1,2.9,1.15,2,1.15,rune,6)
    return
  }
  // Open-faced helmet: dome, brow band, nasal, cheek plates and a team crest.
  g.skin([[0,16.7,-.2,2.72,2.82],[0,17.7,-.2,2.86,2.94],[0,19,-.2,2.35,2.45],[0,19.95,-.2,1.15,1.25],[0,20.25,-.2,.2,.2]],siege?steel:trim,14)
  g.ring(0,16.95,-.18,3.02,.78,siege?gold:steel,14,3.04)
  g.shaft([0,17.2,2.75],[0,15.2,3.02],.36,.24,siege?gold:steel,5)
  for(const s of sides)g.skin([[s*2.08,14.5,.9,.32,.8],[s*2.42,16,.5,.42,1.35],[s*2.4,17,.2,.4,1.5]],siege?steel:trim,7)
  g.finishAs('cloth')
  for(let i=0;i<5;i++){
    const a=-.75+i*.5,y=17.9+Math.cos(a)*2.35,z=-.2-Math.sin(a)*2.6
    g.stone(0,y+1,z-.35,.62,1.35,1.02,i%2?team:rune,6)
  }
  g.finishAs()
  if(siege){
    // Shouldered hand cannon with banded barrel and glowing charge.
    g.rod([4.8,9.6,-3.2],[4.8,10.4,8.6],1.75,steel,12)
    for(const z of [-2,2.2,6.6])g.rod([4.8,9.7+z*.07,z],[4.8,9.78+z*.07,z+1],2.12,gold,12)
    g.rod([4.8,10.35,8.4],[4.8,10.45,9.7],2.35,gold,12)
    g.rod([4.8,10.45,9.4],[4.8,10.5,9.95],1.5,rune,10)
    g.finishAs('leather')
    g.stone(-3.6,8.4,-1.6,1.7,2,1.5,hide,8)
    g.finishAs()
    return
  }
  // Round shield: rim, painted field, rivets and a domed boss.
  g.rod([-4.7,8.7,3.6],[-4.95,8.7,4.35],3.75,trim,16)
  g.finishAs('wood')
  g.rod([-4.9,8.7,4.2],[-4.98,8.7,4.5],3.28,field,16)
  g.finishAs()
  g.shaft([-4.98,8.7,4.4],[-5.1,8.7,5.15],1.42,.7,gold,10)
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2+Math.PI/4
    g.gem(-4.98+Math.cos(a)*2.4,8.7+Math.sin(a)*2.4,4.5,.36,.36,.26,gold,5)
  }
  // Ash spear with a leaf blade and a small pennant.
  g.finishAs('wood')
  g.shaft([4.85,.4,2.9],[4.85,17.6,2.9],.36,.32,0x74492b,7)
  g.finishAs()
  g.ring(4.85,17.3,2.9,.62,.8,gold,8,.5)
  g.skin([[4.85,17.6,2.9,.3,.22],[4.85,18.9,2.9,1,.3],[4.85,21.9,2.9,.04,.04]],white,6,0)
  g.finishAs('cloth')
  g.tip([4.85,16.2,2.5],[4.85,14.9,-1.6],1.05,rune,4)
  g.finishAs()
}

export function stonehorn(g:Sculpture){
  const amber=shine(0xff9d42,1.91)
  g.stone(0,11,-1,10.92,9.32,13.17,0x604457)
  g.stone(0,11,8,8.1,7.82,8.72,ink)
  g.stone(0,9,14,5.23,4.16,4.19,steel)
  for(const s of sides){
    for(const z of sides)g.shaft([s*6.3,0,z*6],[s*6,10,z*5],3.14,4.35,ink,6)
    g.shaft([s*4,8,13],[s*7,10,16],2.31,1.73,gold)
    g.tip([s*7,10,16],[s*9.14,16,17],1.83,white)
    g.gem(s*3.67,13.36,14.1,1.4,.89,1.26,amber)
    g.tip([s*4,14,7],[s*13,22,3],3.7,silver)
    g.tip([s*6,13,-3],[s*9,22,-9],3.8,amber)
  }
  for(let i=0;i<4;i++)g.tip([0,16,7-i*5],[0,21+Math.sin(i)*6,3-i*5],3.67,i%2?amber:gold)
}
