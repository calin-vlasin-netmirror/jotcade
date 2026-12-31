import type {HeroDesign} from '../types'
import {heroPattern} from './appearance'
import {dark,gold,ink,shine,sides,silver,steel,tint,white,type Sculpture,type V} from './modelGeometry'
import type {Wardrobe} from './modelHeroes'
import {claws} from './specialists'

// Each outfit is assembled from the same keyed visual recipe for the
// portrait, bind pose, shop gear and in-match silhouette.
export function crest(g:Sculpture,c:Wardrobe){
  const {form,accent,trim}=c
  const id=c.pattern||heroPattern(c.hero.id)
  const tall=form==='sorcerer'||form==='oracle'||form==='priest'
  if(form==='rogue'||form==='hunter'){
    for(const s of sides){
      g.shaft([0,30.4,4.3],[s*4.2,28.8,2.32],.37,.29,trim,5)
      g.shaft([s*4.2,28.8,2.32],[s*5.1,25.5,.47],.28,.17,trim,5)
    }
    return
  }
  for(const s of sides){
    g.shaft([s*.22,29.86,3.98],[s*4.26,30.22,2.77],.31,.52,trim)
    g.tip([s*4.21,30.22,2.74],[s*5.16,31.67,-.3],.62,trim)
    g.tip([s*1.84,29.95,3.8],[s*(tall?3.72:2.27),tall?34.27:31.7,.51],.9,trim)
    g.gem(s*2.7,30.14,3.65,.58,.81,.45,shine(accent))
    if(c.heavy){
      g.shaft([s*4.62,29.22,2.1],[s*4.69,26.1,2.44],1.11,.84,steel)
      g.tip([s*4.69,26.1,2.44],[s*3.61,23.08,3.24],.92,trim)
    }
  }
  const height=(id>>>13)%4
  g.gem(0,30.82,3.42,1.65,2.79,.9,trim)
  g.gem(0,30.82,3.94,.92,1.82,.83,shine(accent))
  if(c.heavy||form==='archer'||form==='witch'){
    const y=c.heavy?32.6:31.3
    g.shaft([0,y-1,-.15],[0,y+1,-1.12],1.25,.81,trim)
    for(let i=0;i<4;i++){
      const x=(i-1.5)*.62
      g.tip([x,y,-.6-i*.28],[x*1.82,y+4+height-i*1.3,-4.2-i*1.96],1.05,tint(accent,ink,i*.15))
    }
  }
}

