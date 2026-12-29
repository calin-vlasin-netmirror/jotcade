import type {ArenaSpec} from '../types'
import type {terrainKit} from './terrainKit'
import {biomes,crossings} from './biomes'
import {sigils,light,shadow,terrainRandom} from './terrainGround'
import type {Point} from '../types'

type Kit=ReturnType<typeof terrainKit>
// Low bank clusters share the landscape's existing batches. Their own seed
// keeps the editable map and tree layouts identical when quality changes.
function shore({put,glow}:Kit,spec:ArenaSpec,brush:CanvasRenderingContext2D,paths:Point[][]){
  const spans=crossings(paths),rand=terrainRandom(78314)
  const b=biomes[spec.theme],snow=spec.theme==='ice',lava=spec.theme==='volcanic'
  const tech=spec.theme==='neon',foliage=spec.theme==='forest'||spec.theme==='desert'
  for(const bank of [-1,1])for(let at=46;at<952;at+=12+rand()*25){
    if(spans.some(t=>Math.abs(t-at)<47))continue
    const edge=bank*(19+rand()*5)
    const x=at+edge,z=at-edge
    const r=3+rand()*5
    light(brush,x,z,r*1.6,b.abyss+'bb')
    const rock=rand()<.79
    if(rock){
      const angle=-Math.PI/4+.46*Math.sin(at),pitch=Math.cos(edge)*.26
      const cap=snow&&r>5?'#bbdeef':b.rock[1]
      put('chip',b.rock[0],x,.2,z,r*1.3,r*.66,r*.78,angle,pitch)
      put('chip',cap,x,.2+r*.34,z,r*1.17,r*.5,r*.71,angle,pitch)
      put('chip',b.rock[1],x+r,0,z+r,r*.7,r*.37,r*.34,angle+.34)
    }
    const h=3+rand()*4
    for(let j=-1;j<=1;j++){
      const along=(rock?-r:0)+j*1.9
      const px=x+along+bank*2,pz=z+along-bank*2
      const size=h*(j?.48+rand()*.4:1)
      if(foliage){
        put('spire',b.plants[j+1],px,size*.42,pz,1.7,size,1.3,-Math.PI/4,-.48*j)
      }else{
        put('jewel',snow?(j?'#6ba8cd':'#bdf8ff'):b.crystals[j+1],px,size*.32,pz,
          1.65,size*.77,1.3,-Math.PI/4,-.4*j)
        if(!j&&(lava||tech)){
          glow(px,size*.86,pz,11,b.spray)
          light(brush,px,pz,16,b.spray+'94')
        }
      }
    }
  }
}

