import {quote} from '../common'
import {bodySource,cardSource} from '../kit'
import {chosenBody} from '../place'
import {field} from './stages'
import {forces,lane,upright,type AimSpec} from './types'

const when=(test:unknown,text:string)=>test?text:''
export const zoom=40
/** A floor seen from above is a little smaller, so the readouts stay beside it. */
const z=36,left=48,high=57,X=(v:number)=>Number((left+v*z).toFixed(1)),Y=(v:number)=>Number((high+v*z).toFixed(1))
type Floor=AimSpec['world']['floor']
const materials:Record<Floor,string>={grass:'moss',sand:'sand',snow:'ice',stone:'stone',wood:'wood',metal:'metal',felt:'moss',candy:'glass',crystal:'glass'}
// Marks on a floor seen from above, or in the ground seen from the side. x,y is on the screen, k and j count the cells.
const marks:Record<Floor,string>={
  grass:'if((k+j)%2)rect(x,y,w,h,l.pattern);',
  sand:'line(x+8,y+h*0.3,x+w*0.6,y+h*0.24,l.pattern,4);line(x+w*0.4,y+h*0.7,x+w*0.9,y+h*0.64,l.pattern,4);',
  snow:'circle(x+w*0.3,y+h*0.35,11,l.pattern);circle(x+w*0.75,y+h*0.7,7,l.pattern);',
  stone:'rect(x+3+j%2*20,y+3,w-6,h-6,l.pattern,8);',
  wood:'rect(x,y+2,w,h/2-3,(k+j)%2?l.pattern:l.ground);line(x+w*0.7,y+h/2,x+w*0.7,y+h,l.pattern,3);',
  metal:'rect(x+3,y+3,w-6,h-6,l.pattern,6);circle(x+12,y+12,3,l.ground);circle(x+w-12,y+h-12,3,l.ground);',
  felt:'circle(x+w*0.5,y+h*0.5,2.5,l.pattern);',
  candy:'circle(x+w*0.3,y+h*0.3,12,l.pattern);circle(x+w*0.75,y+h*0.72,8,l.pattern);',
  crystal:'triangle(x+w*0.1,y+h*0.8,x+w*0.5,y+h*0.8,x+w*0.3,y+h*0.1,l.pattern);triangle(x+w*0.6,y+h*0.95,x+w*0.95,y+h*0.95,x+w*0.8,y+h*0.45,l.pattern);',
}

/** Things that are a plain ball in 3D. */
export const rolls=(name:string)=>/^(ball|snowball|orb9|bowl9)$/.test(name)
function placesModule(spec:AimSpec){
  const flat=spec.view==='2d',up=upright(spec),{r}=forces(spec)
  const round=spec.balls.every(item=>rolls(item.figure)&&(flat||!chosenBody(spec,item.figure)))
  return `// The camera and the drawing tools. Places are in units.
function watch(){
  s.mid+=((s.phase?${up?'458':'0'}:${up?'306':'0'})-s.mid)*0.25;
  s.jolt=s.shake>0?sin(s.clock*2.3)*s.shake*${flat?'0.6':'0.02'}:0;
}
${flat?`function seenX(x,y){return ${up?'':left+'+'}x*${up?zoom:z}+s.jolt;}
function seenY(x,y){return ${up?'s.mid':high}+y*${up?zoom:z};}
function seenA(a){return a;}
`:''}${bodySource({flat,plane:up?'wall':'floor',zoom:flat?up?zoom:z:1,finish:spec.look.finish,room:flat?16:14})}
// The thing that is thrown, turned along its way.
function shot9(q,a){
  let b=s.kit[q.n%s.kit.length];
  ${flat?`stand(s.forms[b.form],q.x,q.y,${r}*1.2,b.a,b.b,1,a,0,18,0);`:
    up?`${round?`orb(q.x,q.y,${r},b.a);`:`stand(s.forms[b.form],q.x,q.y,${r}*1.3,b.a,b.b,1,a,0,18);`}`:
    `${round?'':`if(!b.round){stand(s.forms[b.form],q.x,q.y,${r}*1.25,b.a,b.b,1,a,0,16);return;}\n  `}orb(q.x,q.y,${r},b.a);`}
}`
}