export function armour(g:Sculpture,c:Wardrobe,w:number){
  const {armor,mail,trim,accent,ice,lowDetail}=c
  for(const s of sides){
    switch(armor){
      case 'plate':
        g.finishAs('steel')
        g.skin([[s*w*.31,15.52,2.74,1.15,.77],[s*w*.44,18.4,3.25,w*.43,1.35],[s*w*.54,20.7,2.66,2.24,.84]],mail,6)
        if(!lowDetail)g.rod([s*w*.24,16.28,3.84],[s*w*.71,19.45,3.96],.31,trim)
        break
      case 'leather':
        g.finishAs('leather')
        g.shaft([s*w*.79,21.4,2.8],[-s*2.91,14.82,3.36],.85,.57,tint(mail,0x75341f,.37))
        if(!lowDetail)g.stone(s*w*.68,14.07,1.64,1.38,1.84,1.22,mail,5)
        break
      case 'scales':
        g.finishAs('mail')
        for(let i=0;i<(lowDetail?1:3);i++){
          const x=s*(w*.34+i*.49)
          g.gem(x,15.65+i*1.79,3.91,1.96,1.85,.81,tint(accent,mail,.79-i*.21),5)
          g.tip([x,16.91+i*1.79,4.57],[x+s*1.53,15.14+i*1.79,4.16],.32,trim,4)
        }
        break
      case 'crystal':
        g.finishAs('crystal')
        g.gem(s*w*.54,18.94,3.24,1.89,3.5,1.49,tint(accent,white,.18),5)
        g.gem(s*w*.69,19.52,4.41,.61,2.11,.46,ice,4)
        break
      case 'robes':
        g.finishAs('cloth')
        g.skin([[s*3.83,2.52,2.35,2.56,1.52],[s*2.81,9.38,2.66,1.74,1.62],[s*1.33,13.4,2.61,1.36,1.33]],dark(accent,.44),5)
        g.rod([s*1.23,12.77,3.41],[s*4.52,2.51,3.51],.31,trim,4)
        break
    }
    g.finishAs()
  }
}
export function engrave(g:Sculpture,c:Wardrobe,s:number,w:number){
  const {armor,trim,mail,accent}=c
  if(armor==='crystal'||armor==='scales'){
    const r=armor==='scales'?1.16:1.49
    for(let i=0;i<(c.lowDetail?1:3);i++){
      g.tip([s*(w*.62-i*.42),1,-i],[s*(w+3.71-i*.74),5.09-i*.79,-i*1.93],r,tint(accent,mail,.16*i))
    }
  }
  if(c.lowDetail)return
  const enamel=armor==='plate'||armor==='scales'
  g.finishAs(enamel?'steel':'cloth')
  g.skin([[s*.71,-2.29,0,w*.92,w*.91],[s*.54,-1.64,0,w*1.07,w*1.04],[s*.44,-.45,0,w*1.02,w*.97]],mail,7)
  g.finishAs()
  g.shaft([s*w*.73,2.25,-1.46],[s*w*.86,1.62,2.18],.42,.28,trim,5)
  if(c.style==='cyberpunk'||c.style==='scifi')g.rod([-2,1.36,2.98],[2,1.36,2.98],.31,shine(accent,2))
}
export function outfitWeapon(g:Sculpture,c:Wardrobe,s:number,weapon:HeroDesign['weapon']){
  const {accent,mail,trim,ice}=c
  if(weapon==='claws')return claws(g,c,s)
  if(weapon==='daggers'){
    g.rod([s,-7.46,3.11],[s,-4.51,6.71],.67,mail)
    g.rod([s-2.16,-5,6],[s+2.16,-5,6],.56,trim)
    g.tip([s,-4.82,6],[s*5.79,.71,14.49],1.53,silver)
    g.tip([s,-4.54,7.16],[s*6.19,.74,14.7],.87,shine(accent))
    return
  }
  if(s<0){
    if(weapon==='staff')g.gem(-1,-3.8,6.13,1.55,1.57,1.75,ice)
    if((weapon==='sword'||weapon==='hammer')&&c.heavy){
      g.shaft([-1,-4.5,5.33],[-1,-4.5,7.3],6.24,6.72,trim,8)
      g.shaft([-1,-4.5,7.3],[-1,-4.5,8.54],5.71,4.97,mail,8)
      g.gem(-1,-4.5,8.6,2.5,4.55,1.68,ice)
      for(const i of sides)g.tip([-1,-1.6,9.2],[-1+4*i,-4.5,9],.62,accent)
    }
    return
  }
  if(weapon==='bow'){
    for(const j of sides){
      const ear:V=[1+j*3.2,-5+j*10.8,2.92]
      g.shaft([1,-5,6],[1+j*2.58,-5+j*5.8,5.9],.92,1.24,mail)
      g.shaft([1+j*2.58,-5+j*5.8,5.9],ear,1.27,.37,trim)
      g.tip([1+j*2.58,-5+j*5.8,5.9],[1+j*4,-5+j*10.49,8.1],.98,shine(accent))
      g.rod(ear,[1,-5,1.03],.141,white)
    }
    g.rod([1,-5,1.58],[1,-5,14],.31,trim)
    g.tip([1,-5,12],[1,-5,16],1.15,ice)
    return
  }
  const blade=weapon==='sword',start=blade?-10:weapon==='staff'?-21.3:-12
  g.rod([1,start,5],[1,blade?-1:5,5],.71,mail)
  g.gem(1,start,5,1.01,1.7,1.01,gold)
  if(blade){
    g.finishAs('steel')
    g.rod([-2.56,-1.47,5],[4.56,-1.47,5],.66,trim)
    g.skin([[1,-1.25,5,2.01,.74],[1,10.78,5,1.5,.61],[1,16.87,5,.04,.04]],silver,4,0)
    g.finishAs()
    g.tip([1,-1.12,5.86],[1,14.63,5.27],.38,shine(accent),4)
    g.gem(1,-1.49,5.7,1.18,1.79,.77,ice)
  }else if(weapon==='hammer'){
    g.rod([-4,4,5],[6,4,5],3.47,steel,8)
    for(const j of [-4,6])g.rod([j-.71,4,5],[j+.71,4,5],3.93,trim,8)
    g.gem(1,4,8.44,1.73,2.48,.67,shine(accent))
    g.gem(1,7.49,5,1.63,1.06,2.21,ice)
  }else{
    g.ring(1,4.5,5,1.76,1.4,trim)
    g.arc(1,8.25,5,3.93,.72,trim,1.23,5.08,10)
    g.gem(1,8.25,5,1.75,2.93,1.61,shine(accent,1.83))
    for(const j of sides)g.tip([1,4.47,5],[1+j*3.98,11.76,5],.85,ice)
  }
}
