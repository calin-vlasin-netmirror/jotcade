import type {expeditionKinds} from './api'

export interface Brush{
  ctx:CanvasRenderingContext2D
  tint:string
  path:(color:string,points:number[],border?:boolean)=>void
  oval:(color:string,x:number,y:number,a:number,b?:number,border?:boolean)=>void
  tile:(color:string,x:number,y:number,w:number,h:number,r:number,border?:boolean)=>void
  finish:(color:string,border:boolean)=>void
}

const ink='#15213a',slate='#3b5171',gold='#ffba43',sun='#ffed81',ivory='#fff6d8'
const plank='#87403b',oak='#d17648',glint='#ffffff80',shade='#17174152',ice='#a6f6ff',aqua='#169fc1'
const sides=[-1,1]

// Local 100 × 100 viewbox, the same as the rest of the free sprite sheet.
// Layer highlights and shadows over the user's tint to keep the palette open.
export const expeditionSprites:Record<typeof expeditionKinds[number],(brush:Brush)=>void>={
  boat({ctx,tint,oval,path,tile,finish}){
    // Bow facing up. A curved mainsail, rigging, deck, cabin and trailing wake.
    ctx.beginPath()
    ctx.moveTo(0,-47)
    ctx.bezierCurveTo(24,-30,34,0,20,40)
    ctx.quadraticCurveTo(0,49,-20,40)
    ctx.bezierCurveTo(-34,0,-24,-30,0,-47)
    finish(tint,true)
    path(shade,[0,-45,19,-22,24,7,18,38,0,43])
    path(oak,[0,-39,12,-24,20,7,14,34,-14,34,-20,7,-12,-24],true)
    path(ivory,[0,-34,15,-6,-15,-6],true)
    path(shade,[0,-34,14,-7,8,-7])
    tile(plank,-10,15,20,16,3,true)
    tile(gold,-10,15,20,7,2)
    tile(plank,-37,5,74,5,2,true)
    ctx.beginPath()
    ctx.moveTo(-35,5)
    ctx.quadraticCurveTo(-5,-31,35,5)
    ctx.quadraticCurveTo(42,10,37,21)
    ctx.quadraticCurveTo(0,5,-37,21)
    ctx.quadraticCurveTo(-42,10,-35,5)
    finish(ivory,true)
    ctx.beginPath()
    ctx.moveTo(-37,7)
    ctx.quadraticCurveTo(-7,-25,37,8)
    ctx.lineTo(38,15)
    ctx.quadraticCurveTo(0,-8,-38,15)
    finish(tint,false)
    oval(ink,0,7,5)
    oval(sun,-1,6,3)
    for(const s of sides)path(ice,[s*25,16,s*37,41,s*29,33,s*24,38])
  },
  lighthouse({tint,path,tile,oval}){
    tile(slate,-33,36,66,12,4,true)
    path(ivory,[-23,36,-15,-19,15,-19,23,36],true)
    for(const y of [-10,14]){
      const width=17+.14*(y+10)
      path(tint,[-width,y,width,y,width+2,y+11,-width-2,y+11])
      tile(ink,-4,y-4,8,10,3)
      tile(sun,-2,y-2,4,5,1)
    }
    path(shade,[6,-19,14,-19,22,35,11,35])
    tile(ink,-5,24,10,12,4)
    oval(gold,2,31,1.3)
    tile(ink,-26,-20,52,7,3)
    tile(gold,-24,-19,48,2,1)
    tile(sun,-15,-36,30,16,1,true)
    for(const s of sides){
      path('#ffec8052',[s*14,-29,s*47,-35,s*47,-17,s*14,-25])
      path(ivory,[s*17,-28,s*39,-29,s*39,-24,s*17,-26])
      tile(slate,s*8-1,-35,2,14,0)
    }
    oval(ivory,0,-27,6)
    path(tint,[-22,-35,0,-46,22,-35],true)
    oval(gold,0,-45,3)
  },
  lantern({tint,oval,path,tile}){
    oval('#ffcd5024',0,8,43,39)
    oval('#ffcc413b',0,8,38,34)
    oval(gold,0,-36,12,11,true)
    oval(ink,0,-36,7)
    tile(tint,-29,33,58,13,5,true)
    tile(shade,-26,40,52,4,2)
    tile(gold,-24,-16,48,51,8,true)
    tile(sun,-21,-13,42,42,5)
    path(ivory,[0,-11,14,15,8,26,-6,26,-14,17])
    path('#ffffff',[0,5,6,17,0,24,-6,17])
    for(const s of sides){
      tile(ink,s*22-3,-15,6,49,3)
      oval(gold,s*22,29,2.2)
    }
    path(tint,[-33,-15,-13,-32,13,-32,33,-15],true)
    path(glint,[-25,-17,-12,-30,-5,-30,-10,-17])
    path(shade,[3,-30,13,-30,28,-17,11,-17])
    tile(gold,-30,-16,60,5,2,true)
  },
  chest({ctx,tint,path,tile,oval,finish}){
    tile(tint,-43,-7,86,41,5,true)
    tile(shade,-42,-6,84,39,5)
    tile(ink,-39,5,78,2,1)
    tile(ink,-39,17,78,2,1)
    ctx.beginPath()
    ctx.moveTo(-44,-2)
    ctx.quadraticCurveTo(-44,-33,-26,-34)
    ctx.lineTo(26,-34)
    ctx.quadraticCurveTo(44,-33,44,-2)
    ctx.closePath()
    finish(tint,true)
    tile(glint,-33,-29,66,6,3)
    tile(shade,-42,-11,84,8,3)
    for(const s of sides){
      tile(gold,s*29-5,-33,10,66,3,true)
      tile(sun,s*29-4,-29,8,12,2)
      for(const y of [-13,20])oval(plank,s*29,y,2.2)
    }
    tile(gold,-44,27,88,7,2,true)
    tile(gold,-45,-6,90,7,2,true)
    tile(sun,-11,-10,22,22,4,true)
    oval(ink,0,-1,4)
    path(ink,[-3,7,0,-4,3,7])
  },
  fish({ctx,tint,path,oval,finish}){
    path(tint,[0,17,21,34,25,47,1,40,-25,47,-20,33],true)
    path(shade,[0,18,20,35,0,32,-18,34])
    for(const s of sides){
      path(tint,[s*13,-16,s*34,4,s*35,15,s*17,10],true)
      path(glint,[s*19,-9,s*32,4,s*23,1])
    }
    ctx.beginPath()
    ctx.moveTo(0,32)
    ctx.bezierCurveTo(-48,-2,-15,-46,0,-46)
    ctx.bezierCurveTo(15,-46,48,-2,0,32)
    finish(tint,true)
    path(ivory,[-18,-30,0,-25,18,-30,22,-20,0,-14,-22,-20])
    path(ivory,[-23,-2,0,3,23,-2,18,8,0,14,-18,8])
    path(shade,[1,-44,15,-33,23,-14,22,1,12,17,0,30,6,8,9,-17])
    for(const s of sides){
      oval(ink,s*13,-32,5,6)
      oval(ivory,s*13-1,-34,2.1)
    }
    oval(glint,-10,-10,5,6)
    oval(ice,0,-45,4,2)
  },
  mushroom({ctx,tint,oval,finish}){
    oval(ivory,0,20,22,26,true)
    oval(shade,0,11,20,10)
    for(const s of sides)oval(ink,s*7,27,2.8,5)
    oval(plank,0,6,44,10,true)
    ctx.beginPath()
    ctx.moveTo(-46,4)
    ctx.bezierCurveTo(-42,-26,-19,-46,0,-46)
    ctx.bezierCurveTo(19,-46,42,-26,46,4)
    ctx.quadraticCurveTo(0,13,-46,4)
    finish(tint,true)
    ctx.beginPath()
    ctx.moveTo(-40,3)
    ctx.quadraticCurveTo(22,9,28,-31)
    ctx.quadraticCurveTo(41,-16,44,3)
    ctx.quadraticCurveTo(0,10,-40,3)
    finish(shade,false)
    oval(ivory,-28,-10,7,8)
    oval(ivory,3,-21,10,11)
    oval(ivory,32,-7,6)
    oval(glint,-13,-32,9,5)
  },
  key({tint,path,oval,tile}){
    path(tint,[-6,-5,6,-5,6,11,17,11,17,21,6,21,6,32,22,32,22,44,-6,44],true)
    tile(shade,2,4,3,38,1)
    tile(glint,-4,4,3,38,1)
    oval(tint,0,-23,24,23,true)
    oval(shade,1,-21,17,16)
    oval(ink,0,-23,13,12)
    path(glint,[-22,-22,-16,-36,-8,-41,-13,-32])
    path(ice,[-7,-23,0,-31,7,-23,0,-14])
    path(aqua,[0,-31,7,-23,0,-14])
    tile(tint,-11,-4,22,9,2,true)
    tile(glint,-9,-2,11,3,1)
  },
  door({tint,path,oval,tile}){
    oval(ink,0,-8,37,38)
    tile(slate,-37,-8,74,50,1,true)
    oval(tint,0,-8,26,26,true)
    tile(tint,-26,-8,52,49,0)
    for(const x of [-15,-5,5,15]){
      const y=-8-Math.sqrt(650-x*x)
      tile(shade,x-1,y,3,40-y,0)
    }
    for(let j=0;j<7;j++){
      const a=Math.PI*(j+.5)/7,b=a-.206,c=a+.206
      path(j===3?gold:j%2?'#647da3':'#91a7c8',[
        27*Math.cos(b),-8-27*Math.sin(b),39*Math.cos(b),-8-39*Math.sin(b),
        39*Math.cos(c),-8-39*Math.sin(c),27*Math.cos(c),-8-27*Math.sin(c)])
    }
    for(const s of sides){
      for(const y of [-7,11,29])tile('#8ba3bf',s*32-8,y,16,6,1,true)
      tile(ink,-26,17+s*12,16,6,2)
      oval(gold,-15,20+s*12,1.4)
    }
    tile(slate,-40,40,80,7,1,true)
    path(gold,[-12,-12,0,-24,12,-12,0,0],true)
    path(ink,[-7,-12,0,-19,7,-12,0,-5])
    oval(gold,14,15,5,5,true)
    oval(sun,13,13,2)
  },
  diver({tint,oval,path,tile}){
    for(const s of sides){
      path(ink,[s*5,28,s*12,34,s*28,17,s*20,10])
      tile(gold,s*18-6,-4,13,31,5,true)
      tile(ink,s*10-6,22,12,19,5)
      path(tint,[s*4,35,s*16,33,s*27,44,s*6,47],true)
      tile(ink,s*30-6,-6,12,19,5)
      oval(tint,s*30,17,8,9,true)
    }
    tile(tint,-18,-2,36,30,9,true)
    tile(shade,-16,8,32,12,3)
    tile(gold,-19,18,38,6,2,true)
    tile(slate,-6,17,12,8,1,true)
    oval(tint,0,-18,29,29,true)
    oval(glint,-9,-38,10,5)
    for(const s of sides)tile(slate,s*28-4,-25,9,17,4,true)
    tile(ink,-26,-32,52,33,14)
    tile(aqua,-22,-29,44,26,11)
    path(shade,[-19,-9,19,-25,21,-12,15,-4,-12,-4])
    path(ice,[-20,-17,-13,-27,-5,-27,-14,-14])
    oval(ice,9,-23,4,2)
    oval(ink,0,1,10,9)
    oval(gold,0,1,6,5)
    tile(plank,-4,0,8,2,1)
    oval(ice,36,-36,4)
    oval(ice,44,-44,2)
  },
  coral({ctx,tint,path,oval,finish}){
    path(slate,[-36,42,-25,28,-5,25,22,26,37,41,18,46,-16,46],true)
    path(glint,[-34,41,-25,30,-9,27,-16,33,-21,32])
    // Stroke the whole fan as one shape so joins overlap cleanly.
    ctx.beginPath()
    ctx.moveTo(0,36)
    ctx.lineTo(0,-41)
    for(const s of sides){
      ctx.moveTo(0,-16)
      ctx.quadraticCurveTo(s*18,-14,s*17,-30)
      ctx.moveTo(0,18)
      ctx.quadraticCurveTo(s*31,18,s*30,-19)
      ctx.moveTo(s*25,5)
      ctx.quadraticCurveTo(s*39,8,s*41,-7)
    }
    ctx.lineCap='round'
    for(const [width,color] of [[15,ink],[10,tint]] as const){
      ctx.lineWidth=width
      ctx.strokeStyle=color
      ctx.stroke()
    }
    for(const s of sides){
      oval(ivory,s*17,-30,3)
      oval(ivory,s*30,-19,3)
      oval(ivory,s*41,-7,3)
      oval(ice,s*14,26,3)
      oval(aqua,s*20,35,2)
    }
    oval(ivory,0,-41,3)
    ctx.beginPath()
    ctx.moveTo(-3,32)
    ctx.quadraticCurveTo(-6,-2,-1,-14)
    finish(glint,false)
  },
  sprout({ctx,tint,oval,tile,path,finish}){
    path(plank,[-25,13,25,13,16,46,-16,46],true)
    path(oak,[-22,17,13,17,10,43,-15,43])
    tile('#f19a64',-29,7,58,14,3,true)
    tile(glint,-24,10,14,4,2)
    oval(plank,0,8,26,5,true)
    tile(tint,-3,-25,6,35,3,true)
    for(const s of sides){
      ctx.beginPath()
      ctx.moveTo(s*2,-8)
      ctx.quadraticCurveTo(s*7,-33,s*46,-32)
      ctx.quadraticCurveTo(s*40,2,s*2,-8)
      finish(tint,true)
      path(shade,[s*2,-8,s*37,-26,s*23,-13,s*18,-9])
      oval(glint,s*23,-23,5,2)
    }
    ctx.beginPath()
    ctx.moveTo(0,-24)
    ctx.quadraticCurveTo(-17,-30,-9,-46)
    ctx.quadraticCurveTo(7,-38,0,-24)
    finish(tint,true)
    oval(ice,29,-35,5,6,true)
    oval(ivory,28,-37,2)
  },
  potion({ctx,tint,oval,path,tile,finish}){
    tile(oak,-12,-46,24,15,3,true)
    tile(ice,-14,-34,28,26,3,true)
    tile(ice,-20,-37,40,8,3,true)
    tile(gold,-17,-26,34,7,2,true)
    oval(ice,0,13,35,34,true)
    ctx.beginPath()
    ctx.moveTo(-30,4)
    ctx.bezierCurveTo(-15,-5,10,13,30,2)
    ctx.bezierCurveTo(41,51,-38,58,-30,4)
    finish(tint,false)
    ctx.beginPath()
    ctx.moveTo(-28,23)
    ctx.quadraticCurveTo(12,45,30,7)
    ctx.bezierCurveTo(33,42,-14,57,-28,23)
    finish(shade,false)
    path(sun,[-14,17,0,2,14,17,0,32],true)
    path(tint,[-7,17,0,9,7,17,0,25])
    oval(ivory,-23,5,4,8)
    oval(ivory,-15,-6,3)
    oval(glint,20,18,3)
    oval(ivory,-6,-33,10,2)
  },
}
