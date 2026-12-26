import { Sculpt, mix, random, turn, type Point } from './sculpt'
import type { Scene3D } from './spec'
import type { StageEnvironment } from './environment'
import type { Palette } from './sky'

const honey=0xffcf65,light=0xffface,ink=0x211c46

function pine(m:Sculpt,p:Palette,x:number,y:number,z:number,h:number,simple=false){
  m.cone(x,y,z,h*.058,h*.032,h*.56,0x743f43,5)
  const n=simple?2:3
  for(let j=0;j<n;j++){
    const f=j/n
    m.cone(x,y+h*(.17+.58*f),z,h*(.27-.16*f),0,h*(j===n-1?.44:.53),mix(p.dark,p.leaves,.12+f),6)
  }
}

function canopy(m:Sculpt,p:Palette,x:number,y:number,z:number,h:number,kind:string){
  const color=kind==='cartoon'?p.foliage:p.leaves
  m.cone(x,y,z,h*.095,h*.04,h*.72,0x744246,6)
  for(let i=0;i<3;i++){
    const a=turn*i/3-.45
    const u=x+h*Math.cos(a)*.23,w=z+h*Math.sin(a)*.23
    m.beam([x,y+h*.29,z],[u,y+h*.65,w],h*.05,h*.022,0x75424a,5)
    m.ball(u,y+h*.68,w,h*.26,h*.21,h*.23,mix(p.dark,color,.38+i*.23),6)
  }
  m.ball(x,y+h*.89,z,h*.35,h*.26,h*.32,color,7)
  m.ball(x-.14*h,y+h*.99,z+.08*h,h*.19,h*.17,h*.2,mix(color,p.foliage,.43),6)
}

function crystal(m:Sculpt,x:number,y:number,z:number,r:number,h:number,color:number,dx=0,dz=0){
  m.rings(x,y,z,5,[[0,0,0,color],[0,r*.72,r*.72,color],[.68*h,r,r,color,.14,dx*.68,dz*.68],
    [h,0,0,mix(color,0xffffff,.48),.56,dx,dz]])
}

function lantern(m:Sculpt,x:number,y:number,z:number,h:number){
  m.cone(x,y,z,.16,.09,h*.18,0x69599d,6)
  m.cone(x,y,z,.056,.05,h*.81,0x45314e,6)
  const top=y+h*.78
  m.rings(x,top,z,6,[[0,.05,.05,ink],[.08,.2,.2,0xc67331],[.14,.14,.14,honey],
    [.48,.16,.16,light,1],[.49,.23,.23,honey],[.64,.05,.05,ink],[.7,0,0,honey,.72]])
}

function tuft(m:Sculpt,p:Palette,x:number,y:number,z:number,h:number,flower:number){
  for(let i=0;i<3;i++){
    const a=i*turn/3
    m.tri([x-h*.24,y,z],[x+h*.26,y,z+.12*h],
      [x+Math.cos(a)*h*.78,y+h*(.7+.18*i),z+Math.sin(a)*h*.75],i%2?p.foliage:p.leaves,.33)
  }
  if(flower){
    m.cone(x,y,z,.02,.013,h*1.38,0x51983e,4)
    m.cone(x,y+h*1.17,z,.048,.105,h*.45,flower,5,.76)
    m.cone(x,y+h*1.59,z,.064,.016,.067,light,5,1)
  }
}

// Octagonal bevels preserve the landing width and clip just the corners.
function rim(m:Sculpt,w:number,d:number,rows:[number,number,number,number?][]){
  let prev:Point[]=[]
  for(const [y,s,c,glow] of rows){
    const a=w*s/2,b=d*s/2,r=Math.min(a,b)*.19
    const pts:Point[]=[[-a+r,y,-b],[-a,y,-b+r],[-a,y,b-r],[-a+r,y,b],
      [a-r,y,b],[a,y,b-r],[a,y,-b+r],[a-r,y,-b]]
    for(let i=0;i<8;i++){
      const n=(i+1)%8
      if(prev.length)m.quad(prev[i],prev[n],pts[n],pts[i],c,glow)
      if(y===0)m.tri([0,0,0],pts[i],pts[n],mix(c,0x121f51,.27),glow,mix(c,0xe7ffc5,.33))
    }
    prev=pts
  }
}

