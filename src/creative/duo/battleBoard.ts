import {BASE_HP,homes,moveGroup,squads,teamTint,towers,type Position} from './skirmish'
import type {DuoFrame} from './protocol'

export function battleBoard(canvas:HTMLCanvasElement,mine:number,group:()=>number,send:(s:string)=>void){
  const ctx=canvas.getContext('2d')!
  canvas.width=1440;canvas.height=810
  ctx.scale(1.5,1.5)
  const backdrop=ctx.createRadialGradient(480,270,5,480,270,540)
  backdrop.addColorStop(0,'#213453');backdrop.addColorStop(1,'#0a1229')
  ctx.textAlign='center'
  ctx.lineCap='round'
  const tint=(side:number)=>teamTint[side]??'#adbde5'
  function line(a:Position,b:Position,color:string,width=2){
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y)
    ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke()
  }
  function disk(p:Position,r:number,color:string,edge?:string){
    ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2)
    ctx.fillStyle=color;ctx.fill()
    if(edge){ctx.strokeStyle=edge;ctx.lineWidth=2;ctx.stroke()}
  }
  function polygon(p:Position,n:number,r:number,phase:number,color:string,edge:string){
    ctx.beginPath()
    for(let i=0;i<n;i++){
      const a=phase+Math.PI*2*i/n
      ctx.lineTo(p.x+r*Math.cos(a),p.y+r*Math.sin(a))
    }
    ctx.closePath();ctx.fillStyle=color;ctx.fill()
    ctx.strokeStyle=edge;ctx.lineWidth=2.2;ctx.stroke()
  }
  function label(p:Position,dy:number,text:string,color:string){
    ctx.fillStyle=color;ctx.font='bold 16px system-ui';ctx.fillText(text,p.x,p.y+dy)
  }
  function bar(p:Position,dy:number,w:number,f:number,color:string){
    const x=p.x-w/2,y=p.y+dy
    ctx.fillStyle='#0a1126';ctx.fillRect(x-1,y-1,w+2,7)
    ctx.fillStyle=color;ctx.fillRect(x,y,Math.ceil(w*f),5)
  }
  let running=false
  function tap(e:PointerEvent){
    if(!running||e.button!==0)return
    const r=canvas.getBoundingClientRect()
    send(String(moveGroup(group(),(e.clientX-r.left)*960/r.width,(e.clientY-r.top)*540/r.height)))
    canvas.focus({preventScroll:true})
  }
  canvas.addEventListener('pointerdown',tap)
  return {
    dispose(){canvas.removeEventListener('pointerdown',tap)},
    button(key:string,down:boolean){if(running&&down)send(key)},
    active(value:boolean){running=value},mute(_value:boolean){},
    draw({frame:s}:DuoFrame){
      if(!('armies'in s))return
      canvas.dataset.tick=String(s.tick)
      ctx.fillStyle=backdrop;ctx.fillRect(0,0,960,540)
      for(let x=0;x<=960;x+=40)line({x,y:0},{x,y:540},'#6382ae29',1)
      for(let y=30;y<=540;y+=40)line({x:0,y},{x:960,y},'#6382ae29',1)
      ctx.setLineDash([8,8]);line({x:480,y:0},{x:480,y:540},'#c3ceff44');ctx.setLineDash([])
      towers.forEach((p,i)=>{
        const owner=s.pylons[i],color=tint(owner)
        disk(p,64,color+'13',color+'6c')
        polygon(p,6,30,s.tick/170,'#111c38',color)
        polygon(p,4,12,0,color,'#ffffffaa')
        label(p,-76,owner===-1?'POWER':'P'+(owner+1)+' +3/s',color)
      })
      homes.forEach((p,side)=>{
        const army=s.armies[side],color=tint(side)
        disk(p,170,color+'0b',color+'44')
        polygon(p,6,43,0,'#0e1932',color)
        polygon(p,6,30,Math.PI/6,color+'50',color)
        disk(p,12,color)
        label(p,-67,side===mine?'YOUR HQ':'RIVAL HQ',color)
        bar(p,-55,92,army.hp/BASE_HP,color)
        label(p,69,army.hp+' HP','#f8fcff')
      })
      s.armies[mine].targets.forEach((p,type)=>{
        if(group()&&type!==group()-1)return
        disk(p,15+Math.sin(s.tick/4)*2,'#ffffff15',tint(mine))
        line({x:p.x-6,y:p.y},{x:p.x+6,y:p.y},tint(mine))
        line({x:p.x,y:p.y-6},{x:p.x,y:p.y+6},tint(mine))
      })
      for(const u of s.units){
        const color=tint(u.side),size=[11,13,16][u.type]
        if(u.side===mine&&(!group()||group()===u.type+1))disk(u,size+4,color+'25',color+'66')
        polygon(u,3+u.type,size,u.side?Math.PI:0,color,'#061325')
        disk(u,4,'#10223d')
        bar(u,-size-7,24,u.hp/squads[u.type].hp,color)
      }
      for(const shot of s.shots){
        line(shot.from,shot.to,tint(shot.side)+'bb',5)
        line(shot.from,shot.to,'#fff')
        disk(shot.to,4,'#ffffdc')
      }
    },
  }
}