/** Seen from the side: sky, ground, buildings, a basket or targets. */
function sideGround(spec:AimSpec){
  const flat=spec.view==='2d',{goal,world:{floor},look}=spec
  return `function ground(){
  let l=s.look;
  backdrop('${look.backdrop}');${flat?`
  let y=seenY(0,0);
  for(let q of s.decor){let x=seenX(q[1],0),z=q[3]*${zoom};sprite(q[0],x,y-z*0.44,z,q[4]);}
  rect(-10,y,980,560-y,l.ground);
  for(let k=0;k<12;k++)for(let j=0;j<2;j++){let x=k*80,v=y+22+j*62,w=80,h=60;if(v<550){let y=v;${marks[floor]}}}
  rect(-10,y,980,14,l.top);${floor==='grass'?`
  for(let k=0;k<32;k++)triangle(k*30+4,y+2,k*30+14,y+2,k*30+8,y-9,l.top);`:floor==='snow'||floor==='candy'?`
  for(let k=0;k<33;k++)circle(k*30,y+8+k%2*4,13,l.top);`:''}`:`
  camera(12+s.jolt,5.4+(458-s.mid)*0.004,17.4,12+s.jolt*0.5,4.4-(458-s.mid)*0.018,0,46);
  surface('${materials[floor]}',12,-1.1,-1,60,2,9,l.ground);
  box(12,-0.12,-1,60,0.24,9.1,l.top);${floor==='grass'?`
  for(let k=0;k<22;k++)cone(k*1.15,0.14,1.4+k%3*0.5,0.09,0.4,l.top);`:''}
  for(let q of s.decor)model(q[0],q[1],q[3]*0.66,-2.6,q[3]*1.4,q[4],q[5]);`}
}`
}
function sideScene(spec:AimSpec){
  const flat=spec.view==='2d',{goal,rival}=spec,topple=goal==='topple'
  return `${when(topple,`// One part of a building.
function brick(b){
  let l=s.look,c=b.k===1?l.wood:b.k===2?l.rock:l.glass,e=b.k===1?l.wood2:b.k===2?l.rock2:l.pale;
  ${flat?`let u=seenX(b.x,b.y),v=seenY(b.x,b.y),a=cos(b.angle)*${zoom/2},n=sin(b.angle)*${zoom/2},ax=a*b.w,ay=n*b.w,bx=-n*b.h,by=a*b.h;
  triangle(u-ax-bx,v-ay-by,u+ax-bx,v+ay-by,u+ax+bx,v+ay+by,c);triangle(u-ax-bx,v-ay-by,u+ax+bx,v+ay+by,u-ax+bx,v-ay+by,c);
  line(u-ax*0.86-bx*0.86,v-ay*0.86-by*0.86,u+ax*0.86-bx*0.86,v+ay*0.86-by*0.86,e,3);line(u-ax*0.86-bx*0.86,v-ay*0.86-by*0.86,u-ax*0.86+bx*0.86,v-ay*0.86+by*0.86,e,3);
  if(b.k===2)circle(u+ax*0.2,v+ay*0.2,4,e);else line(u-ax*0.5+bx*0.2,v-ay*0.5+by*0.2,u+ax*0.6+bx*0.2,v+ay*0.6+by*0.2,e,2);`:
  `surface(b.k===1?'wood':b.k===2?'stone':'glass',b.x,-b.y,0,b.w,b.h,1.3,c,0,0,-b.angle);`}
}
`)}${flat?'// Everything on the field, back to front.\nfunction walls9(){':'function walls9(){'}
  let l=s.look;
  for(let b of s.walls)if(b.k===0&&b.y<${topple?'0':'1'}){${flat?`let w=b.w*${topple?1:2}*${zoom},h=b.h*${topple?1:2}*${zoom},x=seenX(b.x,0)-w/2,y=seenY(0,b.y)-h/2;rect(x,y,w,h,l.wall2,6);rect(x+4,y+4,w-8,h-8,l.wall,5);rect(x-4,y-4,w+8,14,l.top,6);`:
    `surface('stone',b.x,-b.y,0,b.w*${topple?1:2},b.h*${topple?1:2},2.4,l.wall);box(b.x,-b.y+b.h${topple?'/2':''}+0.06,0,b.w*${topple?1:2}+0.2,0.16,2.6,l.top);`}}
}
function scene(){
  let l=s.look,b=s.kit[s.ball.n%s.kit.length],q=s.ball;
  walls9();
  // Where throws start.
  beam(s.spot.x,s.spot.y+${forces(spec).r},s.spot.x,0,l.wall2,${topple?10:7});
  stand(s.forms[s.hero.form],s.spot.x-1.25,-0.98,0.98,s.hero.a,s.hero.b,1,-PI/2,0,18);${topple?`
  for(let b of s.things)if(b.on){
    if(b.k)brick(b);
    else{let m=s.targets[b.n];stand(s.forms[m.form],b.x,b.y,b.w*0.52,m.a,m.b,-1,-PI/2,b.hp<1.4&&s.clock%8<3?1:0,14);}
  }`:goal==='hoop'?`
  {let m=s.marks[0],r=reach(m),c=s.targets[0];
    ${flat?`let u=seenX(m.x,0),v=seenY(0,m.y),e=r*${zoom};
    rect(u+e+10,v-76,8,84,l.pale,3);rect(u+e+8,v-78,12,30,c.b,3);line(u+e+16,v+4,u+e+34,${`seenY(0,0)`},l.steel,6);
    for(let k=0;k<5;k++)line(u-e+k*e/2,v+4,u-e*0.6+k*e*0.3,v+38,l.pale,2);
    line(u-e*0.8,v+18,u+e*0.8,v+18,l.pale,2);
    rect(u-e-4,v-5,e*2+8,10,c.a,5);`:
    `box(m.x+r+0.42,-m.y+0.85,0,0.14,2.1,2.2,l.pale);box(m.x+r+0.34,-m.y+0.6,0,0.06,0.8,1,c.b);
    cylinder(m.x+r+0.62,-m.y/2+0.2,0,0.09,-m.y,l.steel);
    for(let k=0;k<14;k++){let a=k*0.449,z=a+0.449;line(m.x+cos(a)*r,-m.y,sin(a)*r,m.x+cos(z)*r,-m.y,sin(z)*r,c.a,0.12);line(m.x+cos(a)*r,-m.y,sin(a)*r,m.x+cos(a)*r*0.6,-m.y-0.9,sin(a)*r*0.6,l.pale,0.04);}`}
    ${/^(hoop9|ball|coin)$/.test(spec.marks[0].figure)&&(flat||!chosenBody(spec,spec.marks[0].figure))?'':`stand(s.forms[c.form],m.x,m.y+${flat?1.5:1.6},0.75,c.a,c.b,-1,-PI/2,0,14);`}
  }`:`
  for(let m of s.marks)if(m.on){
    let c=s.targets[m.n],r=reach(m);
    if(m.y>-3&&!m.f)beam(m.x,m.y+r*0.8,m.x,0,l.wall2,6);
    else if(m.f)beam(m.x,m.y-r,m.x,m.y-r-0.7,l.soft,3);
    stand(s.forms[c.form],m.x,m.y,r*0.92,c.a,c.b,-1,-PI/2,0,14);
  }
  for(let q of s.stuck)shot9(q,q.a);`}
  for(let q of s.balls)if(q.on)shot9(q,s.mode===0?s.aim:${topple&&flat?'q.angle+':''}atan2(q.vy,q.vx));
  guide();
  ownDraw();
  sparks();${when(spec.hazards.includes('wind'),`
  if(s.wind)for(let k=0;k<7;k++){let x=((k*173+s.clock*s.wind*${topple?7:3600})%1040+1040)%1040-40,y=150+k*41%190;line(x,y,x+${topple?'34*s.wind':'s.wind*22000'},y,l.pale+'66',3);}`)}
}
// Where the throw will go, as far as the player may see.
function guide(){
  if(s.mode!==0||s.phase!==1||s.gate>0)return;
  let q=s.ball,v=s.force*${forces(spec).speed},vx=cos(s.aim)*v,vy=sin(s.aim)*v,n=min(30,s.view9*(s.see>0?2.2:1));
  for(let k=1;k<=n;k++){
    let t=k*${topple?'0.085':'2.6'},x=q.x+vx*t+${topple?'s.wind*1.5':'s.wind/2'}*t*t,y=q.y+vy*t+${forces(spec).pull/2}*t*t;
    if(y>-0.1)return;
    ${flat?`disc(x,y,0.13-k*0.0025,k%2?s.look.pale:s.look.accent);`:`sphere(x,-y,0,0.13-k*0.0025,k%2?s.look.pale:s.look.accent);`}
  }
}`
}

