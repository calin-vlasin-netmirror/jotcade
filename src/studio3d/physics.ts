import type {StudioScene,SceneNode} from './scene'

const dt=1/60
// Scene objects collide with other scene objects in their parent's local space.
// They cannot change player inputs, scores or competitive replay results.
export function surfaceHeight(n:SceneNode,x:number,z:number){
  const a=n.ry*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
  const u=((x-n.x)*c-(z-n.z)*s)/n.w+.5,v=((z-n.z)*c+(x-n.x)*s)/n.d+.5
  if(u<0||v<0||u>1||v>1)return -Infinity
  if(!n.heights)return n.y+n.h
  const col=Math.min(7,Math.floor(u*8)),row=Math.min(7,Math.floor(v*8))
  const i=col+row*9,dx=u*8-col,dz=v*8-row,h=n.heights
  return n.y+n.h*(dx+dz<=1?(1-dx-dz)*h[i]+dx*h[i+1]+dz*h[i+9]:(1-dz)*h[i+1]+(1-dx)*h[i+9]+(dx+dz-1)*h[i+10])
}
export function createPhysics(scene:StudioScene){
  const items=scene.nodes.filter(n=>n.body!=='none'&&!n.hidden)
  const dynamic=items.filter(n=>n.body==='dynamic')
  const positions=new Map(dynamic.map(n=>[n.id,{x:n.x,y:n.y,z:n.z,vy:0,contact:''}]))
  let tick=0
  const pairs=dynamic.map((node,i)=>({
    node,p:positions.get(node.id)!,fixed:items.filter(m=>m.parent===node.parent&&m.body!=='dynamic'),
    others:dynamic.slice(i+1).filter(m=>m.parent===node.parent)
  }))
  function step(){
    tick++
    for(const {node,p,fixed} of pairs){
      const prev=p.y
      p.vy=Math.max(-60,p.vy-9.81*dt)
      p.y+=p.vy*dt
      let floor=0,contact=''
      for(const b of fixed){
        const t=tick*dt*b.speed,shift=Math.sin(t)*b.range
        const x=p.x-(b.motion==='patrol'?shift:0),lift=b.motion==='float'?shift:0
        const height=surfaceHeight(b,x,p.z)+lift
        if(height===-Infinity)continue
        if(b.body==='sensor'){
          if(p.y<=height && p.y+node.h>=b.y+lift){
            contact=b.id
            if(p.contact!==contact){
              if(b.trigger==='reset'){p.y=node.y;p.vy=0}
              else if(b.trigger==='stop')p.vy=0
              else p.vy=Math.max(3,b.range)
            }
            if(b.trigger==='stop')floor=Math.max(floor,height)
          }
        }else if(prev>=height-.05||b.kind==='terrain')floor=Math.max(floor,height)
      }
      p.contact=contact
      if(p.y<=floor){
        p.y=floor
        p.vy=p.vy<-.25?-p.vy*node.bounce:Math.max(p.vy,0)
      }
    }
    for(const {node,p,others} of pairs)for(const other of others){
      const q=positions.get(other.id)!
      if(Math.abs(p.x-q.x)>=(node.w+other.w)/2||Math.abs(p.z-q.z)>=(node.d+other.d)/2)continue
      const [top,low,a,b]=p.y>q.y?[p,q,node,other] as const:[q,p,other,node] as const
      if(top.y>=low.y+b.h)continue
      top.y=low.y+b.h
      if(top.vy<low.vy){
        const impulse=(low.vy-top.vy)*(1+Math.min(a.bounce,b.bounce))/(1/a.mass+1/b.mass)
        top.vy+=impulse/a.mass
        low.vy-=impulse/b.mass
      }
    }
  }
  return (seconds:number)=>{
    const target=Number.isFinite(seconds)?Math.max(0,Math.floor(seconds*60)):tick
    if(target<tick){
      tick=0
      for(const {p,node} of pairs){p.y=node.y;p.vy=0;p.contact=''}
    }
    // Bound catch-up work on resume and during timeline seeks.
    if(target-tick>120)tick=target-120
    while(tick<target)step()
    return positions
  }
}
