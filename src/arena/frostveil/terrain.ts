import * as THREE from 'three'
import type {ArenaState,Point} from '../types'
import {arenaBases,sq} from '../world'
import {frostGround,light,shadow,sigils,tau,terrainRandom} from './terrainGround'
import {terrainKit,type TerrainOwner} from './terrainKit'
import {elevation,type Quality} from './climate'
import {biomes} from './biomes'
import {settlement} from './terrainSettlement'
import {terrainLife} from './terrainLife'
import {channelMaterial} from './terrainWater'
import {villagers} from './terrainVillagers'
import {mountainPasses} from './terrainPasses'
import {groundWindow,terrainWindow,type TerrainWindow} from './terrainWindow'

function clearOfLanes(paths:Point[][],x:number,z:number,r:number){
  for(const path of paths)for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],dx=b.x-a.x,dz=b.y-a.y
    const u=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.y)*dz)/sq(a,b)))
    if((x-a.x-u*dx)**2+(z-a.y-u*dz)**2<r*r)return false
  }
  return true
}

/** All tall interior silhouettes sit on simulation obstacles. Traversable ground gets
 * only ankle-high foliage. Props, paving and terrain share the simulation's x,z frame. */
export function makeTerrain(scene:THREE.Scene,state:ArenaState,quality:Quality='High',seed=state.seed,identify?:TerrainOwner){
  const group=new THREE.Group()
  const {theme}=state.spec,bases=arenaBases(state.spec)
  const b=biomes[theme],ice=theme==='ice'
  group.name='Arena · '+b.name
  const detailed=quality==='High'||quality==='Ultra'
  const {canvas,brush}=frostGround(state,detailed?3072:2048,detailed)
  const parts=terrainKit(group,theme,state.spec,identify,detailed)
  const {put,glow,build,trunk}=parts
  const occupied=settlement(parts,state.spec,brush,state.paths,detailed)
  const life=terrainLife(group,state.spec,quality)
  const people=villagers(group,state)
  const passes=mountainPasses(group,state,parts,brush)
  const rand=terrainRandom(0xf1207)
  const choose=(...inks:string[])=>inks[Math.floor(rand()*inks.length)]
  // Optional detail draws from its own sequence, so every quality level keeps
  // the same tree and rock layout.
  const vary=terrainRandom(0x51c9)
  const choose1=(inks:string[])=>inks[Math.floor(vary()*inks.length)]
  const greens=['#fff1c2','#dffbd2','#ffffff','#f2ffbd','#ffd69a']
  const palms=['#c3c98f','#b5b878','#a4c3a0']
  const mix=(x:string,y:string,f:number)=>'#'+new THREE.Color(x).lerp(new THREE.Color(y),f).getHexString()
  const stone=mix(b.rock[0],b.rock[1],.42),pale=mix(b.rock[0],b.rock[1],.68)

  function tree(x:number,z:number,h:number,r:number,edge=false,base=0){
    if(!edge)light(brush,x,z,r*.85,'#05183188')
    const tint=ice?(edge?choose('#a8ccdf','#84aebc','#628698'):choose(...b.trees,'#b5cfe9','#aecffc')):choose(...(parts.wooded?greens:detailed&&theme==='desert'?palms:b.trees))
    if(ice&&!edge)put('log','#423745',x,h*.122-1,z,r*.16,h*.3,r*.16)
    // Dark conifers break up the crowns of the surrounding wildwood.
    const conifer=edge&&parts.wooded&&vary()<.42
    put(conifer?'fir':edge?'forest':'pine',tint,x,base,z,conifer?r*.86:r,conifer?h*1.12:h,conifer?r*.86:r,rand()*tau)
  }
  function cliff(x:number,z:number,r:number,h:number,edge=false){
    const a=rand()*tau,roll=rand()*.4-.2
    if(!edge)shadow(brush,x,z,r,h)
    if(detailed){
      // One cut mass and a lower shelf. The strata, moss and chips are in the
      // shared stone shader rather than a second, brighter cap.
      const ink=ice?(edge?'#6f86a6':'#a3bcd6'):vary()<.5?stone:pale
      put(edge?'crag':'boulder',ink,x,h*.16,z,r*1.06,h*1.16,r,a,roll*.5)
      if(r>10){
        const at=a+1.2+vary()*1.6
        put('crag',ink,x+Math.cos(at)*r*.74,0,z+Math.sin(at)*r*.74,r*.55,h*.5,r*.5,a*2.3,roll*.4)
      }
      rand();rand()
      return
    }
    put(edge?'chip':'boulder',!ice?b.rock[0]:edge?choose('#192942','#213553','#1e3756'):choose('#344766','#293e5c','#4b5b76'),
      x,0,z,r,h,r*.96,a,roll)
    put(edge?'chip':'boulder',!ice?b.rock[1]:edge?choose('#5b7796','#486387','#3c5478'):choose('#90bbd6','#bcd8eb','#b8d3f2'),
      x,h*.51,z,r*.84,h*.58,r*.83,a,roll)
  }
  function shard(x:number,z:number,h:number,angle:number,ink:string){
    put('jewel',ink,x,h*.41,z,h*.21,h*.64,h*.21,.16,angle)
    put('jewel',ink,x-h*.17*Math.sin(angle),h*.64,z+.6,h*.113,h*.39,h*.113,.16,angle,0,true)
    glow(x,h*.78,z,h*.9,ink)
  }
  function crystals(x:number,z:number,h:number){
    const ink=choose(...b.crystals)
    light(brush,x,z,h*1.7,ink+'aa')
    shard(x-3,z,h*.66,.55,ink)
    shard(x,z-1,h,-.17,ink)
    shard(x+4,z+1,h*.51,-.71,ink)
    glow(x+3,h+3,z,2.4,'#c1ffff',3)
  }
  function lantern(x:number,z:number,h:number,ink:string){
    put('log','#614256',x,h/2-.5,z,1.15,h+1,1.15)
    put('log','#dda45f',x,h-1,z,2.5,1.4,2.5)
    put('jewel',ink,x,h+1.8,z,2.5,3.5,2.5,0,0,0,true)
    put('spire','#675579',x,h+5,z,3.1,3.3,3.1)
    light(brush,x,z,24,ink+'9a')
    glow(x,h+2,z,15,ink)
  }
  function market(x:number,z:number){
    // The merchant stands behind the buying circle, with a gold trade mark above the awning.
    shadow(brush,x,z-12,17,22)
    const timber='#724455',metal='#f3bf69'
    put('box',timber,x,3.1,z-14,27,7,10)
    for(const side of [-1,1]){
      put('box',timber,x+side*12,9,z-14,1.7,19,1.7)
      put('box',metal,x+side*12,9,z-14,2,2,2)
      lantern(x+side*15,z-8,9,'#ffd36f')
    }
    put('box',metal,x,6,z-9,27.4,1.2,2.5)
    for(let i=-3;i<=3;i++){
      const hue=i%2?(ice?'#28597b':b.road[0]):'#ffd38a'
      put('box',hue,x+i*4.1,16,z-15,4.08,1.7,15,0,0,.32)
      put('spire',hue,x+i*4.1,11.9,z-8.2,2.25,4,1,.15,Math.PI)
      put('box',ice?'#ceeaff':b.road[2],x+i*4.1,18,z-18,4.13,1.36,8,0,0,.27)
    }
    for(let i=-2;i<=2;i++){
      put('jewel',i%2?'#8b94ff':'#62f8f1',x+i*3,8,z-7,1.27,2,1.27,0,0,0,true)
    }
    put('log','#ffcc4f',x,33,z-15,6.1,2,6.1,0,0,.9,true)
    put('jewel','#b05f30',x,34,z-14,2.7,3.9,2.8)
    glow(x,34,z-15,20,'#f7a038')
    // Smith's forge, bellows and the anvil under the moving tool head.
    const anvil=x+2.5,at=z+7
    shadow(brush,anvil,at,5)
    put('log',timber,anvil,1.5,at,2.2,4,2.2)
    put('box','#587896',anvil,4.1,at,4,1.8,6.8)
    put('box','#ff8832',anvil,5.1,at,1.1,.6,4,0,0,0,true)
    put('log','#32364e',x-9,1.7,z+6,4.1,4,4.1)
    put('jewel','#ff9c24',x-9,4.1,z+6,3.8,1.8,3.8,0,0,0,true)
    glow(x-9,5,z+6,18,'#ff701c')
    light(brush,x-9,z+6,16,'#ff9a5374')
  }
  function camp(x:number,z:number){
    const side=x<500?-1:1
    const fx=x+20*side,fz=z-12
    shadow(brush,fx,fz,8)
    light(brush,fx,fz,23,'#ff9444dc')
    for(let j=0;j<8;j++){
      const a=tau*j/8
      put('boulder','#6a5165',fx+Math.sin(a)*6,1,fz+Math.cos(a)*6,2.7,2.8,2.7,a)
    }
    for(let j=-1;j<=1;j++){
      put('jewel',j===0?'#fff391':'#ff872d',fx+j*2,4,fz,2.7,j===0?8:5,2.7,0,-j*.43,0,true)
      glow(fx+j*2,12+j*3,fz,2.35,'#ffbd46',2.6)
    }
    glow(fx,7,fz,20,'#ff8328')
    for(let j=0;j<3;j++){
      const a=j*.62+1.8
      cliff(x+Math.cos(a)*25*side,z-Math.sin(a)*25,4.5,3+j*2)
    }
  }
  for(const t of state.terrain){
    const {x,y:z}=t
    parts.owner(t.kind+'-'+x+'-'+z,x,z)
    if(t.kind==='shop')market(x,z)
    else if(t.kind==='camp')camp(x,z)
    else if(t.kind==='rock'){
      cliff(x-2,z+1,15,13+rand()*9)
      cliff(x+10,z+4,7,7)
      crystals(x+6,z+5,20+rand()*9)
    }else{
      put('log','#6c5350',x,1,z,3.5,2.5,3.5)
      trunk(t)
      tree(x,z-2,34+rand()*14,12+rand()*3)
      tree(x-9,z+4,17+rand()*9,7)
      tree(x+9,z+5,17+rand()*9,7.7)
      trunk()
      cliff(x,z+10,6,3)
    }
  }

  function groundcover(x:number,z:number,hue:string){
    const kind=vary(),turn=vary()*tau
    if(parts.wooded&&kind<.2)put('fern',hue,x,-.2,z,4.6+vary()*2.6,4.2+vary()*2,4.6+vary()*2.6,turn)
    else if(parts.wooded&&kind<.3){
      const petal=['#ffe27a','#f6f1ff','#c79bff','#ff9d86'][Math.floor(vary()*4)]
      for(let i=0;i<3;i++)put('bloom',petal,x+vary()*9-4.5,-.1,z+vary()*7-3.5,2.4+vary(),3.1+vary()*1.2,2.4+vary(),turn+i)
    }else for(let i=0;i<3;i++){
      const size=2.1+vary()*1.7
      put('tuft',hue,x+vary()*8-4,-.25,z+vary()*6-3,size*1.15,size*1.35,size*1.15,turn+i*2)
    }
  }
  parts.owner()
  // Shallow frost ferns, fallen chips and rim-lit drifts leave line of sight clear.
  for(let j=0;j<(quality==='Low'?675:quality==='Medium'?1120:1650);j++){
    const x=rand()*1000,z=rand()*1000,p={x,y:z}
    if(Math.abs(x-z)<40||!clearOfLanes(state.paths,x,z,32)
      ||state.terrain.some(t=>sq(t,p)<(t.kind==='camp'||t.kind==='shop'?30:15)**2)
      ||bases.some(b=>sq(b,p)<85**2))continue
    const stone=rand()<.4
    const hue=ice?(stone?choose('#657995','#8196ac','#9cbbd9'):choose(...b.plants,'#44798c')):stone?choose(...b.rock):choose(...b.plants)
    light(brush,x,z,6,'#04163294')
    if(detailed&&!stone&&!ice&&theme!=='neon'){
      groundcover(x,z,hue)
      for(let i=0;i<8;i++)rand()
      continue
    }
    for(let i=-1;i<=1;i++){
      if(stone)put('chip',hue,x+i*3.2,0,z+rand()*3,1.5+rand(),.7+rand()*2,1.4+rand(),rand()*tau)
      else put('spire',hue,x+i*2,1.7,z+rand()*3,1.7,3+rand()*4,1.7,rand(),-i*.66,.25)
    }
  }

  // Thickets fill the ground between the roads. They stay below the knee of a
  // hero and off every road, bank, camp and shop, so they hide no unit and
  // nobody expects them to block the way.
  if(detailed){
    const wild=terrainRandom(0x2b77),leafy=theme==='forest'||theme==='desert'
    const inks=parts.wooded?greens:theme==='desert'?['#b9b36a','#8f9a55','#cdb072']:[...b.trees]
    for(let j=0;j<230;j++){
      const cx=30+wild()*940,cz=30+wild()*940,count=3+Math.floor(wild()*4),ink=inks[Math.floor(wild()*inks.length)]
      for(let i=0;i<count;i++){
        const a=wild()*tau,far=i?5+wild()*9:0,x=cx+Math.cos(a)*far,z=cz+Math.sin(a)*far*.8
        const high=(i?4:6.5)+wild()*3.5,turn=wild()*tau,p={x,y:z}
        if(Math.abs(x-z)<54||x<14||z<14||x>986||z>986||!clearOfLanes(state.paths,x,z,45)
          ||state.terrain.some(t=>sq(t,p)<(t.kind==='camp'?40:t.kind==='shop'?48:12)**2)
          ||bases.some(q=>sq(q,p)<112**2)||state.units.some(u=>u.kind==='tower'&&sq(u,p)<50**2))continue
        light(brush,x,z,high*1.1,'#04163270')
        if(leafy)put('shrub',ink,x,-.4,z,high*.95,high*.88,high*.95,turn)
        else put('pine',ink,x,-.4,z,high*.5,high*1.35,high*.5,turn)
      }
    }
  }

  // Weathered kerbs and grass line both sides of a road. Nothing here is
  // taller than an ankle, and lane bends, plazas and the river stay open.
  if(detailed&&theme!=='neon')for(const path of state.paths)for(let i=1;i<path.length;i++){
    const a=path[i-1],c=path[i],length=Math.sqrt(sq(a,c)),dx=(c.x-a.x)/length,dz=(c.y-a.y)/length
    const turn=Math.atan2(-dz,dx)
    for(const side of [-1,1])for(let at=8;at<length-8;){
      const long=6+vary()*5
      const x=a.x+dx*(at+long*.5)-dz*side*29.4,z=a.y+dz*(at+long*.5)+dx*side*29.4,p={x,y:z}
      at+=long+.5
      if(Math.abs(x-z)<50||!clearOfLanes(state.paths,x,z,28.6)||bases.some(q=>sq(q,p)<92**2)
        ||state.units.some(u=>u.kind==='tower'&&sq(u,p)<39**2)||path.slice(1,-1).some(q=>sq(q,p)<34**2)
        ||state.terrain.some(t=>sq(t,p)<(t.kind==='camp'||t.kind==='shop'?31:13)**2))continue
      const roll=vary()
      if(roll<.74)put('brick',b.road[vary()<.5?1:2],x,.1+vary()*.4,z,long,2.3+vary()*.7,3.5+vary()*.6,turn+(vary()-.5)*.1,(vary()-.5)*.07)
      if(roll>.62&&!ice)put('tuft',b.plants[Math.floor(vary()*2)],x-dz*side*2.6,-.2,z+dx*side*2.6,2.2+vary()*1.4,2.4+vary()*1.7,2.2+vary()*1.4,vary()*tau)
    }
  }
  for(const [team,b] of bases.entries()){
    const side=team===0?1:-1
    for(let i=0;i<5;i++){
      const a=-Math.PI/8+i*Math.PI/8
      const x=b.x-72*Math.cos(a)*side,z=b.y+72*Math.sin(a)*side
      lantern(x,z,12+i%2*5,sigils[team])
      shadow(brush,x,z,5,10)
    }
  }
  for(let j=0;j<130;j++){
    const x=rand()*1000
    glow(x,2+rand()*6,x+rand()*74-37,1+rand()*3,b.spray,3)
  }

  for(let j=0;j<4;j++){
    for(let u=-54;u<1070;u+=11+rand()*12){
      const fore=j===2
      const at=(d:number)=>[j===1?1000+d:j===3?-d:u,j===0?-d:j===2?1000+d:u] as const
      // A ruin stands clear of the rock. The ledge in front of it is lower and
      // the ridge moves behind its rear wall.
      const open=detailed&&occupied(j,u)
      const [x,z]=at(9+rand()*4-(open?3:0))
      cliff(x,z,open?10+rand()*5:14+rand()*5,(fore?4+rand()*5:11+rand()*18)*(open?.45:1),true)
      const [tx,tz]=at(42+rand()*20+(open?26:0))
      const peak=(fore?10+rand()*10:20+rand()*16)*(open?.62:1)
      cliff(tx,tz,32+rand()*12,peak,true)
      if(rand()<.88&&!occupied(j,u))tree(tx,tz,fore?22+rand()*13:39+rand()*31,14+rand()*11,true,peak*.69)
      // Undergrowth softens the bare shelf between the cliff and the trees.
      if(parts.wooded)for(let i=0;i<2;i++){
        const [sx,sz]=at((open?72:19)+vary()*17),size=5+vary()*6,o=vary()*12-6
        const along=j===1||j===3
        put('shrub',choose1(greens),along?sx:sx+o,open?peak*.4:fore?3:8+vary()*7,along?sz+o:sz,size,size*.9,size,vary()*tau)
      }
      const [bx,bz]=at(97+rand()*27)
      tree(bx,bz,60+rand()*53,22+rand()*15,true,-16)
    }
  }
  const map=new THREE.CanvasTexture(canvas)
  map.colorSpace=THREE.SRGBColorSpace
  map.anisotropy=4
  function plane(w:number,y:number,material:THREE.MeshBasicMaterial){
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,w),material)
    mesh.rotation.x=-Math.PI/2
    mesh.position.set(500,y,500)
    group.add(mesh)
    return ()=>{mesh.geometry.dispose();material.dispose()}
  }
  const steps=quality==='Low'?96:quality==='Medium'?128:192
  const bed=new THREE.PlaneGeometry(1024,1024,steps,steps).rotateX(-Math.PI/2)
  const vertices=bed.getAttribute('position')
  for(let i=0;i<vertices.count;i++)vertices.setY(i,elevation(vertices.getX(i)+500,vertices.getZ(i)+500,state.spec)-.42)
  bed.computeVertexNormals()
  const water=channelMaterial(state,map,quality,seed)
  const land=new THREE.Mesh(bed,water.mat)
  land.receiveShadow=true
  land.position.set(500,0,500);group.add(land)
  const abyss=plane(4200,state.spec.sculpt?-40:-16,new THREE.MeshBasicMaterial({color:b.abyss}))
  const kit=build(quality!=='Low')
  const crop=groundWindow(bed,!!state.spec.sculpt)
  let area:TerrainWindow|undefined
  scene.add(group)
  return {
    water,
    viewport:(x:number,z:number,width:number,height:number)=>{
      const next=terrainWindow(area,x,z,width,height)
      if(next!==area){area=next;crop(next)}
    },
    animate:(time:number,gust:number,terrain:ArenaState['terrain'],view?:ArenaState)=>{
      const conditions=water.animate(time,view)
      kit.animate(time,gust,terrain,area);life.animate(time,gust,view)
      people.animate(state.tick*.1,conditions.day)
      passes?.animate(time)
    },
    dispose:()=>{
      group.removeFromParent()
      bed.dispose();water.dispose();life.dispose();people.dispose();abyss();map.dispose()
      passes?.dispose()
      kit.dispose()
      group.clear()
    }
  }
}