/** Seen from above: the floor, zones, walls and what lies on it. */
function topGround(spec:AimSpec){
  const flat=spec.view==='2d',{goal,world:{floor},look}=spec,ahead=lane(spec),{x,y,w,h}=field,half=goal==='pins'?2.75:goal==='slide'?5:h
  if(flat)return `function ground(){
  let l=s.look;
  backdrop('${look.backdrop}');
  rect(${X(x-w)},${Y(y-half)-10},${w*2*z},${half*2*z+20},l.wall2,18);
  rect(${X(x-w)+8},${Y(y-half)},${w*2*z-16},${half*2*z},l.ground,8);
  for(let k=0;k<11;k++)for(let j=0;j<${Math.round(half*2/1.9)};j++){let w=${((w*2*z-32)/11).toFixed(1)},h=${((half*2*z-16)/Math.round(half*2/1.9)).toFixed(1)},x=${X(x-w)+16}+k*w,y=${Y(y-half)+8}+j*h;${marks[floor]}}
  ${goal==='pins'?`rect(${X(x-w)+8},${Y(y-half-.55)},${w*2*z-16},22,l.dark,8);rect(${X(x-w)+8},${Y(y+half)},${w*2*z-16},22,l.dark,8);
  for(let k=0;k<5;k++)triangle(${X(8)},${Y(y)}+(k-2)*38-7,${X(8)},${Y(y)}+(k-2)*38+7,${X(8.6)},${Y(y)}+(k-2)*38,l.accent);
  line(${X(4.2)},${Y(y-half)+4},${X(4.2)},${Y(y+half)-4},l.accent,4);`:goal==='slide'?`line(${X(5)},${Y(y-half)+4},${X(5)},${Y(y+half)-4},l.danger,4);line(${X(x-w)+20},${Y(y)},${X(x+w)-20},${Y(y)},l.pattern,3);`:goal==='pocket'?`line(${X(7.4)},${Y(y-half)+24},${X(7.4)},${Y(y+half)-24},l.pattern,3);`:''}
${zonesSource(spec)}
}`
  return `function ground(){
  let l=s.look;
  backdrop('${look.backdrop}');
  ${ahead?`s9(${goal==='pins'?"-3.6,4.6,9.2,10.5,0.2,7.2,50":"-4.4,8.6,7.2,10.4,0,7.2,48"});`:`camera(12+s.jolt,16,18.6,12,0,7.3,43);`}
  surface('${materials[floor]}',12,-0.55,7.2,${w*2},1,${half*2},l.ground);
  box(12,-0.72,7.2,${w*2+1.2},1,${half*2+1.6},l.wall2);${goal==='pins'?`
  for(let k=0;k<5;k++)cone(8.4,0.06,7.2+(k-2)*1.1,0.18,0.06,l.accent);
  box(4.2,0.02,7.2,0.12,0.05,${half*2},l.accent);
  for(let k=-1;k<2;k+=2)box(12,-0.05,7.2+k*${half+.45},${w*2},0.3,0.75,l.dark);`:goal==='slide'?`
  box(5,0,7.2,0.12,0.05,${half*2},l.danger);`:floor==='grass'||floor==='felt'||floor==='wood'?`
  for(let k=0;k<6;k++)box(${x-w+1.9}+k*3.8,-0.03,7.2,1.9,0.06,${half*2},l.pattern);`:''}
${zonesSource(spec)}
}${when(ahead,`
function s9(x,y,z,tx,ty,tz,f){camera(x,y,7.2+s.jolt,tx,ty,tz,f);}`)}`
}
function zonesSource(spec:AimSpec){
  const flat=spec.view==='2d',{goal}=spec,list=spec.hazards.filter(name=>['sand','water','ice','slope'].includes(name)),own=spec.maps?.some(map=>map.zones.length)
  const rings=goal==='slide'?flat?`
  {let m=s.marks[0],r=reach(m);disc(m.x,m.y,r*1.1,s.targets[0].a);disc(m.x,m.y,r*0.7,l.pale);disc(m.x,m.y,r*0.36,s.targets[0].b);disc(m.x,m.y,r*0.1,l.pale);}`:`
  {let m=s.marks[0],r=reach(m);cylinder(m.x,-0.02,m.y,r*1.1,0.08,s.targets[0].a);cylinder(m.x,0,m.y,r*0.7,0.08,l.pale);cylinder(m.x,0.02,m.y,r*0.36,0.08,s.targets[0].b);}`:''
  if(!list.length&&!own)return rings
  return `  for(let q of s.zones){
    ${flat?`let x=seenX(q.x-q.w,0),y=seenY(0,q.y-q.h),w=q.w*${2*z},h=q.h*${2*z};
    rect(x,y,w,h,q.k===1?l.sand:q.k===2?l.water:q.k===3?l.ice:l.pattern,26);
    if(q.k===2)for(let k=0;k<3;k++)line(x+w*0.2,y+h*(0.3+k*0.2)+sin(time*2+k)*3,x+w*0.75,y+h*(0.3+k*0.2)-sin(time*2+k)*3,l.pale+'99',3);
    if(q.k===1)for(let k=0;k<5;k++)circle(x+w*(0.18+k*0.16),y+h*(0.3+k%2*0.35),3,l.sand2);
    if(q.k===3){line(x+w*0.2,y+h*0.6,x+w*0.5,y+h*0.25,l.pale,4);line(x+w*0.45,y+h*0.75,x+w*0.7,y+h*0.45,l.pale,3);}
    if(q.k===4)for(let k=0;k<3;k++){let d=q.ay<0?-1:1,v=seenY(0,q.y+(((k/3+time*0.35)%1)-0.5)*q.h*1.5*d),u=seenX(q.x,0);triangle(u-15,v-8*d,u+15,v-8*d,u,v+10*d,l.accent);}`:
    `if(q.k===2)surface('water',q.x,-0.02,q.y,q.w*2,0.1,q.h*2,l.water);
    else if(q.k===1)surface('sand',q.x,-0.01,q.y,q.w*2,0.1,q.h*2,l.sand);
    else if(q.k===3)surface('ice',q.x,-0.01,q.y,q.w*2,0.1,q.h*2,l.ice);
    else{box(q.x,-0.01,q.y,q.w*2,0.08,q.h*2,l.pattern);for(let k=0;k<3;k++){let d=q.ay<0?-1:1;cone(q.x,0.12,q.y+(((k/3+time*0.35)%1)-0.5)*q.h*1.5*d,0.3,0.7,l.accent,d>0?PI:0,-PI/2,0);}}`}
  }${rings}`
}
function topScene(spec:AimSpec){
  const flat=spec.view==='2d',{goal}=spec,ahead=lane(spec),{speed,drag,r}=forces(spec)
  return `function walls9(){
  let l=s.look;
  for(let b of s.walls){
    if(b.k===2){${flat?`circle(seenX(b.x,0),seenY(0,b.y),b.w*${z},l.accent);circle(seenX(b.x,0),seenY(0,b.y),b.w*${z*.72},l.wall);circle(seenX(b.x,0),seenY(0,b.y),b.w*${z*.35}+sin(time*5)*2,l.accent);`:
      `cylinder(b.x,0.4,b.y,b.w,0.8,l.wall);cylinder(b.x,0.7,b.y,b.w*1.08,0.22,l.accent);sphere(b.x,0.86,b.y,b.w*0.5,l.pale);`}}
    else{let c=b.k===1?l.accent:l.wall;${flat?`rect(seenX(b.x-b.w,0),seenY(0,b.y-b.h)+5,b.w*${2*z},b.h*${2*z},l.dark,9);rect(seenX(b.x-b.w,0),seenY(0,b.y-b.h),b.w*${2*z},b.h*${2*z},b.k===1?l.accent:l.wall2,9);rect(seenX(b.x-b.w,0)+4,seenY(0,b.y-b.h)+3,b.w*${2*z}-8,max(4,b.h*${2*z}-11),c,7);`:
      `box(b.x,0.36,b.y,b.w*2,0.8,b.h*2,b.k===1?l.accent:l.wall2);box(b.x,0.8,b.y,b.w*2-0.08,0.12,b.h*2-0.08,c);`}}
  }
}
function scene(){
  let l=s.look,q=s.ball;
  ${goal==='pocket'?`walls9();
  for(let m of s.marks){let r=reach(m);${flat?`circle(seenX(m.x,0),seenY(0,m.y),r*${z},l.dark);circle(seenX(m.x,0),seenY(0,m.y),r*${z*.8},'#07080d');`:'cylinder(m.x,0.88,m.y,r*0.95,0.1,l.dark);cylinder(m.x,0.05,m.y,r*0.95,0.06,l.dark);'}}`:'walls9();'}${when(goal==='golf',`
  {let m=s.marks[0],r=reach(m),c=s.targets[0];${flat?`circle(seenX(m.x,0),seenY(0,m.y),r*${z}+4,l.pattern);circle(seenX(m.x,0),seenY(0,m.y),r*${z},'#07080d');`:"cylinder(m.x,0.01,m.y,r*1.15,0.05,l.pattern);cylinder(m.x,0.03,m.y,r,0.06,'#07080d');"}${flat?'stand(s.forms[c.form],m.x+0.28,m.y-1.05,1.05,c.a,c.b,1,-PI/2,0,14);':
  'let f=s.forms[c.form];if(f.k)model(f.k,m.x,1.2,m.y,2.1,c.a,0);else if(f.turn)stand(f,m.x,m.y,1,c.a,c.b,1,-PI/2,0,14);else upright(f.rows,m.x,1.35,m.y,1.2,c.a,c.b,1,0,0,14);'}}`)}
  if(s.mode===0&&s.phase!==2)stand(s.forms[s.hero.form],q.x-${ahead?'0.4':'1.15'},q.y+${ahead?flat?'1.9':'1.5':flat?'-0.35':'0'},${flat?.8:.75},s.hero.a,s.hero.b,1,-PI/2,0,16);
  guide();
  for(let b of s.balls)if(b.on){
    if(b.k===0)shot9(b,b===q&&s.mode===0?s.aim:atan2(b.vy,b.vx));
    else if(b.k===2)stand(s.forms[s.foe.form],b.x,b.y,b.r*1.12,s.foe.a,s.foe.b,1,0,0,14);
    else{let m=s.targets[b.n];${goal==='pins'?`stand(s.forms[m.form],b.x,b.y,b.r*${flat?1.5:1.7},m.a,m.b,1,b.fall?b.fall*0.12:-PI/2,b.fall&&b.fall%6<3?1:0,12);`:
      `${flat?'':`if(m.round)orb(b.x,b.y,b.r,m.a);else `}stand(s.forms[m.form],b.x,b.y,b.r*1.12,m.a,m.b,1,0,0,12);`}}
  }
  ownDraw();
  sparks();
}
// Where the ball will go, as far as the player may see.
function guide(){
  if(s.mode!==0||s.phase!==1||s.gate>0)return;
  let q=s.ball,v=s.force*${speed},c=cos(s.aim),n=sin(s.aim),far=min(v*v/${round2(2*drag)},s.view9*(s.see>0?2.2:1)*0.75),x=q.x,y=q.y;
  for(let k=1;k<=30&&k*0.62<far+0.6;k++){
    x+=c*0.62;y+=n*0.62;
    for(let b of s.walls)if(abs(x-b.x)<b.w+${r}&&abs(y-b.y)<b.h+${r}){ring(x,y,${r},s.look.accent);return;}${when(goal==='pocket'||goal==='pins'||goal==='slide',`
    for(let b of s.balls)if(b!==q&&b.on&&hypot(b.x-x,b.y-y)<b.r+${r}){ring(x,y,${r},s.look.good);return;}`)}
    ${flat?`disc(x,y,0.11,k%2?s.look.pale:s.look.accent);`:`sphere(x,0.25,y,0.1,k%2?s.look.pale:s.look.accent);`}
  }
}`
}
const round2=(v:number)=>Number(v.toFixed(5))

