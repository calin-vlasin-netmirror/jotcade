import type {Brush} from './expeditionSprites'

const ink='#15213a',ivory='#fff7dd',glint='#ffffff8c',shade='#151d4850'
const peach='#ff8d93',amber='#ffba32',coral='#ff533a',aqua='#05c9c1'

// Side profiles for runners. Keep the entire stride inside the same 100-unit
// decal as the other actors, including the dark outlines and trailing scarf.
export const faunaSprites:Record<'rabbit'|'wolf',(brush:Brush)=>void>={
  rabbit({ctx,tint,oval,path,tile,finish}){
    // The leading boot is planted. Lift the trailing skate off the road.
    const skate=(x:number,y:number)=>{
      tile(coral,x,y,26,12,5,true)
      tile(ink,x-1,y+8,28,5,2)
      tile(amber,x+3,y+1,10,4,2)
      for(const axle of [5,21]){
        oval(ink,x+axle,y+15,5)
        oval(amber,x+axle,y+15,2.6)
      }
    }
    path(tint,[-11,11,-26,19,-37,14,-40,21,-27,31,-6,25],true)
    skate(-44,19)
    oval(ivory,-30,8,9,9,true)
    oval(tint,-6,12,20,16,true)
    path(shade,[-24,10,-12,19,10,14,2,24,-13,26,-21,20])
    oval(ivory,3,14,11,10)
    path(tint,[-7,16,8,14,17,27,5,32,-10,24],true)
    skate(3,28)
    // Ribbon, knot and the paw held forward for balance.
    path(aqua,[8,2,-12,1,-31,-8,-47,-7,-39,-1,-47,4,-29,2,-8,10,9,8],true)
    path(glint,[-15,1,-31,-5,-39,-5,-30,-2])
    oval(tint,16,13,12,6,true)
    oval(ivory,23,13,5,4)
    oval(aqua,-5,4,6,6,true)
    // Wind-swept ears. Reuse the open bases to blend into the head.
    ctx.beginPath()
    ctx.moveTo(11,-16)
    ctx.bezierCurveTo(-9,-25,-16,-46,-7,-47)
    ctx.quadraticCurveTo(4,-48,23,-21)
    finish(tint,true)
    path(peach,[-5,-43,1,-40,15,-22,8,-23])
    ctx.beginPath()
    ctx.moveTo(9,-10)
    ctx.bezierCurveTo(-5,-8,-41,-31,-34,-38)
    ctx.quadraticCurveTo(-28,-45,15,-22)
    finish(tint,true)
    path(peach,[-29,-36,-20,-35,6,-22,2,-17,-18,-27])
    ctx.beginPath()
    ctx.moveTo(2,-19)
    ctx.bezierCurveTo(12,-32,35,-27,37,-12)
    ctx.bezierCurveTo(48,0,30,8,13,6)
    ctx.bezierCurveTo(-6,5,-6,-10,2,-19)
    finish(tint,true)
    path(glint,[5,-18,12,-23,24,-23,12,-20,4,-14])
    oval(ivory,27,-3,12,7)
    oval(ink,22,-12,5.6,7)
    oval('#ffffff',24,-15,2.3)
    oval(peach,10,-4,4.6,2.5)
    oval(ink,38,-7,4,3.2)
    oval(peach,39,-8,2,1)
    path(ink,[26,-3,31,-1,35,-4,32,1,28,1])
  },
  wolf({ctx,tint,path,oval,finish}){
    // Counterpose the legs against the arc of a white-tipped brush.
    path(tint,[-16,1,-38,-2,-47,-20,-36,-16,-40,-23,-25,-16,-13,-3],true)
    path(ivory,[-44,-17,-32,-13,-36,-19,-28,-15,-33,-13,-31,-8,-38,-7])
    path(tint,[-7,9,-15,25,-7,29,-6,34,-22,34,-24,28,-20,9],true)
    path(shade,[-7,9,-15,25,-7,29,-6,34,-22,34,-24,28,-20,9])
    path(tint,[9,5,16,18,8,24,11,30,1,32,-3,24,5,15,0,10],true)
    path(shade,[9,5,16,18,8,24,11,30,1,32,-3,24,5,15,0,10])
    ctx.beginPath()
    ctx.moveTo(-27,1)
    ctx.quadraticCurveTo(-22,-11,7,-11)
    ctx.lineTo(20,-13)
    ctx.lineTo(22,9)
    ctx.quadraticCurveTo(9,20,-11,13)
    ctx.lineTo(-33,26)
    ctx.lineTo(-43,24)
    ctx.lineTo(-42,17)
    ctx.lineTo(-34,16)
    ctx.closePath()
    finish(tint,true)
    path(glint,[-24,1,-18,-6,1,-9,-3,-5,-16,-3])
    path(ivory,[-41,18,-34,17,-35,23,-41,22])
    path(tint,[9,7,15,22,34,26,41,24,39,16,26,16,22,3],true)
    path(ivory,[32,18,38,18,39,23,33,24])
    // Raked ears, angular ruff and the pale throat break up a dark tint.
    path(tint,[17,-21,30,-35,31,-12],true)
    path(tint,[-7,-18,6,-20,1,-36,20,-25,31,-20,35,-11,47,-9,43,3,27,8,17,18,6,9,1,14,-3,0,-10,-1,-2,-11],true)
    path(shade,[0,-16,10,-21,1,-5,7,-6,6,4,-1,-3,-6,-3,1,-12])
    path(peach,[6,-30,17,-24,10,-21])
    path(ivory,[8,-5,18,-2,32,-8,43,-7,40,1,26,5,17,14,9,8,15,7])
    path(ink,[14,-19,30,-16,28,-8,20,-10])
    path(amber,[19,-16,28,-14,27,-11,23,-12])
    path(glint,[13,-22,23,-21,28,-18,16,-20])
    oval(ink,44,-8,4,3.5)
    path(ink,[26,-3,39,-1,43,-4,40,2,33,3])
    path('#ffffff',[31,-2,35,-1,34,2])
  },
}
