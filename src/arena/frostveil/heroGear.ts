import type {Item} from '../types'
import type {Rig} from './characterRig'
import type {Wardrobe} from './modelHeroes'
import {gold,ink,shine,sides,Sculpture,silver,steel,tint,white} from './modelGeometry'

// Gear uses the same skeleton as the wearer. A forge upgrade replaces
// one component on that socket, and every owned item keeps a belt stone.
export function forgeGear(c:Wardrobe,{ids,rest}:Rig,items:Item[]){
  const g=new Sculpture(c.lowDetail,c.highMaterials,c.highMaterials)
  const sockets=new Map<Item['stat'],Item>()
  g.attach(ids.hips)
  for(const [index,item] of items.entries()){
    const a=(index-2.5)*.32
    g.gem(Math.sin(a)*(c.heavy?6.7:5.35),14.2,Math.cos(a)*4.88,.72,1.02,.78,shine(item.color,1.7),4)
    const old=sockets.get(item.stat)
    if(!old||old.cost<item.cost)sockets.set(item.stat,item)
  }
  for(const {stat,color,cost,active} of sockets.values()){
    const power=Math.min(1,cost/1480)
    const scale=.8+power*.65
    const edge=active?gold:silver
    const gem=shine(color,1.55+power)
    const steelwork=tint(steel,color,.55)
    switch(stat){
      case 'armor':
      case 'hp':{
        const hard=stat==='armor'
        for(const s of sides){
          const side=s<0?'shoulderL':'shoulderR'
          const x=s*(c.heavy?4:2.7)
          g.attach(ids[side],rest[side])
          if(hard){
            g.finishAs('steel')
            g.skin([[x,-2,0,2.1,4.5],[x,.8,0,3.2,4.85],[x*.6,3.25,0,3.35,3.85]],steelwork,7)
            g.finishAs()
            g.tip([x,.91,0],[x+s*3,3+scale*3.1,-2.45],2.63,edge)
            g.gem(x+s*1.3,1,3.89,1.27,1.81,1.29,gem)
          }else{
            g.finishAs('cloth')
            for(const z of [-2,0,2])g.stone(x*.65,2.75,z-1.5,2*scale,2,2,0xd69772)
            g.finishAs()
            g.tip([x,2,-4],[x+s*2,2+4*scale,-7.1],1.78,white)
            g.gem(x,3.75,-3,1.25,1.64,1.42,gem)
          }
        }
        break
      }
      case 'damage':{
        // Extend the hero's actual weapon: hammer head, lance, bow, dual
        // blades or staff. Bind to the grip so the edge follows the swing.
        for(const s of sides){
          if(s<0&&c.build!=='assassin')continue
          const side=s<0?'L':'R'
          g.attach(ids[`grip${side}`],rest[`shoulder${side}`])
          if(c.form==='automaton'){
            g.rod([1,-5,12],[1,-5,13+3*scale],2.23,gem,8)
            g.rod([1,-5,13+3*scale],[1,-5,14+3*scale],2.66,edge,8)
            g.gem(1,-5,14+3*scale,1.86,1.86,.71,gem)
          }else if(c.heavy){
            if(c.form==='berserker'){
              for(const j of sides)g.tip([1+5*j,4,5],[1+(6+4.26*scale)*j,5,5],3.21,gem)
            }else g.gem(1,13,5,3.3,5+3.4*scale,2.41,gem)
          }else if(c.build==='assassin'){
            g.tip([s*2,-4,8],[s*6,-1.6,14+5*scale],2.24,gem)
            g.rod([s,-5,6],[s*4,-3,8],.89,edge)
          }else if(c.build==='ranger'){
            const crossbow=c.form==='hunter'
            for(const j of sides){
              const x=1+(crossbow?6:4)*j,y=-5+(crossbow?3:9)*j,z=crossbow?8:3
              g.tip([x,y,z],[x+2*scale*j,y+2.6*scale*j,z+6],1.65,gem)
              g.gem(x,y,z,1.32,1.46,1.19,edge)
            }
          }else{
            for(const j of sides)g.tip([1,4,5],[1+7*j,11+scale,5],1.5,gem)
            g.gem(1,13,5,1.9,3.1*scale,2,gem)
          }
        }
        break
      }
      case 'crit':
        g.attach(ids.head)
        g.rod([-5.2,28,3.57],[5.2,28,3.57],.47,edge)
        g.arc(2.18,27.73,5.37,2,.43,edge,0,Math.PI*2,10)
        g.gem(2.18,27.73,5.54,1.48,1.33,.36,gem)
        g.tip([4.27,28,2],[8.55,29+2.8*scale,1.54],1.37,gem)
        break
      case 'mana':
      case 'spell':{
        const magic=stat==='spell'
        g.attach(ids.head)
        if(magic){
          g.band(0,31.4,-1,5.61,1.44,edge,10,5.79)
          for(let i=-2;i<=2;i++){
            const x=Math.sin(i*.57)*5.32,z=Math.cos(i*.57)*5.32-1
            g.tip([x,31,z],[x*1.14,32+(i%2===0?5:3)*scale,z],1.28,gem)
          }
        }else{
          for(const s of sides){
            g.rod([s*4.3,27,-2.14],[s*6.55,28.4,-2.14],1.12,edge)
            g.gem(s*6.25,29.56,-2.14,1.6,3.1*scale,1.55,gem)
          }
        }
        break
      }
      case 'speed':
        for(const s of sides){
          const side=s<0?'L':'R'
          g.attach(ids[`foot${side}`],rest[`foot${side}`])
          g.ring(0,.63,0,2.62,1.4,steelwork)
          g.tip([s*2,.7,0],[s*4,4*scale,-4.36],1.4,gem)
          g.tip([s*2,.5,0],[s*4,2.1*scale,-4.96],.99,edge)
        }
        break
      case 'attackSpeed':
      case 'lifesteal':{
        const s=stat==='lifesteal'?-1:1,side=s<0?'L':'R'
        g.attach(ids[`elbow${side}`],rest[`elbow${side}`])
        g.rod([0,0,.5],[0,-.62,3.11],2.69,steelwork,7)
        for(const z of [.8,2.4]){
          g.rod([0,0,z],[0,0,z+.57],2.81,edge)
          g.tip([s*1.77,.2,z],[s*4.61,1.65,z-3.39*scale],1.42,gem)
        }
        break
      }
      case 'regen':
        g.attach(ids.mantle,rest.mantle)
        g.ring(0,-2.26,-1.55,4.2,1.58,ink)
        for(const s of sides){
          g.rod([0,-3.2,-3],[5.61*s,1,-3],.76,edge)
          g.tip([4.31*s,0,-3],[s*7,5.14*scale,-5.85],2.25,gem)
        }
        break
    }
  }
  return g.finish()
}