function panelModule(spec:AimSpec){
  const {goal,twist,rival}=spec,up=upright(spec),button=twist.rule.on==='button'||!!twist.code?.step.some(line=>line.includes('s.push')),act=spec.balls.find(item=>item.act!=='none'&&item.act!=='heavy')
  const how=`'${up?'↑ ↓':'← →'} '+s.w.aim+' · ${up?'← →':'↑ ↓'} '+s.w.power+' · '+s.w.throw${act?`+' · E '+${quote(act.name)}`:''}${button?"+' · '+s.w.own":''}`
  return `// Readouts, the title and the end.
function panel(){
  let l=s.look;
  if(s.phase===0){titleCard();return;}
  rect(14,10,236,44,l.panel,16);
  text('♥ '+s.hp,30,33,23,s.hp>1?l.good:l.danger,'left');
  // The throws that are left.
  for(let k=0;k<min(8,s.shots);k++){let b=s.kit[(s.turn+k)%s.kit.length];circle(98+k*17,33,k?6:8,b.a);circle(98+k*17,33,k?2.5:3.5,b.b);}
  if(s.shots>8)text('+'+(s.shots-8),240,33,15,l.ink,'right');
  rect(14,60,236,40,l.panel,14);gauge(28,73,208,s.tw.fill,${quote(twist.name)},l.good,s.tw.fill>=1);
  let c=floor(s.left/30);
  rect(272,10,196,44,l.panel,16);text(${rival?"s.got+' : '+(s.need-1)":goal==='golf'?"'⚑ '+(s.stages[s.level].shots-s.shots)+' / '+s.stages[s.level].shots":"'✦ '+s.got+' / '+s.need"},370,33,23,l.accent);
  rect(490,10,120,44,l.panel,16);text(floor(c/60)+':'+(c%60<10?'0':'')+c%60,550,33,23,s.left<450&&s.clock%30<15?l.danger:l.ink);
  rect(632,10,314,44,l.panel,16);
  if(s.mode===0){text(s.w.power,646,33,15,l.soft,'left');rect(740,26,120,14,l.dark,6);rect(740,26,max(8,120*s.force),14,s.force>0.85?l.danger:l.good,6);}
  else text(s.w.level,646,33,15,l.soft,'left');
  text((s.level+1)+' / '+s.stages.length,934,33,20,l.ink,'right');
  toast(84);
  if(s.gate>0){let a=s.gate>20?(44-s.gate)/24:s.gate/20;rect(0,0,960,540*a*0.52,l.deep);rect(0,540-540*a*0.52,960,540*a*0.52,l.deep);}
  if(s.phase===2)endCard(s.w.level+' '+(s.level+1)+' / '+s.stages.length);
}
${cardSource(spec,how)}`
}
export const viewModules=(spec:AimSpec)=>[
  {id:'places',source:placesModule(spec)},{id:'field',source:upright(spec)?sideGround(spec):topGround(spec)},
  {id:'scene',source:upright(spec)?sideScene(spec):topScene(spec)},{id:'panel',source:panelModule(spec)}]
export const howLength=(spec:AimSpec,w:Record<string,string>)=>14+w.aim.length+w.power.length+w.throw.length+(spec.balls.find(item=>item.act!=='none'&&item.act!=='heavy')?.name.length??-6)+6+(spec.twist.rule.on==='button'||spec.twist.code?w.own.length+3:0)