export function platform(s:Scene3D,p:Palette,w:number,d:number,id:string,detail:boolean,env?:StageEnvironment){
  const m=new Sculpt(),i=Number(id.replace(/\D/g,''))||0
  const r=random(s.seed+347*i)
  const metal=s.surface==='metal',crystals=s.surface==='crystal',grass=s.surface==='grass'
  const moving=id.startsWith('lift'),start=i===0
  const top=grass?p.grass:crystals?(env?mix(0xdfcfff,p.cyan,.49):0xbd8cff):metal?0x8aabcf:
    env?mix(p.stone,0xf2f2ff,.29):0xb7b5c6
  const trim=moving?0x56fbff:env?p.cyan:crystals?0xfab9ff:grass?mix(p.grass,p.foliage,.6):0xf8d679
  if(moving || metal){
    rim(m,w,d,[[-1.05,.61,p.rock],[-.63,.92,ink],[-.52,1,moving?0x3b8de8:p.rock],[-.38,1,trim,.94],
      [-.12,1,p.rock],[0,.96,top]])
    for(const side of [-1,1]){
      m.box(0,.016,side*(d/2-.4),w*.72,.032,.12,trim,.9)
      for(let k=-1;k<=1;k++)m.beam([k*.43-.12,.037,side*.38],[k*.43+.18,.037,0],.065,.065,ink,4)
    }
  }else{
    rim(m,w,d,[[-2.7,.29,p.rock],[-1.52,.76,0x2a305a],[-.48,.96,p.rock],[-.38,1,p.dark],
      [-.15,1,mix(top,p.dark,.38)],[0,.96,top]])
    const rocks=detail && s.style!=='low-poly'?12:7
    for(let j=0;j<rocks;j++){
      const a=j*turn/rocks
      const x=Math.cos(a)*w*.35,z=Math.sin(a)*d*.36,h=.86+r()*1.73
      m.rings(x,-.4,z,5,[[-h,0,0,p.rock,0,-x*.56,-z*.56],[-h*.43,w*.125,d*.14,mix(p.rock,ink,r()*.64)],
        [0,w*.12,d*.104,mix(p.rock,0x9278bb,r()*.46)]],a)
      if(detail && ((!env && j%2===0) || crystals)){
        crystal(m,x*.86,-h-.32,z*.86,.23,h*.66,env?p.cyan:crystals?0x91afff:0x4460ac,x*.13,z*.15)
      }
    }
  }
  if(!detail)return m
  // Individual pavers, fallen leaves and edge tufts give the surface scale.
  const rows=grass?18:5
  for(let j=0;j<rows;j++){
    const x=(r()-.5)*w*.85,z=(r()-.5)*d*.86
    m.box(x,.006+j*.0005,z,.06+r()*.25,.012,.04+r()*.12,mix(top,p.dark,.07+r()*.24))
  }
  if(!moving && !metal){
    for(let row=0;row<4;row++){
      const x=w*(row-1.5)*.212
      const z=Math.sin(i*.73+row)*.185
      const size=.62+r()*.25
      const tile=grass?mix(0xbaebb2,p.grass,.5):mix(top,0xffffff,.09)
      m.box(x,.012,z,w*.176,.026,size,tile)
      m.box(x+.06,.011,z+.55,w*.12,.024,.22,tile)
      m.box(x-.07,.012,z-.56,w*.13,.026,.18,tile)
    }
  }
  const flowers=[0xffbe39,0xfd8fe3,0xefffff,0xff6740]
  if(!moving && !metal && s.style!=='low-poly' &&
      (!env || crystals || (grass && env.density>0 && env.vegetation!=='none')))for(const side of [-1,1]){
    for(let j=0;j<(start?24:10);j++){
      const x=(r()-.5)*w*.85,z=side*d*(.39+r()*.074),h=.15+r()*.25
      if(crystals)crystal(m,x,0,z,.13,h*1.6,j%2?p.cyan:0xac90fb,(r()-.5)*.2)
      else tuft(m,p,x,0,z,h,j%3===0 && (!env || env.decor.includes('flowers'))?flowers[(i+j)%4]:0)
    }
    for(let j=0;j<3;j++){
      const x=(r()-.5)*w*.75,z=side*d*.49
      m.ball(x,-.035,z,.38,.17,.23,mix(p.dark,top,r()*.78),5)
    }
  }
  if(!moving && (start || i%3===0) && (!env || env.decor.includes('lanterns')))
    lantern(m,w*.31,0,d*.41*(i%2?-1:1),start?1.76:1.12)
  if(start && !env){
    if(metal || crystals)crystal(m,-w*.36,0,-d*.406,.4,2.8,p.cyan,-.3)
    else if(s.style==='low-poly')pine(m,p,-w*.39,0,-d*.46,3.2)
    else canopy(m,p,-w*.38,0,-d*.482,2.39,s.style)
    for(const side of [-1,1])for(let k=0;k<4;k++){
      const x=-w*.27+k*.38,z=side*(d*.38+r()*.32),h=.14+r()*.26
      m.cone(x,0,z,.06,.04,h,light,5)
      m.rings(x,h,z,7,[[0,0,0,honey],[0,h*.52,h*.52,light],[.05,h*.60,h*.60,0xff7158],
        [h*.42,h*.33,h*.33,0xff5939],[h*.48,0,0,0xffae68]])
    }
  }
  return m
}

