import {alloy,dark,gold,ink,shine,sides,silver,steel,tint,white,type Ink,type Sculpture,type Layer,type V} from './modelGeometry'
import {appearanceOf,heroPattern,isFrostHero,silhouetteOf,type Appearance} from './appearance'
import {mechanicalHead,drakeHead,claws,cannon} from './specialists'
import type {ArtDirection,Hero,HeroDesign} from '../types'
import {engrave,armour,crest,outfitWeapon} from './regalia'
import {hairLocks,shieldOrnament} from './heroDetails'
import type {Rig} from './characterRig'

export type Wardrobe={
  hero:Hero;form:Appearance;build:Hero['role'];pattern:number
  team:Ink;ice:Ink;accent:Ink;mail:Ink;trim:Ink;heavy:boolean;caster:boolean
  lowDetail:boolean;highMaterials:boolean;armor:HeroDesign['armor'];style?:ArtDirection['style']
}
export function wardrobe(hero:Hero,team:Ink,lowDetail=false,art?:ArtDirection,highMaterials=true):Wardrobe{
  const form=appearanceOf(hero),build=silhouetteOf(form)
  const pattern=isFrostHero(hero)?0:heroPattern(hero.id)||1
  const warm=['berserker','hunter','oracle','priest','dragon'].includes(form)
  const metallic=art?.style==='cyberpunk'||art?.style==='scifi'
  const trim=metallic?alloy(tint(silver,art.palette,.31)):pattern?alloy(tint(pattern&8?gold:silver,hero.color,.13)):warm?gold:silver
  // Relay game team through the gems even on black or white custom skins.
  const accent=hero.design?.accent??(pattern?tint(hero.color,white,.035):hero.color)
  const armor=hero.design?.armor??(form==='dragon'?'scales':build==='warden'?'plate':
    form==='sorcerer'||form==='witch'?'crystal':build==='support'||build==='mage'?'robes':'leather')
  const base=armor==='leather'?0x381e29:armor==='plate'?0x1b253c:ink
  const mail=tint(base,hero.color,art?.style==='dark'?.07:armor==='crystal'?.36:.17)
  return {hero,form,build,pattern,team,ice:shine(team,1.5),accent,mail,trim,lowDetail,highMaterials,armor,style:art?.style,
    heavy:build==='warden',caster:build==='support'||build==='mage'}
}
export function leg(g:Sculpture,c:Wardrobe){
  const w=c.heavy?2.7:2.15
  g.finishAs('leather')
  g.shaft([0,-.4,0],[0,-6,1],w,w*.77,ink)
  g.finishAs('mail')
  g.skin([[0,-11.5,0,w*.78,w],[0,-6,1,w,w*1.1]],c.mail,6)
  g.finishAs()
  g.rod([0,-6.3,.9],[0,-5.3,1],w*1.08,c.trim,6)
  g.gem(0,-6.1,2.5,w*.84,1.78,.79,c.trim,5)
  g.ring(0,-9.35,.24,w*.92,.7,c.trim)
}
export function boot(g:Sculpture,c:Wardrobe){
  const w=c.heavy?2.7:2.15
  g.finishAs('leather')
  g.stone(0,-11,1,w,1.5,3.25,ink)
  g.finishAs('steel')
  g.stone(0,-11.37,3,w*.8,.91,1.71,c.mail)
  if(c.highMaterials){
    g.skin([[0,-12.51,1.47,w*.92,3.37],[0,-12.06,1.47,w*.99,3.52],[0,-11.81,1.32,w,3.42]],c.trim,9)
    for(const z of [2.2,3.3])g.rod([-w*.72,-10.68,z],[w*.72,-10.68,z],.18,c.trim,6)
  }
}
export function cape(g:Sculpture,c:Wardrobe){
  const short=c.build==='assassin',silk=dark(c.accent,.42)
  const id=c.form
  if(c.highMaterials){
    // One tailored cloak with deep folds. Its hem widens and lags on the
    // existing joints; the lining, edge piping and clasp share the mesh.
    const long=short?9.4:c.caster?17.6:15.2,wide=short?5.4:c.heavy?8.6:7.2,folds=c.heavy?4:3
    const at=(u:number,v:number):V=>{
      const k=2*u-1,open=3.9+(wide-3.9)*v**.75
      const fold=Math.cos(k*Math.PI*folds)*(.16+.72*v)
      return [k*open,.7-long*v+.7*v*Math.cos(k*Math.PI*folds),-.9-3.9*v**.8-(1-k*k)*1.5+fold]
    }
    g.finishAs('cloth')
    g.drape(at,dark(c.accent,.3),24,9)
    g.drape((u,v)=>{const [x,y,z]=at(u,.93+.075*v);return [x*1.01,y,z-.09]},c.team,24,1)
    g.finishAs()
    for(const u of [0,1])for(let j=0;j<6;j++)g.rod(at(u,j/6),at(u,(j+1)/6),.24,c.trim,5)
    g.rod(at(.04,0),at(.5,0),.52,c.trim,7);g.rod(at(.5,0),at(.96,0),.52,c.trim,7)
    for(const s of sides)g.gem(s*3.7,.5,-1,1.02,1.3,1.02,c.trim,6)
    g.gem(0,-4.6,-5.1,1.9,2.9,.5,c.trim,6)
    g.gem(0,-4.6,-5.4,1.25,2.1,.55,c.ice,6)
    if(id==='druid'||id==='witch'||id==='priest')for(const s of sides)for(let i=0;i<4;i++){
      g.tip([s*(1.4+i*.9),-.2-i*.25,-2.3],[s*(2.4+i*1.5),-4.9-i*.3,-4.2],1.15,tint(c.accent,silk,i*.2),6)
    }
    return
  }
  for(const side of sides){
    const x=side*(short?5:c.heavy?5.2:4.1)
    const y=short?-9:id==='hunter'?-13+3*side:c.caster?-17.8:-15
    g.finishAs('cloth')
    g.skin([[x,y,-5,3.8,1.05],[x*.6,-5,-2.5,3.45,1.46],[x*.5,.4,0,3.4,1.4]],silk,5)
    g.skin([[x,y-.84,-5.26,3.9,1.1],[x,y+.34,-4.85,3.9,1.13]],c.team,5)
    g.finishAs()
    g.tip([x*1.08,y+.24,-6.04],[x*.58,-2,-2.28],.6,c.trim,4)
    const mark:V=[x*.79,y*.63,-4.99]
    g.gem(...mark,1,2.26,.6,c.trim,4)
    g.gem(mark[0],mark[1],-5.53,.55,1.2,.32,c.ice,4)
    if(c.heavy||id==='hunter'){
      g.rod([0,-1.8,-2.41],[x*1.33,-3.64,-4.1],.82,c.trim)
      g.tip([x*1.33,-3.64,-4.1],[x*1.61,y-1.1,-6.79],1.64,silk)
    }
    if(id==='oracle'||id==='rogue'){
      for(let n=0;n<3;n++)g.tip([x+.92*n*side,y,-6.1],[x*.5,y*.31+n,-3.81],.68,shine(c.accent,1+n*.32))
    }
    if(id==='druid'||id==='witch'||id==='priest'){
      for(let i=0;i<4;i++)g.tip([x*.5,-1.55-i*1.74,-2.72],[x*(2-.15*i),-4.6-i*2.04,-5.44],1.62,tint(c.accent,silk,i*.18))
    }
    if(!c.lowDetail){
      for(const i of [-1,0,1]){
        const fold=x+i*1.55
        g.shaft([fold*.54,-2,-2.3],[fold,y,-6.07],.36,.81,tint(silk,ink,i===0?.37:.14))
      }
      g.shaft([x*.69,-2,-2.1],[x+3*side,y,-5.46],.18,.43,c.trim,4)
    }
  }
  g.gem(0,-4,-3.5,1.55,3,.88,c.ice)
}
export function body(g:Sculpture,c:Wardrobe){
  const {accent,trim,mail,ice,heavy,caster}=c
  const w=heavy?7.6:5.65
  const id=c.form
  // Front and split side plates over the cloth tunic.
  g.finishAs('cloth')
  if(c.armor==='robes')g.skin([[0,2,-1.7,6.9,5.5],[0,4,-.9,6.25,5.1],[0,15,0,4.3,3.5]],dark(accent,.67),9)
  g.finishAs(c.armor==='leather'?'leather':c.armor==='robes'?'cloth':c.armor==='crystal'?'crystal':'mail')
  g.skin([[0,10,0,w*.82,4],[0,15,0,w*.66,3.2],[0,20.5,0,w,4.65],[0,22,0,w*.7,3.55]],mail)
  g.finishAs('leather')
  g.ring(0,14.2,0,w*.75,1.55,ink)
  g.finishAs()
  g.gem(0,14.1,3.8,1.45,1.55,.94,gold)
  g.skin([[0,8,3.87,2,1],[0,14.1,3.14,3.3,1.2]],dark(accent,.3),5)
  for(const s of sides){
    g.shaft([0,17.1,4.01],[s*(w-.49),21,1.45],.7,1.85,trim)
    for(let i=0;i<(caster?1:heavy?3:2);i++){
      g.rod([0,15.1+i*1.15,3.91],[s*(w-1),16.2+i*1.14,2.16],.27,trim,4)
    }
    g.gem(s*2.42,13.98,3.66,.4,.57,.5,gold,4)
    g.tip([s*3.2,13.7,1],[s*w,7.25,1.4],2.15,mail)
    g.tip([s*w*.8,19.8,-1],[s*w*.94,22.8,-3],1.45,accent)
  }
  g.gem(0,18.7,4.3,2.28,2.6,1.36,ink)
  g.gem(0,18.7,5.1,1.34,1.77,1,ice)
  g.ring(0,22,0,4.7,1.66,accent)
  armour(g,c,w)
  if(id==='automaton'){
    for(const side of sides){
      g.rod([side*5,16,-2],[side*5,22,-3],1.44,trim,7)
      g.rod([side*5,22,-3],[side*5,24,-3],1.67,ice,7)
    }
    for(const y of [15.4,16.3,17.2])g.rod([-2.9,y,4.6],[2.9,y,4.6],.31,trim)
  }
  if(id==='druid'||id==='berserker'||id==='archer'){
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5
      if(c.highMaterials&&Math.cos(a)>.65)continue
      g.stone(Math.sin(a)*5.4,22.28,Math.cos(a)*3.2,1.94,1.66,1.6,id==='berserker'?0xaf6545:white,5)
    }
  }
  if(id==='rogue'){
    g.ring(0,22.75,0,4.93,2.45,0xc42b50)
    g.tip([1,22.55,-3],[8,21,-11],2.1,0xef2947)
  }
  if(id==='sorcerer'||id==='priest'){
    for(const s of sides){
      g.tip([s*4.6,21,-2],[s*10.7,31,-5],1.82,trim)
      g.tip([s*5.2,21,-2],[s*11.9,27,-5],1.5,accent)
    }
  }
  if(id==='hunter'){
    g.shaft([-5.1,21.9,2.21],[4.71,14,3.11],1.86,.86,0x815937)
    g.ring(0,22.8,0,5.36,2.9,0xa57e31)
    g.tip([1,22.11,-2],[-9.7,21,-11.42],1.87,gold)
  }
  if(id==='archer'){
    g.rod([-2,16,-3],[7,26,-5],2.2,0x54364a)
    g.rod([5,23.6,-4.7],[6.04,24.8,-4.9],2.34,trim)
    for(const j of [-1,0,1]){
      g.rod([6+j,24,-5],[10+j,30-j,-6],.29,white)
      g.tip([8+j,27-j,-5.5],[10+j,30-j,-6],.89,ice)
    }
  }
}
export function head(g:Sculpture,c:Wardrobe,motion?:Rig['ids']){
  function strand(start:number,length:number){
    if(motion&&!c.caster)g.attach(motion.head,[0,0,0],motion.orbit,y=>(start-y)/length)
  }
  function rigid(){if(motion)g.attach(motion.head)}
  const {accent,trim,mail,heavy}=c
  const id=c.form
  const face=c.highMaterials?motion:undefined
  if(id==='dragon')return drakeHead(g,c,face)
  if(id==='automaton')return mechanicalHead(g,c,face)
  // A sculpted mask or a framed face. The wide eye slits remain legible
  // when seen from a high overhead camera.
  const veil=id==='rogue'||id==='priest'
  const hood=id==='rogue'||id==='hunter'
  const hair=c.pattern?[ink,tint(ink,accent,.5),white,0x923928,0xc29460,tint(accent,white,.45)][(c.pattern>>>4)%6]:id==='knight'?0xb74229:id==='druid'?0x277763:id==='archer'||id==='oracle'?white:id==='sorcerer'?0x4a286f:ink
  const skin=c.pattern?[0x8a4837,0xf1bb9a,0x9e654b,0xb77c4e,0xdf9872,0x704035][(c.pattern>>>8)%6]:veil?0xffe5c1:id==='hunter'||id==='oracle'?0xae6446:0xe6a176
  g.finishAs('skin')
  if(c.highMaterials){
    if(face)g.attach(face.jaw,[0,0,0],face.head,y=>(y-24.3)/1.81)
    g.finishAs('skin')
    g.skin([[0,22.77,2.18,1.06,1.32],[0,23.35,1.41,2.17,2.59],[0,24.07,.86,3.11,3.32],
      [0,25.21,.64,3.91,3.51],[0,26.32,.58,4.29,3.87],[0,27.01,.44,4.37,3.87],
      [0,27.63,.41,4.52,3.96],[0,28.89,.33,4.43,4.17],[0,30.25,.31,3.91,3.81],
      [0,31.55,.16,2.16,2.19]],skin,20,0)
    if(!veil)g.skin([[0,24.39,4.13,.42,.12],[0,24.62,4.18,.81,.27],[0,24.78,4.14,.93,.21]],0xb66661,10)
    rigid()
    g.finishAs('skin')
    for(const s of sides){
      if(!hood&&!heavy)g.tip([s*2.76,26.31,3.53],[s*2.31,25.44,3.85],.16,c.accent,4)
    }
  }else g.skin([[0,22.69,1.69,1.8,2.03],[0,24.51,.95,3.51,3.12],[0,26.6,.39,4.57,4.1],
    [0,29,.29,4.52,4.02],[0,31.31,.32,2.12,2.19]],skin,c.lowDetail?6:14)
  if(c.highMaterials&&!veil){
    g.skin([[0,25.62,4.34,.19,.12],[0,25.78,4.4,.52,.41],[0,25.98,4.49,.49,.54],
      [0,26.2,4.42,.38,.46],[0,27.27,4.19,.28,.26],[0,27.67,4.11,.44,.16]],skin,12)
    for(const s of sides){
      g.stone(s*.42,25.81,4.47,.26,.15,.3,tint(skin,0x974334,.13),7)
      g.gem(s*.37,25.72,4.63,.13,.048,.077,0x6e3b39,6)
      g.shaft([0,24.88,4.29],[s*.28,24.93,4.26],.092,.132,0x99464b,6)
      g.shaft([s*.26,24.93,4.26],[s*.96,24.83,4.01],.134,.045,0x99464b,6)
      g.shaft([0,24.82,4.39],[s*.96,24.8,4.01],.053,.029,0x512337,5)
    }
  }else if(!veil){
    g.skin([[0,25.56,4.32,.71,.36],[0,25.93,4.71,.56,.54],[0,27.46,4.23,.32,.42]],skin,7)
    g.gem(0,24.76,4.13,.95,.26,.22,0x96484f)
    g.rod([-.85,24.87,4.27],[.85,24.87,4.27],.085,0x56323f,4)
  }
  g.finishAs('cloth')
  g.skin([[0,24.2,-1,4.34,3.29],[0,28.5,-.97,5.34,5.04],[0,31.29,-1.3,4.76,4.34],[0,32.51,-1.49,2.2,2.15],...(c.highMaterials?[[0,32.86,-1.5,.9,.9],[0,32.94,-1.5,.1,.1]] as Layer[]:[])],hood?mail:hair,9)
  if(hood)g.tip([0,30,-1.9],[0,28,-8.7],3.44,mail)
  g.finishAs()
  if(!c.lowDetail)crest(g,c)
  if(c.highMaterials){
    strand(26,8)
    hairLocks(g,c,hair)
    rigid()
  }
  if(id==='archer'){
    g.rod([0,31.6,-2],[0,33.6,-4],1.7,trim)
    g.shaft([0,33.2,-4],[.45,34.3,-6.4],1.61,2.12,hair)
    strand(34,9)
    g.tip([.45,34.3,-6.4],[1.94,25,-11],2.16,hair)
    rigid()
  }
  if(id==='hunter'){
    g.rod([3.89,28.22,-1],[5.64,33.1,-2.3],.58,gold)
    g.tip([5.35,31.73,-2.1],[6.64,35.62,-4.55],1.36,accent)
  }
  if(id==='rogue'){
    g.tip([0,30.4,0],[0,35,-3.6],3.51,mail)
    g.tip([0,30.4,2.9],[0,34.18,-2.74],1.31,accent)
  }
  if(id==='priest')g.gem(0,27.66,3.92,3.65,4.1,1.67,white)
  if(id==='rogue'){
    g.skin([[0,22.73,1.22,3.2,3.52],[0,25.83,1.4,4.42,4.63]],0x86243d)
    g.tip([0,26.13,5.12],[0,22.1,4.65],1.25,accent)
  }
  if(id==='hunter')g.rod([-4.25,27.8,3],[4.25,27.8,3],1.49,ink)
  for(const s of sides){
    if(id==='priest'){
      g.shaft([s*.7,28.15,4.85],[s*4.48,29.55,2.99],.85,1.17,white)
      g.tip([s*3.51,28.57,3.37],[s*4.47,25,3.32],1.16,white)
    }
    if(id==='druid'){
      for(const j of [0,1,2]){
        const x=s*(3.2+j*.89),y=31-j*.62,z=2.22-j
        g.stone(x,y,z,1.03,.97,1,white,5)
        g.gem(x,y+.36,z+.7,.51,.58,.46,gold,5)
      }
    }
    if(!hood&&!heavy){
      for(let i=0;i<3;i++){
        const x=s*(.65+i*1.28)
        g.tip([x,31.2,1.7],[x+.7*s,28.3+i*.28,3.9-i*.21],1.45,tint(hair,accent,.06*i))
      }
    }
    if(id==='priest'){
      g.shaft([s*3,29,-1],[s*6.5,33,-2],1.36,.76,gold)
      g.tip([s*6.5,33,-2],[s*7.7,37,-2.6],.81,white)
      g.tip([s*5.9,32,-2],[s*9.5,34,-2.8],.94,gold)
      g.gem(s*3.2,25,3.73,.75,2,.72,white)
    }
    if(c.highMaterials){
      const brow=tint(ink,hair,.045)
      const peak:V=[s*2.51,28.29,3.93]
      // Fighters frown, healers look kind.
      const frown=heavy||c.build==='assassin'?-.27:c.build==='support'?.12:-.06
      g.shaft([s*.72,27.89+frown,4.32],[s*1.33,28.04+frown*.45,4.33],.092,.18,brow,7)
      g.shaft([s*1.33,28.04+frown*.45,4.33],peak,.18,.124,brow,7)
      g.tip(peak,[s*3.51,28.1,3.54],.114,brow,7)
    }else{
      g.shaft([s*.69,27.71,4.41],[s*2.16,28.03,4.14],.15,.23,ink)
      if(!c.lowDetail)g.tip([s*2.14,28.03,4.14],[s*3.57,28.2,3.24],.23,ink)
    }
    if(face&&id!=='hunter')g.attach(s<0?face.eyeL:face.eyeR)
    if(id==='hunter'){
      g.rod([s*2,27.7,3.6],[s*2,27.7,5.3],1.74,gold,10)
      g.rod([s*2,27.7,5.24],[s*2,27.7,5.63],1.34,shine(0xef9b3b),10)
      if(face){
        g.attach(s<0?face.eyeL:face.eyeR)
        g.gem(s*2,27.63,5.72,.51,.71,.23,ink,6)
        g.gem(s*2.12,27.82,5.91,.17,.24,.17,white,5)
      }
    }else if(veil||c.lowDetail)g.gem(s*1.85,27.18,id==='priest'?5.1:4.4,1.12,.53,.46,shine(accent,1.9),5)
    else if(c.highMaterials){
      // Sculpted upper lid, iris rim and offset catchlight share a blink.
      g.skin([[s*1.88,26.59,4.25,.32,.08],[s*1.98,26.72,4.24,.81,.23],
        [s*1.93,27.09,4.23,1.27,.34],[s*2.11,27.41,4.17,1.09,.34],
        [s*2.24,27.55,4.13,.71,.29]],ink,8)
      g.skin([[s*1.83,26.68,4.41,.35,.14],[s*1.81,26.85,4.45,.84,.23],
        [s*1.9,27.12,4.43,1.08,.28],[s*2.04,27.35,4.36,.63,.22]],0xf3f2ef,10)
      const x=s*1.82
      g.rod([x,27.09,4.57],[x,27.09,4.72],.45,dark(accent,.79),12)
      g.rod([x,27.07,4.71],[x,27.07,4.8],.389,tint(accent,ink,.47),12)
      g.rod([x,27.12,4.79],[x,27.12,4.85],.26,ink,10)
      g.gem(x-.13,27.21,4.91,.094,.113,.074,shine(white),5)
      g.tip([s*2.47,27.33,4.21],[s*3.39,27.59,3.47],.188,ink,5)
    }else{
      // Slightly tilted almond lids with separate irises and a catchlight.
      g.skin([[s*1.86,26.53,4.17,.48,.17],[s*1.92,27.05,4.19,1.4,.34],
        [s*2.12,27.5,4.13,1.22,.34],[s*2.3,27.65,4,.48,.27]],ink,6)
      g.skin([[s*1.76,26.65,4.44,.42,.18],[s*1.84,27.1,4.46,1.1,.28],
        [s*2.04,27.45,4.38,.55,.18]],white,6)
      g.rod([s*1.79,27.05,4.62],[s*1.79,27.05,4.81],c.highMaterials?.51:.417,accent,8)
      g.rod([s*1.77,27.08,4.8],[s*1.77,27.08,4.89],.225,ink,7)
      g.gem(s*1.77-.12,27.21,4.93,.114,.11,.074,shine(white))
      g.tip([s*2.64,27.29,4.08],[s*3.42,27.62,3.52],.242,ink,4)
    }
    if(face)rigid()
    g.tip([s*3.1,30,2.18],[s*4.5,25.25,3.1],1.66,hood?mail:hair)
    if(c.highMaterials&&!hood&&!heavy){
      g.finishAs('cloth')
      for(let i=0;i<3;i++){
        const x=s*(2.48+i*.46)
        g.skin([[x+s*(.73+i*.27),26.71-i*1.61,3.79-i*.45,.04,.11],
          [x+s*.61,28.84-i*.47,3.61-i*.46,.64,.48],
          [x,30.34,2.85-i*.46,.77,.61]],tint(hair,accent,i*.036),5)
      }
      g.finishAs()
    }
    if(id==='druid'||id==='knight'){
      const count=id==='druid'?6:4
      strand(26,8)
      for(let k=0;k<count;k++)g.stone(s*(4.25+.43*Math.sin(k*1.65)),26-k*1.55,2.1+.47*k,1.35,1.34,1.33,hair,6)
      g.gem(s*4.61,26-count*1.55,2.22+.47*count,.99,1.57,.91,gold)
      rigid()
    }
    if(id==='archer'||id==='sorcerer'){
      g.tip([s*3.8,27.4,0],[s*7.67,30.4,-.43],1.67,skin)
      strand(29,14)
      g.tip([s*3.2,29,-2.65],[s*5.83,14,-7.3],2.75,hair)
      rigid()
    }
    if(id==='witch'||id==='oracle'||id==='sorcerer'){
      strand(29.8,10)
      for(let i=0;i<4;i++){
        const tipY=id==='witch'?22:id==='oracle'?16:13
        g.tip([s*(4.18-i*.7),29.8,-1-i],[s*(6.2-i*.78),tipY+.8*i,-3.5-1.52*i],2.32,tint(hair,accent,.03*i))
      }
      rigid()
    }
  }
  if(!c.highMaterials&&(id==='berserker'||id==='oracle')){
    strand(26,8)
    for(const j of [-1,0,1])g.tip([j*2.01,25.55,3.24],[j*1.84,18.37+Math.abs(j)*2.12,5.5],2.05,hair)
    rigid()
  }
  if(heavy){
    g.skin([[0,28.74,0,5.38,5.22],[0,31.1,-.1,4.74,4.78],[0,33.1,-.27,2.72,2.56]],id==='knight'?steel:0xa9602e,8)
    g.ring(0,29.14,0,5.53,1.01,trim)
    for(const s of sides){
      if(id==='knight'){
        g.tip([s*4.2,29,-.2],[s*8.7,36,-1.98],1.79,white)
        g.tip([s*4.9,28,-.3],[s*8.84,31.66,-1.55],1.34,accent)
      }else{
        g.shaft([s*3.4,30,0],[s*8.5,33,0],1.7,1.04,gold)
        g.tip([s*8.46,32.48,0],[s*10.44,38.51,-.66],1.1,white)
        g.tip([s*6.43,31.5,0],[s*5.85,36.81,0],.91,white)
      }
    }
  }else{
    g.shaft([-3.82,29.52,2.6],[3.82,29.52,2.6],.33,.33,trim)
    if(id==='sorcerer')g.arc(0,34,2.67,2.97,.72,shine(0xedd4ff),3.16,6.24,9)
  }
  if(c.pattern&&!heavy){
    const style=(c.pattern>>>11)%3
    if(style===0){
      for(const s of sides)g.tip([s*3.6,29,-2.1],[s*7.4,34.9,-4.4],1.66,trim)
    }else if(style===1){
      for(let i=0;i<4;i++)g.tip([0,30,-i*1.65],[0,36-i*.9,-3.1-i*1.94],1.81,accent)
    }else{
      g.tip([0,30,-3],[0,34,-12],3.07,trim)
      g.gem(0,33,-9,1.81,2.25,2.61,accent)
    }
  }
  if(!hood&&id!=='witch'&&id!=='oracle'&&id!=='druid')g.gem(0,29.96,4.03,1.03,2.1,.91,shine(accent))
}
export function arm(g:Sculpture,c:Wardrobe,s:number){
  const {trim,mail,accent,heavy}=c
  // An archer keeps the arm with the bow free and guards the other one.
  const w=heavy?4.5:c.build==='assassin'?2.62:c.build==='ranger'?s>0?2.55:3.4:c.build==='mage'?2.8:3.03
  g.finishAs('leather')
  g.shaft([0,.41,0],[s*.71,-4.65,.66],w*.72,1.78,ink)
  g.finishAs('steel')
  g.stone(0,0,0,w,2.88,w*1.12,trim,7)
  g.stone(0,.76,0,w*.99,2.81,w*1.08,mail)
  g.finishAs()
  g.gem(s*.83,2.51,.47,1.38,1.53,1.89,accent)
  engrave(g,c,s,w)
  if(c.form==='knight'||c.form==='witch'||c.form==='oracle'){
    g.tip([s*w*.57,2,-.75],[s*(w+2.36),6.45,-1.93],2.26,silver)
    g.tip([s*w*.57,2,.02],[s*(w+2),5,-.16],1.76,shine(accent,1.61))
  }
  for(const side of sides)g.gem(s*w*.87,.66,side*w*.34,.45,.62,.45,trim,4)
}
export function forearm(g:Sculpture,c:Wardrobe,s:number){
  g.finishAs('mail')
  g.shaft([s*.71,-4.65,.66],[s,-5.57,4.27],2.17,1.8,c.mail)
  g.finishAs()
  for(const z of [1.5,3.32])g.rod([s,-5,z],[s,-5,z+.51],2.06,c.trim,6)
}
export function hand(g:Sculpture,c:Wardrobe,s:number){
  const {trim,mail,accent,heavy,ice}=c
  const id=c.form
  g.finishAs('leather')
  g.stone(s,-5.58,4.9,1.96,1.78,1.79,ink)
  if(c.highMaterials){
    g.shaft([s*.07,-5.54,4.65],[-s*.37,-4.81,5.93],.71,.57,mail,7)
    g.rod([-s*.37,-4.81,5.93],[s*.09,-5.17,6.62],.52,trim,7)
  }else for(const i of [0,1,2])g.rod([s*1.32,-6.5+i*.86,6],[s*.26,-6.5+i*.86,6],.54,mail)
  g.finishAs()
  const weapon=c.hero.design?.weapon
  if(c.highMaterials&&heavy&&s<0&&(!weapon||weapon==='sword'||weapon==='hammer'))shieldOrnament(g,c,weapon?-1:0)
  if(c.hero.design)return outfitWeapon(g,c,s,c.hero.design.weapon)
  if(id==='dragon')return claws(g,c,s)
  if(id==='automaton')return cannon(g,c,s)
  if(heavy&&s<0){
    const col=c.pattern?accent:id==='knight'?0x596ee0:0xbd6031
    g.shaft([0,-4.5,5.33],[0,-4.5,7.3],6.24,6.72,trim,8)
    g.finishAs('mail')
    g.shaft([0,-4.5,7.3],[0,-4.5,8.54],5.71,4.97,col,8)
    g.finishAs()
    g.gem(0,-4.5,8.6,2.5,4.55,1.68,ice)
    for(let i=0;i<8;i++){
      const a=Math.PI*(i+.5)/4
      g.gem(5.29*Math.cos(a),-4.5+5.29*Math.sin(a),7.97,.63,.67,.62,gold)
    }
    if(id==='knight')g.tip([0,-9,7.2],[0,-15,7.2],3.88,silver)
  }else if(heavy){
    g.rod([1,-12,5],[1,6,5],.83,gold)
    if(id==='knight'){
      g.gem(1,10,5,2.1,7.45,1.67,shine(accent))
      g.rod([-2,5,5],[4,5,5],.69,white)
    }else{
      g.rod([-4,4,5],[6,4,5],3.45,steel,8)
      for(const j of [-4,6])g.rod([j-.63,4,5],[j+.63,4,5],3.91,gold,8)
      g.gem(1,4,8.43,1.72,2.48,.67,shine(accent))
      g.gem(1,7.49,5,1.62,1.01,2.19,shine(accent))
    }
  }else if(c.build==='ranger'&&s>0){
    if(id==='hunter'){
      g.rod([.81,-5,3],[.81,-4.01,14],1.13,0x835134)
      for(const j of sides){
        g.shaft([.81,-4.14,11],[.81+6*j,-4+j*3,8],1.44,.41,gold)
        g.rod([.81,-4.8,5],[.81+6*j,-4+j*3,8],.16,white)
      }
      g.tip([.81,-4,13],[.81,-3.6,18],1.32,ice)
    }else{
      for(const j of sides){
        const ear:V=[1+j*4,-5+j*9,2.9]
        g.shaft([1,-5,6],[1+j*2.8,-5+j*5.7,5.2],1.04,.85,accent)
        g.shaft([1+j*2.8,-5+j*5.7,5.2],ear,1.15,.24,ice)
        g.rod(ear,[1,-5,.6],.17,white)
      }
      g.rod([1,-5,2],[1,-5,13],.28,trim)
      g.tip([1,-5,11],[1,-5,15],1.25,ice)
    }
  }else if(c.build==='assassin'){
    g.rod([s,-7.2,2.3],[s*1.26,-4.9,6.1],.66,trim)
    g.rod([-2,-5,6],[3,-5,6],.47,gold)
    if(id==='witch'){
      g.arc(s,-2.14,6.3,3.43,.89,shine(accent),-Math.PI*.48,Math.PI*.88,8)
      g.tip([s,-5,6],[s*4,-1.4,12],1.07,white)
    }else{
      g.tip([s,-4.88,6],[s*4.51,-.4,14],1.59,white)
      g.tip([s,-4.94,5.88],[s*6.02,-.44,13.23],1.15,shine(accent))
    }
  }else if(c.caster&&s>0){
    g.rod([1,-16,5],[1,6,5],.65,trim)
    g.ring(1,4.5,5,1.76,1.4,mail)
    if(id==='druid'){
      g.gem(1,8.15,5,2.52,3.9,2.52,shine(0xffd76a,1.88))
      for(const j of sides)g.rod([1+j*2.57,5.4,5],[1+j*2.57,10.5,5],.41,gold)
      g.ring(1,11.5,5,3.46,2.43,mail,5,.47)
    }else if(id==='oracle'){
      g.stone(1,8.5,5,3.61,3.61,3.61,shine(accent,1.71))
      g.arc(1,8.5,5,4,.49,ink)
    }else{
      g.arc(1,8.25,5,3.79,.81,trim,1.2,5.12,10)
      if(id==='priest')g.ring(1,8.24,5,2.46,3.5,gold,7,1.13)
      g.gem(1,8,5,1.38,2.49,1.31,shine(accent,1.71))
    }
  }else if(c.caster)g.gem(-1,-3,5.7,1.48,2,1.42,ice)
}