// Buildings occupy the cliffs outside the play area. The accessible streets
// retain their original clearance for the same camera and navigation grid.
export function settlement(kit:Kit,spec:ArenaSpec,brush:CanvasRenderingContext2D,paths:Point[][],detailed=false){
  const {put,glow}=kit
  if(detailed)shore(kit,spec,brush,paths)
  const {art,theme}=spec
  const district=art?.settlement??(theme==='forest'?'village':theme==='desert'?'ruins':theme==='ice'?'citadel':'outpost')
  const tech=theme==='neon'||art?.style==='scifi'||art?.style==='cyberpunk'
  const snow=theme==='ice'||spec.weather==='snow'
  const b=biomes[theme]
  const slate=b.road[0],brick=b.rock[1],mortar=tech?'#9eadd5':'#cda364'
  const windows=tech?(art?.palette??b.spray):'#ffd98a'
  const crown=snow?'#d9f1ff':b.road[2]
  // Coursed masonry for everything built of stone. Timber, metal and glowing
  // panes stay in the plain box batch.
  const wall=detailed&&!tech?'brick':'box'

  // River piers mark the edge of each destructible span. Gold runes along the
  // two narrow dry shoulders are still visible when the deck has collapsed.
  if(art?.bridges)for(const t of crossings(paths)){
    if(t<0)continue
    for(const side of [-1,1])for(const lead of [-1,1]){
      const x=t+side*20+lead*18,z=t+side*20-lead*18
      shadow(brush,x,z,4,8)
      put('box',slate,x,2,z,6,6,6,Math.PI/4)
      put('box',mortar,x,5,z,6.5,1.3,6.5,Math.PI/4)
      put('jewel',windows,x,8,z,2.2,3.3,2.2,0,0,0,true)
      glow(x,8,z,15,windows)
      light(brush,x,z,18,windows+'7c')
      if(detailed){
        // Keep the destructible deck free. Piers and coping stones line
        // the outer edges of the surviving shoulders along both banks.
        const angle=Math.PI/4
        put(wall,brick,x,.5,z,9,3,9,angle)
        put(wall,slate,x,11,z,5.7,1,5.7,angle)
        put('spire',crown,x,13,z,3.6,4,3.6,angle)
        for(const sign of [-1,1]){
          put('log',mortar,x+2.3*sign,8,z,.48,5.3,.48)
          put('log',mortar,x,8,z+2.3*sign,.48,5.3,.48)
        }
        for(const k of [3,9,14]){
          const px=t+side*21+lead*k,pz=t+side*21-lead*k
          const high=k===3?1.8:k===9?2.6:3.2
          put(wall,slate,px,high*.5,pz,7.8,high+1.24,4,angle)
          put(wall,crown,px,high+.5,pz,7.8,1,4.3,angle)
        }
      }
    }
    brush.save()
    brush.translate(t,t);brush.rotate(Math.PI*.25)
    for(const k of [-1,1]){
      brush.fillStyle=slate;brush.fillRect(16*k-3,-28,6,56)
      brush.strokeStyle=mortar;brush.lineWidth=1;brush.strokeRect(16*k-3,-28,6,56)
      for(let i=-2;i<=2;i++){
        brush.fillStyle=windows;brush.fillRect(16*k-1.1,i*11-1.1,2.2,2.2)
      }
    }
    brush.restore()
  }

  function at(edge:number,along:number,depth:number){
    const x=edge===1?1000+depth:edge===3?-depth:along
    const z=edge===0?-depth:edge===2?1000+depth:along
    return {x,z}
  }
  // An abandoned temple: a buttressed terrace, a broken arcade, one standing
  // arch and ivy. Heights follow the camera, lower on the near edge so that no
  // stone can lean over walkable ground.
  function temple(edge:number,origin:number){
    const vary=terrainRandom(9127+edge*331+Math.round(origin))
    const turn=edge*Math.PI*.5,low=edge===2
    const lift=low?.4:edge===0?1.12:.92
    const pale=b.rock[1],stones=[pale,crown,b.road[1]]
    const pick=()=>stones[Math.floor(vary()*3)]
    const stone=(along:number,depth:number,y:number,w:number,h:number,d:number,ink=pick(),lean=0,spin=0)=>{
      const p=at(edge,origin+along,depth)
      put('brick',ink,p.x,y,p.z,w,h,d,turn+spin,lean)
    }
    const ivy=(along:number,depth:number,y:number,size:number)=>{
      const p=at(edge,origin+along,depth)
      put(spec.theme==='forest'?'shrub':'tuft',spec.theme==='forest'?'#e9f7c8':b.plants[1],p.x,y,p.z,size,size*.82,size,vary()*6)
    }
    const deck=low?9:15*lift
    stone(0,27,deck*.5-2,132,deck+4,30,b.road[1])
    stone(0,12.6,deck+.4,134,1.8,3.4,crown)
    for(let i=-3;i<=3;i++){
      stone(i*21,11,deck*.42-2,5.4,deck*.84+4,5.4,pale)
      stone(i*21,11,deck*.86,6.4,1.4,6.4,crown)
      if(vary()<.6)ivy(i*21+4+vary()*8,10.5,deck*(.35+vary()*.5),3.4+vary()*2.6)
    }
    // Rear wall, collapsing in uneven courses towards both ends.
    for(let i=-6;i<=6;i++){
      const h=lift*(33-Math.abs(i)*2.5+vary()*9)*(Math.abs(i)<2?1.12:1)
      stone(i*9.6,38,deck+h*.5,9.7,h,6.5,i%2?pale:b.road[1])
      stone(i*9.6+vary()*3-1.5,38,deck+h+.7,6+vary()*3,1.9,7.2,crown,(vary()-.5)*.1)
      if(vary()<.45)ivy(i*9.6,35,deck+h*(.3+vary()*.6),4+vary()*4)
    }
    // The arcade: fluted columns, some of them snapped, with surviving lintels.
    const heights:number[]=[]
    for(let i=-3;i<=3;i++){
      const whole=vary()<.62,h=lift*(whole?25:7+vary()*10),p=at(edge,origin+i*16.5,19)
      heights.push(whole?h:0)
      stone(i*16.5,19,deck+1.2,7.4,2.4,7.4,crown)
      put('drum',pale,p.x,deck+2+h*.5,p.z,2.5,h,2.5,turn,whole?0:(vary()-.5)*.09)
      if(whole)stone(i*16.5,19,deck+h+2.6,6.8,2.2,6.8,crown)
      else{
        const q=at(edge,origin+i*16.5+5+vary()*5,17)
        put('drum',pale,q.x,deck+2.3,q.z,2.4,7+vary()*4,2.4,turn+vary()*3,Math.PI/2)
      }
    }
    for(let i=0;i<6;i++)if(heights[i]&&heights[i+1])stone((i-2.5)*16.5,19,deck+heights[i]+5,18.5,3,5.6,b.road[1],0)
    // Standing arch with a lit recess behind the centre of the arcade.
    const r=9.5*Math.min(1,lift),base=deck+lift*13
    for(let i=0;i<=8;i++){
      const a=Math.PI*i/8
      stone(Math.cos(a)*r,34.2,base+Math.sin(a)*r,4.6,4.1,4.4,i%2?crown:pale,edge===0||edge===3?a:-a)
    }
    for(const side of [-1,1])stone(side*r,34.2,deck+(base-deck)*.5,4.6,base-deck,4.4,pale)
    const door=at(edge,origin,34.6)
    put('box',windows,door.x,deck+(base-deck)*.56,door.z,r*1.35,base-deck+r*.7,1.4,turn,0,0,true)
    glow(door.x,deck+lift*13,door.z,low?16:30,windows)
    light(brush,Math.max(0,Math.min(1000,door.x)),Math.max(0,Math.min(1000,door.z)),62,windows+'63')
    // Fallen blocks at the foot of the terrace, outside the playable square.
    for(let i=0;i<9;i++)stone((vary()-.5)*124,5+vary()*3,1,3+vary()*3,2.6+vary()*2,3+vary()*2,pick(),vary()*.5,vary()*3)
    // Braziers share the colour of the faction that holds this side.
    const flame=sigils[edge===3||edge===2?0:1]
    for(const side of [-1,1]){
      const p=at(edge,origin+side*52,15)
      stone(side*52,15,deck+2.4,5,4.8,5,crown)
      put('jewel',flame,p.x,deck+7.4,p.z,2.1,4,2.1,0,0,0,true)
      glow(p.x,deck+7.6,p.z,15,flame)
    }
  }
  function cluster(edge:number,origin:number){
    if(wall==='brick'&&district==='ruins')return temple(edge,origin)
    const team=edge===3||edge===2?0:1
    const banner=team?'#a6374d':'#1c5792'
    const accent=sigils[team]
    const scale=edge===2?.42:edge===0?1.1:.88
    // Every projected peak on the camera-facing edge remains outside walkable space.
    const stone=team&&theme==='ice'?'#936175':brick
    const hut=district==='village',ruin=district==='ruins',camp=district==='outpost'
    const span=camp?1:2
    for(let i=-span;i<=span;i++){
      const focus=i===0
      const {x,z}=at(edge,origin+i*26,focus?25:22)
      const w=focus?16:hut?11.5:10
      const height=scale*(hut?30:ruin?28:camp?36:focus?52:41)
      const level=height*(ruin?1+.48*Math.sin(i+edge):1)
      const a=edge*Math.PI*.5
      put(wall,slate,x,6,z,30,32,29,a)
      put(wall,stone,x,level*.5,z,w*1.8,level,w*1.71,a)
      put(wall,slate,x,level*.4,z,w*1.91,3,w*1.82,a)
      put('box',mortar,x,level-3,z,w*1.97,1.4,w*1.95,a)
      put(wall,crown,x,level,z,w*2,4,w*2,a)
      // Draw the facade in the same local frame on all four cliffs. These
      // ornaments share the wood and stone batches with the original walls.
      if(detailed){
        const front=(focus?25:22)-w*.87
        const trim=at(edge,origin+i*26,front)
        put('box',slate,trim.x,level*.49,trim.z,w*1.77,1.8,3.5,a)
        put('box',mortar,trim.x,level*.51,trim.z,w*1.78,1.3,3.2,a)
        if(focus&&!ruin){
          // The gatehouse doorway and its hanging faction banners.
          put('box',slate,trim.x,level*.21,trim.z,w*.5,level*.42,3,a)
          put('box',tech?accent:mortar,trim.x,level*.39,trim.z,w*.63,2.1,4.2,a)
          for(const sign of [-1,1]){
            const post=at(edge,origin+sign*w*.55,front)
            put('box',banner,post.x,level*.31,post.z,w*.24,level*.34,2.4,a)
            put('jewel',accent,post.x,level*.32,post.z,1.45,3.3,1.45,a)
          }
        }
      }
      if(ruin){
        for(const sign of [-1,1]){
          const q=at(edge,origin+i*26+sign*7,16)
          const size=(i+sign)%2?5:11
          put('box',slate,q.x,level+size*.5,q.z,6,size,6,a,.12*sign)
          put('box',crown,q.x,level+size,q.z,6.8,1.5,6.8)
        }
        continue
      }
      if(tech){
        put('box',slate,x,level+3,z,w*1.5,6,w*1.5,a)
        put('box',art?.palette??accent,x,level+6,z,w*1.6,1.1,w*1.6,a,0,0,true)
        put('jewel',accent,x,level+13,z,4,8,4)
      }else if(camp&&!focus){
        for(const sign of [-1,1]){
          const q=at(edge,origin+i*26+sign*6,21)
          put('log','#583942',q.x,level+6,q.z,1.9,13,1.9,a)
          put('spire',mortar,q.x,level+14,q.z,2.1,5,2.1)
        }
      }else{
        const roof=(hut?12:focus?33:20)*scale
        const radius=w*1.53
        // Four-sided steep roof spans a square foundation.
        put('roof',banner,x,level+roof*.5,z,radius,roof,radius,a+Math.PI*.25)
        if(snow)put('roof',crown,x,level+roof*.7,z,radius*.76,roof*.74,radius*.76,a+Math.PI*.25)
        if(hut){
          const chimney=at(edge,origin+i*26+5,(focus?25:22)+2)
          put('box',slate,chimney.x,level+roof*.56,chimney.z,4,roof+3,4)
          put('box',crown,chimney.x,level+roof+2,chimney.z,5,.91,5)
          put('box',windows,chimney.x,level+roof+2.6,chimney.z,2.8,.32,2.8,a,0,0,true)
        }else{
          for(const sign of [-1,1]){
            const cap=at(edge,origin+i*26+sign*w*.77,(focus?25:22)-w*.8)
            put('log',slate,cap.x,level+3,cap.z,2.05,6,2.05)
            put('spire',crown,cap.x,level+8,cap.z,2.71,7,2.71)
          }
        }
        put('log',mortar,x,level+roof+3,z,.78,10,.78)
        put('jewel',accent,x,level+roof+8,z,1.8,2.8,1.8,0,0,0,true)
      }
      for(let j=-1;j<=1;j++){
        const q=at(edge,origin+i*26+j*w*.46,(focus?25:22)-w*.87)
        put('box',slate,q.x,level*.68,q.z,4.4,level*.33,1.6,a)
        put('box',windows,q.x,level*.67,q.z,2.5,level*.24,2.1,a,0,0,true)
        put('box',mortar,q.x,level*.68,q.z,3,1,2.3,a)
        if(detailed&&level>20){
          put('box',slate,q.x,level*.67,q.z,.45,level*.26,2.38,a)
          if(focus)put('box',crown,q.x,level*.83,q.z,5,1.5,3.5,a)
        }
        glow(q.x,level*.7,q.z,12,windows)
        if(!j)light(brush,Math.max(0,Math.min(1000,x)),Math.max(0,Math.min(1000,z)),55,windows+'73')
      }
      if(!hut&&!camp){
        for(const sign of [-1,1]){
          const q=at(edge,origin+i*26+sign*w*.8,(focus?25:22)-w*.81)
          put('log',slate,q.x,level*.5,q.z,w*.25,level+5,w*.25)
          put('spire',banner,q.x,level+5,q.z,w*.34,7,w*.34)
          put('jewel',crown,q.x,level+9,q.z,1.5,2,1.5)
        }
      }
    }
  }
  for(let edge=0;edge<4;edge++){
    const keep=edge===0||edge===3?906:94
    cluster(edge,keep)
    if(district==='village'||district==='ruins')cluster(edge,500)
  }
  return (edge:number,u:number)=>{
    const keep=edge===0||edge===3?906:94
    return Math.abs(u-keep)<(district==='outpost'?49:74)||
      (district==='village'||district==='ruins')&&Math.abs(u-500)<74
  }
}