function waterfall(m:Sculpt,p:Palette,x:number,y:number,z:number){
  for(let k=0;k<13;k++){
    const dx=.4*(k-6),drop=13+(k%4)
    const color=mix(p.ocean?0x1fadc9:0x348bdc,p.cyan,.11+((k*11)%7)*.104)
    m.quad([x+dx,y,z],[x+dx+.42,y,z],[x+dx+.42,y,z+2],[x+dx,y,z+2],color,1)
    m.quad([x+dx,y,z+2],[x+dx+.42,y,z+2],[x+dx+.42,y-.53,z+2.56],[x+dx,y-.53,z+2.56],p.cyan,2)
    m.quad([x+dx,y-.53,z+2.56],[x+dx+.42,y-.53,z+2.56],
      [x+dx+.42,y-drop,z+3],[x+dx,y-drop,z+3],color,2)
    if(k%2===0)m.ball(x+dx,y-.1,z+2,.36,.16,.26,0xdcffff,5,.75)
  }
}

function turret(m:Sculpt,p:Palette,x:number,y:number,z:number,h:number,r:number,s:Scene3D){
  const spire=s.landmark!=='temple',sci=s.style==='sci-fi'||s.landmark==='tower'
  const wall=sci?0x7f9acc:p.stone
  const steps=sci?6:8
  m.rings(x,y,z,steps,[[0,r*1.26,r*1.26,wall],[h*.4,r,r,mix(wall,ink,.2)],[h*.74,r,r,wall],
    [h*.8,1.12*r,1.12*r,0x817dbc],[h*.84,1.12*r,1.12*r,sci?p.cyan:honey,.36],
    [h,1.12*r,1.12*r,wall],[h+.12,r*1.28,r*1.28,ink]])
  for(let i=0;i<steps;i++){
    const a=turn*i/steps
    for(const j of [.5,.67,.91]){
      const radius=r*(j>.8?1.12:1)
      const u=x+radius*Math.cos(a),w=z+radius*Math.sin(a)
      m.box(u,y+j*h,w,r*.146,.096*h,r*.15,sci?p.cyan:i%2?light:honey,1)
    }
  }
  const ridge=y+h,cap=spire?Math.min(4.8,r*2.9):r*.75
  m.cone(x,ridge+.12,z,r*1.36,sci?r*.44:.04,cap,p.roof,steps)
  if(sci)crystal(m,x,ridge+cap,z,r*.36,r*1.8,p.cyan)
  else{
    m.cone(x,ridge+cap,z,.107,.055,1.32,0xe6ac4f,5)
    m.ball(x,ridge+cap,z,.186,.2,.186,honey,5,.74)
    m.tri([x,ridge+cap+1.23,z],[x,ridge+cap+.42,z],[x+.2,ridge+cap+1,z+1.72],0xff4e6a,.72)
  }
}

