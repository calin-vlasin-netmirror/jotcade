import * as T from 'three'
import type {ArenaSpec} from '../types'

// Every tree consumes one instance, including its branches, fruit and foliage.
// Positions use a 3:1 height-to-radius aspect while authoring, normalized below.
// The shared wind and felling transforms apply to the complete silhouette.
type V=[number,number,number]
const tau=2*Math.PI
const radial=(a:number,r:number,y:number):V=>[Math.cos(a)*r,y,Math.sin(a)*r]

// Swept boughs with raised spines, drooping side shoots and a shorter snow
// shelf. All surfaces are opaque, including the jagged outer silhouette.
// Keep this as one geometry so it shares the existing wind, shadows and
// felling transform. The far ring and mobile tiers use the lighter fir.
const snow=[0x172c44,0x123e55,0x1a6268,0x368378,0x74a8c3,0xa6cee6,0xcde9f8,0xf1fbff]
export const pineInk=[0x0d231c,0x12362a,0x1b4a32,0x27603a,0x2f6b3c,0x467f41,0x5c9148,0x86a955]
export function snowFir(inks=snow){
  const positions:number[]=[],colors:number[]=[]
  const palette=inks.map(c=>new T.Color(c))
  function face(a:V,b:V,c:V,i:number,j=i,k=i){
    positions.push(...a,...b,...c)
    for(const index of [i,j,k])colors.push(...palette[index].toArray())
  }
  for(let layer=0;layer<5;layer++){
    const n=9-layer,da=tau/n
    const y=.095+.158*layer
    const root:V=[0,layer===4?1:y+.30,0]
    for(let i=0;i<n;i++){
      const a=da*i+layer*2.4
      const radius=(1-layer*.16)*(.94+.09*Math.sin(i*12.8+layer*8))
      const h=y+.04*Math.sin(i*4.7+layer*.68)
      const at=(across:number,r:number,rise:number)=>radial(a+across*da,radius*r,h+rise)
      const tip=at(0,1,0),crest=at(0,.51,layer===4?.148:.194),snow=at(0,.9,.062)
      const left=at(-.55,.56,.085),right=at(.55,.56,.085)
      const l=at(-.43,.5,.14),r=at(.43,.5,.14)
      face(root,r,crest,7,4,6);face(root,crest,l,7,6,4)
      face(crest,r,snow,7,5,6);face(crest,snow,l,6,7,5)
      face(l,snow,left,4,5,2);face(r,right,snow,4,2,5)
      face(snow,tip,left,5,2,1);face(snow,right,tip,5,1,3)
      face(left,tip,right,0,1,0)
      // Keep the inner rim continuous even where neighbouring boughs
      // droop at different angles.
      const seam=(s:number)=>radial(a+s*da*.5,(1-layer*.16)*.46,y+.045)
      const base=seam(-1),next=seam(1)
      face(root,next,base,4,1,0)
      for(const s of [-1,1]){
        const point=at(.32*s,.82,.018)
        const upper=at(.31*s,.70,.09)
        const edge=s===1?right:left
        if(s===1){
          face(upper,edge,point,4,1,2)
          face(upper,point,snow,5,2,4)
          face(upper,snow,r,6,5,5)
        }else{
          face(upper,point,edge,4,3,1)
          face(upper,snow,point,4,5,2)
          face(upper,l,snow,6,5,5)
        }
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  return g
}

export function treeModel(theme:Exclude<ArenaSpec['theme'],'ice'>,far:boolean,detailed=false){
  const close=detailed&&!far
  const vertices:number[]=[],colors:number[]=[]
  const ink=new T.Color()
  function vertex(p:V,c:number){
    vertices.push(p[0],p[1]/3,p[2])
    ink.setHex(c)
    colors.push(ink.r,ink.g,ink.b)
  }
  function facet(a:V,b:V,c:V,col:number){
    vertex(a,col);vertex(b,col);vertex(c,col)
  }
  const jewel=new T.OctahedronGeometry(1)
  const crown=new T.IcosahedronGeometry(1)
  const cube=new T.BoxGeometry().toNonIndexed()
  function cluster(p:V,w:number,h:number,shade:number,light:number,shape:T.BufferGeometry=crown){
    const a=shape.getAttribute('position')
    for(let i=0;i<a.count;i++){
      vertex([p[0]+a.getX(i)*w,p[1]+a.getY(i)*h,p[2]+a.getZ(i)*w],a.getY(i)>.05?light:shade)
    }
  }
  function stem(a:V,b:V,width:number,tip:number,shade:number,light=shade){
    const direction=new T.Vector3(...b).sub(new T.Vector3(...a)).normalize()
    const axis=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),direction)
    function rim(turn:number,r:number,origin:V):V{
      const q=new T.Vector3(...radial(turn,r,0)).applyQuaternion(axis)
      return [q.x+origin[0],q.y+origin[1],q.z+origin[2]]
    }
    const sides=far?4:6
    for(let i=0;i<sides;i++){
      const start=tau*i/sides,end=tau*(i+1)/sides
      const u=rim(start,width,a),v=rim(end,width,a),s=rim(start,tip,b),t=rim(end,tip,b)
      facet(u,s,v,shade)
      if(tip)facet(v,s,t,light)
    }
  }
  const root:V=[0,-.16,0]
  if(theme==='forest'){
    stem(root,[0,2.1,0],.27,.105,0x4c3026,0x996143)
    const branches=far?3:6
    for(let i=0;i<branches;i++){
      const a=i*tau/branches
      const y=1.45+.46*(i%2)
      const p=radial(a,.56,y)
      if(!far)stem([0,y-.72,0],p,.11,.05,0x563636)
      cluster(p,.58,.58,i%2?0x266533:0x105138,i%2?0x9cd446:0x62be4d,far?jewel:crown)
      if(!far){
        cluster(radial(a+.16,.77,y+.34),.29,.27,0x49a345,0xc9f46d)
        cluster(radial(a,.83,y-.26),.085,.135,0xff6e35,0xffff6d,jewel)
      }
      if(close){
        // Bright outlying buds break up the silhouette of the rounded crown.
        cluster(radial(a-.31,.95,y+.08),.26,.27,0x236b3d,0x8aca45,jewel)
        cluster(radial(a+.26,1.08,y-.07),.1,.16,0xd75820,0xffd94c,jewel)
        stem([0,.44,0],radial(a,.53,.02),.12,.04,0x4a2e26,0x815133)
      }
    }
    cluster([0,2.28,0],.82,.82,0x408337,0xb3db4a)
  }else if(theme==='desert'){
    const top:V=[.16,2.35,0]
    stem(root,top,.2,.1,0xac5026,0xd99d41)
    if(!far)for(let i=0;i<5;i++)cluster([i*.03,.2+i*.42,0],.22-.016*i,.19,0x6d3b27,0xdea353,jewel)
    const leaves=far?6:11
    for(let i=0;i<leaves;i++){
      const a=i*tau/leaves
      const y=i%2?2.28:2.9
      const p=radial(a,.67,y)
      const end=radial(a,i%2?1.31:1.13,y-.61)
      for(const side of [-1,1]){
        const l=radial(a+side*.38,.64,y-.13)
        const c=side===1?0x98d74e:0x33a164
        // Both sides visible as each frond droops over the crown.
        facet(top,p,l,c);facet(l,p,top,c)
        facet(end,l,p,c);facet(p,l,end,c)
        if(close){
          for(let j=0;j<4;j++){
            const u=j*.16
            const joint=radial(a,.51+u,y-u*.7)
            const next=radial(a,.66+u,y-u*.9-.04)
            const tip=radial(a+side*(.37-u*.21),.72+u,y-u*.94-.35)
            facet(joint,tip,next,c);facet(next,tip,joint,c)
          }
        }
      }
      if(!far&&i%2)cluster(radial(a,.23,2.15),.14,.22,0xb93f21,0xff9840,jewel)
    }
  }else if(theme==='volcanic'){
    stem(root,[0,2.75,0],.34,.03,0x2a202d,0x633446)
    for(let i=0;i<(far?3:6);i++){
      const a=tau*i/5+.24
      const y=.34+i*.29
      const p=radial(a,.77,y+.47)
      const end=radial(a,.97,y+1.07)
      stem([0,y,0],p,.17,.12,0x45263c,0x88453b)
      stem(p,end,.13,.01,0x592638,0xe04a2a)
      cluster(end,.13,.39,0xff4c1a,0xffee4e,jewel)
      if(!far){
        stem(p,radial(a+.36,1.09,y+.69),.09,0,0xf26028)
        cluster(radial(a,.2,y),.076,.27,0xf83216,0xffb127,jewel)
      }
      if(close){
        const stub=radial(a-.32,.85,y+.8)
        stem(p,stub,.08,.025,0x382235,0xd84e25)
        cluster(stub,.1,.21,0xe12712,0xffc821,jewel)
        stem([0,.31,0],radial(a,.76,-.07),.21,.01,0x2a1e2a,0x91362c)
      }
    }
    cluster([0,2.66,0],.19,.42,0xff5210,0xffe85f,jewel)
  }else{
    stem(root,[0,2,0],.23,.11,0x392471,0x50c8f9)
    for(let i=0;i<(far?3:5);i++){
      const a=i*tau/5
      const y=.57+i*.24
      const p=radial(a,.79,y+.36)
      stem([0,y,0],p,.07,.045,0x38b6ff,0xff66fc)
      cluster(p,.43,.43,0x392886,0xc8ffff,cube)
      if(!far)cluster(radial(a,.79,y+.86),.09,.23,0xff53c5,0x66ffff,jewel)
      if(close){
        const tip=radial(a+.27,1.10,y+.8)
        stem(p,tip,.048,.031,0x47f9ff)
        cluster(tip,.19,.19,0x652baf,0xff8ad7,cube)
        cluster(radial(a,.78,y+.14),.5,.055,0x4231a2,0x66ffeb,cube)
      }
    }
    cluster([0,2.2,0],.47,.81,0x955bff,0xccffff,jewel)
  }
  jewel.dispose();crown.dispose();cube.dispose()
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  return g
}
