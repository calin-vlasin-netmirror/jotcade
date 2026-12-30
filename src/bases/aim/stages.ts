import {blend} from '../common'
import {decorAt,round,seeded} from '../kit'
import {jumbled} from '../mix'
import {ownMap} from '../place'
import {forces,mostCount,needOf,type AimSpec} from './types'

// Lays out one stage. Everything is numbers, so a person can edit a stage and
// the test player reads the same data as the game.
export type Stage={
  ball:[number,number];need:number;shots:number;time:number;wind:number
  /** [kind 0 wall | 1 moving | 2 round bumper | 3 part of a basket, x, y, half width, half height, path x, path y, speed, phase] */
  walls:number[][]
  /** [kind 1 sand | 2 water | 3 ice | 4 slope, x, y, half width, half height, push x, push y] */
  zones:number[][]
  /** [which mark, x, y, radius, path x, path y, speed, phase] */
  marks:number[][]
  /** [kind 0 target | 1 wood | 2 stone | 3 glass, x, y, width, height, which mark] */
  things:number[][]
  /** [kind 1 pin or ball | 2 rival stone, x, y, radius, which mark] */
  balls:number[][]
  decor:(number|string)[][]
}
export const field={x:12,y:7.2,w:11.4,h:5.7}
/** One stage as the game plays it: laid out here, or as a person left it. */
export function stageOf(spec:AimSpec,n:number):Stage{
  const stage=laidOut(spec,n),own=ownMap(spec,n)
  if(!own)return stage
  const {ball,walls,zones,marks,things,balls,decor}=own as unknown as Omit<Stage,'ball'|'decor'>&{ball:Stage['ball'][];decor:Stage['decor']},{goal}=spec
  return {...stage,ball:ball[0],walls,zones,marks,things,balls,decor,need:goal==='topple'?things.filter(b=>!b[0]).length:goal==='pocket'?balls.length:goal==='pins'?Math.min(stage.need,balls.length):stage.need}
}
export function laidOut(spec:AimSpec,n:number):Stage{
  const random=seeded(spec.title+'stage'+n+(spec.tune.size===100?'':spec.tune.size)),{goal,hazards,world,marks:kinds,levels,tune}=spec,{r}=forces(spec)
  const between=(a:number,b:number)=>a+(b-a)*random(),has=(name:typeof hazards[number])=>hazards.includes(name),size=tune.size/100
  const hard=Math.min(1,(levels>1?n/(levels-1)*.55:.25)+{easy:0,normal:.18,hard:.42}[spec.level]),need=needOf(spec),flip=random()<.5?-1:1
  const stage:Stage={ball:[3,-2.1],need,shots:spec.shots,time:30*Math.round((goal==='topple'?60:36+spec.shots*4)*tune.time/100),wind:0,walls:[],zones:[],marks:[],things:[],balls:[],decor:[]}
  const {walls,zones,marks,things,balls,decor}=stage
  const pace=tune.moves/100
  const wall=(kind:number,x:number,y:number,w:number,h:number,ax=0,ay=0,f=0,q=0)=>walls.push([kind,x,y,w,h,ax,ay,f*pace,q].map(v=>round(v,3)))
  const zone=(kind:number,x:number,y:number,w:number,h:number,ax=0,ay=0)=>zones.push([kind,x,y,w,h,ax,ay].map(v=>round(v,4)))
  const mark=(x:number,y:number,radius:number,ax=0,ay=0,f=0,q=0)=>marks.push([marks.length%kinds.length,x,y,radius,ax,ay,f*pace,q].map(v=>round(v,3)))
  const dress=(x:number,y:number,scale:number)=>{
    const [kind,turn]=decorAt(world.decor[Math.floor(random()*3)],spec.view==='2d',round(scale,1))
    decor.push([kind,round(x),round(y),round(scale,1),blend(world.pattern,[world.top,spec.look.good,spec.look.accent][decor.length%3],.3+random()*.4),turn])
  }
  const windy=()=>{if(has('wind'))stage.wind=round(flip*(.35+hard*.65)*between(.5,1),3)}

  if(goal==='topple'){
    stage.wind=0;windy()
    for(const x of [1.2,7.6,9.6,22.9])if(random()<.75)dress(x,0,between(1.4,2.6))
    if(has('wall')){const h=between(1.2,1.8)+hard*1.4;wall(0,between(8.4,9.2),-h,.4,h)}
    let x=12.2,left=need
    const box=(kind:number,cx:number,y:number,w:number,h:number)=>{things.push([kind,round(cx),round(y-h/2,3),w,h,kind?0:things.filter(b=>!b[0]).length%kinds.length]);return y-h}
    const target=(cx:number,y:number)=>{left--;return box(0,cx,y,.95,.95)}
    const hut=(floors:number,roof:boolean)=>{
      let y=0;const c=x+1.4
      for(let k=0;k<floors;k++){
        const stuff=hard>.5&&random()<.4?2:random()<.3?3:1
        box(stuff,c-1.1,y,.42,1.7);box(stuff,c+1.1,y,.42,1.7)
        if(left&&(k===floors-1||random()<.5))target(c,y)
        y=box(random()<.3?2:1,c,y-1.7,3,.4)
      }
      if(roof&&left)target(c,y)
      x+=3.7
    }
    const perch=()=>{const c=x+.8;let y=0;for(let k=0;k<1+Math.round(hard+random());k++)y=box(k?1:2,c,y,1.3-k*.1,1.15);target(c,y);x+=2.4}
    const pane=()=>{box(3,x+.3,0,.32,1.9);target(x+1.3,0);x+=2.5}
    for(let guard=0;left>0&&guard<8;guard++){
      const room=21.8-x,bodies=things.length
      if(room>3.4&&bodies<9&&random()<.62)hut(bodies<6&&random()<.35+hard*.5?2:1,left>1&&random()<.6)
      else if(room>2.2&&random()<.55)perch()
      else if(room>2.2)pane()
      else{const base=things.filter(b=>!b[0]).at(-1)!;things.push([0,base[1],round(base[2]-.95,3),.95,.95,left%kinds.length]);left--}
    }
    return stage
  }
  if(goal==='hoop'||goal==='targets'){
    windy();stage.wind=round(stage.wind*.0017,5)
    for(const x of [1,6.8,9.4,14,22.8])if(random()<.6)dress(x,0,between(1.3,2.5))
    wall(0,12,1.5,16,1.5)
    if(goal==='hoop'){
      stage.ball=[3.4,-2.2]
      const x=between(13,15)+hard*5,y=-between(4,5.2)-hard*1.2,half=.98*size-hard*.12,move=has('mover')&&(n>0||levels===1),ax=move&&random()<.5?1.7:0,ay=move&&!ax?1.3:0,f=move?.022+hard*.014:0,q=move?random()*6:0
      mark(x,y,half,ax,ay,f,q)
      wall(3,x-half,y,.07,.07,ax,ay,f,q);wall(3,x+half,y,.07,.07,ax,ay,f,q);wall(3,x+half+.32,y-.85,.1,1.05,ax,ay,f,q)
      if(has('wall')&&(n>0||levels===1)){const h=between(1.4,2)+hard;wall(0,between(7.8,9.4),-h,.35,h)}
    }else{
      stage.ball=[3.2,-1.9]
      const shown=Math.min(5,Math.max(2,need)),spots=jumbled([[12,-1.6],[15.5,-5.2],[19,-2.4],[20.8,-7],[16.8,-9],[12.4,-7.6],[21.8,-4.6]],random)
      for(let k=0;k<shown;k++){
        const [x,y]=spots[k],move=has('mover')&&k%2===(n+1)%2,up=random()<.6
        mark(x+between(-.7,.7),y+between(-.5,.5),(.92-hard*.2)*size,move&&!up?1.2:0,move&&up?1.1:0,move?.024+hard*.02:0,move?random()*6:0)
      }
      if(has('wall')){const h=between(.9,1.4)+hard*1.1;wall(0,between(8,9.4),-h,.35,h)}
    }
    return stage
  }
  const {x:cx,y:cy,w,h}=field,rail=.45
  if(goal==='golf'){
    stage.ball=[2.4,round(cy+between(-3.6,3.6))]
    for(const [x,y,a,b] of [[cx,cy-h,w,rail],[cx,cy+h,w,rail],[cx-w,cy,rail,h],[cx+w,cy,rail,h]])wall(0,x,y,a,b)
    const inner=h-rail,goalY=cy+between(-3.6,3.6),plan=['open','bank','snake','gate','corner'][has('mover')&&n%2===(levels>1?1:0)?3:has('wall')||n?Math.floor(random()*5):0]
    let hole:[number,number]=[21.2,goalY]
    /** A wall across the field that leaves an opening. */
    const across=(x:number,open:number,gap:number)=>{const a=cy-inner,b=open-gap/2,c=open+gap/2,d=cy+inner;if(b-a>1)wall(0,x,(a+b)/2,.35,(b-a)/2);if(d-c>1)wall(0,x,(c+d)/2,.35,(d-c)/2)}
    if(plan==='bank'||plan==='open')across(between(11,13),cy+flip*between(1.5,3),3.4-hard)
    if(plan==='open'&&walls.length>5)walls.splice(5,1)
    if(plan==='snake'){across(8.6,cy+flip*3.6,2.8);across(15.4,cy-flip*3.6,2.8)}
    if(plan==='corner'){wall(0,12.6,cy+flip*1.2,5.2,.35);wall(0,17.8,cy+flip*3,.35,2.1);hole=[20.4,round(cy+flip*3.6)]}
    if(plan==='gate'){across(12.4,cy,3);wall(1,12.4,cy,.3,.95,0,1.5+hard*.5,.04+hard*.02,random()*6)}
    const free=(x:number,y:number,far:number)=>Math.hypot(x-hole[0],y-hole[1])>far&&Math.hypot(x-stage.ball[0],y-stage.ball[1])>far&&walls.every(q=>Math.abs(q[1]-x)>q[3]+Math.abs(q[5])+far*.55||Math.abs(q[2]-y)>q[4]+Math.abs(q[6])+far*.55)
    const put=(far:number,place:(x:number,y:number)=>void)=>{for(let k=0;k<30;k++){const x=between(4.5,19.5),y=between(cy-4,cy+4);if(free(x,y,far)&&zones.every(q=>Math.abs(q[1]-x)>q[3]+far||Math.abs(q[2]-y)>q[4]+far)){place(x,y);return}}}
    if(has('water'))put(2.1,(x,y)=>zone(2,x,y,between(1,1.5),between(.8,1.3)))
    if(has('sand'))for(let k=0;k<1+Math.round(hard);k++)put(1.8,(x,y)=>zone(1,x,y,between(.9,1.5),between(.7,1.2)))
    if(has('ice'))put(1.9,(x,y)=>zone(3,x,y,1.6,1.3))
    if(has('slope'))put(1.9,(x,y)=>zone(4,x,y,1.5,1.5,0,flip*.0036))
    if(has('bumper'))for(let k=0;k<2+Math.round(hard);k++)put(1.7,(x,y)=>wall(2,x,y,.62,.62))
    mark(hole[0],hole[1],.52*size)
    return stage
  }
  if(goal==='pocket'){
    stage.ball=[6,cy]
    for(const [x,y,a,b] of [[cx,cy-h,w,rail],[cx,cy+h,w,rail],[cx-w,cy,rail,h],[cx+w,cy,rail,h]])wall(0,x,y,a,b)
    for(const x of [cx-w+.75,cx,cx+w-.75])for(const y of [cy-h+.72,cy+h-.72])mark(x,y,.78*size)
    if(has('bumper')&&hard>.2)wall(2,cx+flip*3.2,cy+between(-1,1),.6,.6)
    if(has('sand'))zone(1,cx+4,cy-flip*2.4,1.7,1.2)
    if(has('ice'))zone(3,cx-3,cy+flip*2.4,1.8,1.3)
    const total=Math.min(mostCount.pocket,need)
    if(n%2===0&&total>=3){let k=0;for(let row=0;k<total;row++)for(let j=0;j<=row&&k<total;j++,k++)balls.push([1,round(15+row*r*1.76),round(cy+(j-row/2)*r*2.04),r,k%kinds.length])}
    else for(let k=0;k<total;k++)for(let t=0;t<40;t++){
      const x=between(9,21.4),y=between(cy-4.2,cy+4.2)
      if(balls.every(q=>Math.hypot(q[1]-x,q[2]-y)>r*2.6)&&walls.every(q=>q[0]!==2||Math.hypot(q[1]-x,q[2]-y)>1.5)){balls.push([1,round(x),round(y),r,k%kinds.length]);break}
    }
    stage.need=Math.min(need,balls.length)
    return stage
  }
  // A lane: pins at the far end, or a circle for stones.
  stage.ball=[2.6,cy]
  if(has('slope'))zone(4,between(9,11),cy,1.6,2.6,0,flip*(goal==='pins'?.0016:.0022)*(.7+hard*.6))
  if(goal==='pins'){
    const sets=[()=>[0,1,2,3].flatMap(row=>Array.from({length:row+1},(_,j)=>[17.4+row*.95,cy+(j-row/2)*1.1])),
      ()=>[0,1,2,3,4].flatMap(k=>[[17.2+Math.abs(k-2)*.95,cy+(k-2)*.98],[19.1+Math.abs(k-2)*.95,cy+(k-2)*.98]]),
      ()=>[-1,1].flatMap(side=>[[17.6,1.5],[18.5,1.02],[18.5,1.98],[19.4,.62],[19.4,1.5]].map(([x,y])=>[x,cy+side*y])),
      ()=>Array.from({length:10},(_,k)=>[16.8+k%5*1.05,cy+(k<5?-.62:.62)*(1+k%5*.36)])]
    for(const [k,[x,y]] of sets[n%sets.length]().entries())balls.push([1,round(x),round(y),.3,k%kinds.length])
    if(has('mover')&&(n||levels===1))wall(1,between(11,13),cy,.3,.6,0,1.7,.03+hard*.02,random()*6)
    if(has('bumper')&&(n||levels===1))wall(2,between(12,14.5),cy+flip*1.2,.45,.45)
    return stage
  }
  mark(18.6,cy,2.7*size)
  if(has('sand'))zone(1,between(8.5,12),cy+flip*1.8,1.4,1)
  if(has('bumper'))for(let k=0;k<1+Math.round(hard);k++)wall(2,between(9.5,14.5),cy+flip*(k?-1.6:1.5),.45,.45)
  if(spec.rival&&n)for(let k=0;k<Math.min(2,n);k++)balls.push([2,round(18.4+k*1.3),round(cy+(k?-flip:flip)*between(.7,1.6)),r,0])
  return stage
}