function bridge(m:Sculpt,p:Palette){
  const start=4,span=6.1,y=-1.72,z=16.6
  for(let i=0;i<6;i++){
    const x=start+i*span
    m.box(x,y-7.5,z,1.25,14,2.7,p.rock)
    m.box(x,y-.67,z,1.6,1.2,3,p.stone)
    m.box(x+span*.5,y-.4,z,span,.84,2.6,p.stone)
    for(const side of [-1,1]){
      m.box(x+span*.5,y+.14,z+side*1.2,span,.35,.24,p.rock)
      lantern(m,x,y,z+side*1.2,1.35)
    }
    // Curved voussoirs link the two piers. The arch is open to the lake.
    for(let j=0;j<8;j++){
      const arch=(k:number,inner:boolean):Point=>{
        const a=Math.PI*k/8
        return [x+span*.5+Math.cos(a)*(span*.5-.57),inner?y-4.68+Math.sin(a)*3.42:y-.78,z-1.18]
      }
      m.quad(arch(j,false),arch(j+1,false),arch(j+1,true),arch(j,true),j%2?p.rock:mix(p.rock,p.stone,.3))
      m.beam(arch(j,true),arch(j+1,true),.21,.21,p.stone,4)
    }
  }
}

function spire(m:Sculpt,p:Palette){
  for(let i=0;i<3;i++){
    const x=39-i*2,z=18+(i===0?0:i===1?-4.6:4.5),y=i?3.5:8
    const radius=i?1.13:2.2
    m.rings(x,-2,z,7,[
      [0,radius*1.34,radius*1.34,p.rock],[1,radius,radius,p.stone],
      [y,radius*.7,radius*.7,p.rock],[y+.27,radius,radius,p.cyan,.9],
      [y+1,radius*1.06,radius*1.06,p.stone],[y+1.2,radius*1.12,radius*1.12,p.rock],
      [y+1.6,0,0,p.cyan,.7],
    ])
    for(let j=0;j<7;j++){
      const a=j*turn/7,u=Math.cos(a)*radius,w=Math.sin(a)*radius
      m.beam([x+u,-1,z+w],[x+u*.73,y-2,z+w*.73],.09,.06,p.cyan,4,.85)
    }
    crystal(m,x,y+.15,z,radius*.58,i?2.6:4.6,p.cyan)
  }
  for(let i=0;i<20;i++){
    const ray=(a:number):Point=>[39+Math.sin(a)*3.2,8.8+Math.cos(a)*1.07,18+Math.cos(a)*3.5]
    m.beam(ray(i*turn/20),ray((i+1)*turn/20),.11,.11,i%2?honey:p.cyan,4,.96)
  }
}

function shrine(m:Sculpt,p:Palette){
  for(let i=0;i<5;i++)m.box(38,-1.57+i*.9,18,13-i*1.4,.95,14-i*1.5,i%2?p.stone:p.rock)
  for(let i=0;i<12;i++)m.box(30+i*.42,-1.78+i*.37,18,.55,.43,3.42,p.stone)
  for(const x of [35.6,40.4])for(const z of [15,17,19,21]){
    m.cone(x,2.3,z,.61,.51,3.91,p.stone,6)
    m.box(x,5.78,z,1.14,.23,1.14,honey,.8)
  }
  m.box(38,6.19,18,7.83,.37,9.6,p.rock)
  m.box(38,6.53,18,7.61,.32,9.32,honey,.68)
  m.rings(38,6.62,18,4,[[0,5.3,6.48,p.roof],[2.41,1.25,1.56,p.roof],
    [2.7,1.29,1.6,honey,.92],[2.9,0,0,honey,.9]],turn/8)
  m.ball(38,10.5,18,1,1,1,p.cyan,8,1)
}

// This distant diorama follows the camera more slowly than the nearby
// platforms. Architecture, silhouettes and windows share one static mesh.
export function landscape(s:Scene3D,p:Palette,env?:StageEnvironment){
  const m=new Sculpt(),r=random(s.seed+118)
  const biome=env?.biome
  for(let j=0;j<3;j++)for(let i=0;i<19;i++){
    const a=(i-9)*.17+j*.078
    const d=85-j*17+r()*12,h=r()*9+4+j
    const x=Math.cos(a)*d,z=Math.sin(a)*d
    if(biome==='tundra')m.rings(x,-16,z,6,[[0,20,19,ink],[h+5,7,6,p.rock],
      [h+12,4,3,p.stone],[h+19,0,0,0xeefaff,.3,-1.3]])
    else if(biome==='desert'||biome==='volcanic')m.rings(x,-16,z,7,[[0,17,17,ink],[h+4,7,7,p.rock],
      [h+6,7,7,p.stone],[h+7,5,5,p.rock],[h+10,4.6,5,p.rock],[h+11,0,0,biome==='desert'?p.grass:0xff5724,.7]])
    else if(biome==='cosmic')crystal(m,x,-16,z,4+r()*7,h+7+r()*12,mix(p.rock,p.cyan,r()*.48),-3,3)
    else m.rings(x,-16,z,6,[[0,20,19,ink],[h*.67,10,12,p.rock],[h+6,5,4,mix(p.rock,p.mist,.15),0,-3],
      [h+12,0,0,j===0?p.stone:p.rock,0,-4]])
  }
  const ground=biome==='volcanic'?0x9c2412:biome==='desert'?0xe28843:biome==='tundra'?0x62bce9:
    biome==='cosmic'?0x220f4f:p.ocean?0x28aab2:0x264b97
  if(env){
    // Subdivide the valley floor so the atmospheric fade uses local depth.
    // A single quad reports only its far-away corners to the vertex shader.
    for(let i=0;i<11;i++)for(let j=0;j<20;j++){
      const x=i*10-10,z=j*9-90
      m.quad([x,-15.8,z],[x,-15.8,z+9],[x+10,-15.8,z+9],[x+10,-15.8,z],ground,.41)
    }
  }else m.box(36,-16,0,170,.4,180,ground)
  for(let i=0;i<94;i++){
    const x=r()*63,z=r()*95-45
    m.box(x,-15.74,z,.1,.04,.6+r()*3,mix(env?ground:0x3c7fb0,p.cyan,r()*.6),.5)
  }
  // Moonlit aqueduct, spires and an orchard on the opposite shore.
  if(env?.landmark==='none')return m
  if(!env || env.landmark==='castle')bridge(m,p)
  m.cone(38,-17,18,11,9.2,15,p.rock,9)
  m.cone(38,-2.1,18,9.5,9,.46,p.dark,9)
  if(env?.landmark==='tower'){
    spire(m,p)
    return m
  }
  if(env?.landmark==='temple'){
    shrine(m,p)
    return m
  }
  m.box(37,.43,18,8,4.3,8.7,p.stone)
  for(const [x,z,h,radius] of [[38,17,10.6,2.2],[41,13,7.8,1.45],[39,21,8.4,1.72],[33,14,5.5,1.45],[33,21,5.8,1.35],[36,24,6.4,1.2]])
    turret(m,p,x,-1.7,z,h,radius,s)
  if(s.landmark==='temple'){
    for(let i=0;i<4;i++)m.box(35,2.1+i*.84,18,11-i*1.2,.82,12-i*1.2,i%2?p.roof:p.stone)
  }
  if(env)return m
  for(let i=0;i<17;i++)pine(m,p,30+r()*12,-2,11+r()*14,2+r()*4,true)
  m.cone(16,-17,-15,9.3,8.2,17.6,p.rock,10)
  m.cone(16,.58,-15,8.36,8.1,.56,p.dark,10)
  waterfall(m,p,15,1.18,-8.1)
  waterfall(m,p,33,-1.52,23)
  for(let j=0;j<38;j++){
    const x=6+r()*26,z=-10-r()*14
    const h=1.8+r()*4.5
    if(p.cosmos)crystal(m,x,-.5,z,1.25,h,p.leaves,.87)
    else pine(m,p,x,.4,z,h,true)
  }
  for(let i=0;i<14;i++){
    const side=i%2===0?1:-1
    const x=7+r()*46,z=side*(10+r()*24),h=i%3?-5+r()*4.5:4+r()*3.2
    const radius=1.7+r()*2.4
    m.rings(x,h,z,7,[[-radius*1.8,0,0,ink],[-radius*.68,radius*.85,radius*.85,p.rock],
      [0,radius,radius,p.rock],[.36,radius*.94,radius*.94,p.dark],[.36,0,0,p.leaves]])
    if(p.cosmos)crystal(m,x,h,z,.48,2.8,p.cyan)
    else pine(m,p,x,h+.28,z,radius*1.33,true)
    if(i%3===0)lantern(m,x,h+.32,z+radius*.56,1.8)
  }
  return m
}
