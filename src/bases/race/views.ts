import {bodySource,cardSource} from '../kit'
import {quote} from '../common'
import {matesSource} from '../crew'
import {cupPanel,floorsOf,roundLine} from './cup'
import {has,versus} from './engine'
import {flatCamera,fragile,timed,type RaceSpec} from './types'

const when=(test:unknown,text:string)=>test?text:''
/** Pixels for one unit in the flat views. */
export const zoom=13.5
const middle={top2d:300,turn2d:390,chase3d:300,high3d:300}
const materials:Record<RaceSpec['track']['floor'],string>={grass:'moss',sand:'sand',snow:'ice',stone:'stone',metal:'metal',water:'water',stars:'glass',streets:'stone'}
// Marks on the ground, one or two for each cell of 13 units. x,y is on the screen, h a fixed number for the cell.
const marks:Record<RaceSpec['track']['floor'],string>={
  grass:"line(x,y,x-5,y-14,l.pattern,4);line(x+7,y,x+11,y-16,l.pattern,4);",
  sand:"circle(x,y,5+h%4,l.pattern);circle(x+34,y+20,3+h%3,l.pattern);",
  snow:"circle(x,y,8+h%5*3,l.pattern);circle(x+44,y+26,5+h%4*2,l.pattern);",
  stone:"rect(x,y,34+h*2,24+h%5*5,l.pattern,7);rect(x+56,y+40,22,16,l.pattern,5);",
  metal:"rect(x-40,y-40,h%2?66:100,56,l.pattern,5);circle(x-30,y-30,3,l.ground);",
  water:"let w=sin(time*1.4+h)*7;line(x+w,y,x+28+w,y-7,l.pattern,4);line(x+28+w,y-7,x+56+w,y,l.pattern,4);",
  stars:"circle(x,y,1.5+h%3,l.pattern);circle(x+50,y+34,1+h%2,l.pale);",
  streets:"rect(x-44,y-40,62+h*2,54+h%6*5,l.pattern,8);rect(x-34,y-30,18,16,l.accent+'55',3);",
}

function placesModule(spec:RaceSpec,crew:number){
  const flat=flatCamera(spec.camera),turns=spec.camera==='turn2d',y=middle[spec.camera]
  return `// The camera and the drawing tools. Places are in units of the world.
function watch(){
  let p=${crew?'eyes9()':'s.p'},d=turnTo(s.eye,p.a);
  s.eye+=d*${spec.camera==='chase3d'?'(p.spin>0?0.02:0.13)':'(p.spin>0?0.02:0.1)'};
  let far=${turns?'0':flat?'p.v*13':'p.v*9'};
  s.cx+=(p.x+cos(p.a)*far-s.cx)*${turns||spec.camera==='chase3d'?'1':'0.12'};s.cy+=(p.y+sin(p.a)*far-s.cy)*${turns||spec.camera==='chase3d'?'1':'0.12'};
  s.fov+=((p.boost>0?70:58)-s.fov)*0.1;${flat?`s.mid+=((s.phase?${y}:206)-s.mid)*0.2;`:''}
  ${turns?'s.rot=-PI/2-s.eye;s.cr=cos(s.rot);s.sr=sin(s.rot);':spec.camera==='chase3d'?'s.yaw=-(s.eye+PI/2);':''}
}
${flat?`function seenX(x,y){return 480+${turns?`((x-s.cx)*s.cr-(y-s.cy)*s.sr)*${zoom}`:`(x-s.cx)*${zoom}`};}
function seenY(x,y){return s.mid+${turns?`((x-s.cx)*s.sr+(y-s.cy)*s.cr)*${zoom}`:`(y-s.cy)*${zoom}`};}
function seenA(a){return a+s.rot;}
`:''}${bodySource({flat,plane:'floor',zoom:flat?zoom:1,finish:spec.look.finish,room:16})}
// A line on the ground.
function stripe(x1,y1,x2,y2,color,w){${flat?`line(seenX(x1,y1),seenY(x1,y1),seenX(x2,y2),seenY(x2,y2),color,w*${zoom});`:'line(x1,0.14,y1,x2,0.14,y2,color,w);'}}`
}

function trackView(spec:RaceSpec,crew:number){
  const {track,look}=spec,flat=flatCamera(spec.camera),fall=track.edge==='fall',wall=track.edge==='wall',{road}=track
  const neon=road==='neon',floors=floorsOf(spec),floor=floors[0]
  const below=(floor:RaceSpec['track']['floor'])=>`'${fall&&floor!=='water'&&floor!=='stars'?'glass':materials[floor]}'`
  if(flat)return `// The ground, the road and what stands beside it.
function ground(){
  let l=s.look,n=s.track.length,far=${spec.camera==='turn2d'?52:50};
  clear(l.ground);
  let cx=floor(s.cx/13),cy=floor(s.cy/13);
  for(let c=${spec.camera==='turn2d'?'-4;c<5':'-4;c<5'};c++)for(let r=${spec.camera==='turn2d'?'-4;r<5':'-3;r<4'};r++){
    let h=abs((cx+c)*73+(cy+r)*151)%17,u=(cx+c)*13+h*0.6,v=(cy+r)*13+h*7%13*0.7,x=seenX(u,v),y=seenY(u,v);
    if(x>-60&&x<1010&&y>-40&&y<590){${floors.length<2?marks[floor]:floors.map((name,k)=>`${k?'else ':''}if(s.floor===${k}){${marks[name]}}`).join('\n    ')}}
  }
  let near=[];
  for(let k=0;k<n;k++){let q=s.track[k];if(abs(q[0]-s.cx)<far&&abs(q[1]-s.cy)<${spec.camera==='turn2d'?52:36}){let z=s.track[(k+1)%n];near.push([seenX(q[0],q[1]),seenY(q[0],q[1]),seenX(z[0],z[1]),seenY(z[0],z[1]),k,q[3]]);}}
  let w=s.wide*${zoom};${when(fall,`
  for(let q of near)line(q[0],q[1]+16,q[2],q[3]+16,l.under,w+10);`)}${when(wall,`
  for(let q of near)line(q[0],q[1],q[2],q[3],l.deep,w+30);`)}
  for(let q of near)line(q[0],q[1],q[2],q[3],${neon?'l.accent':"q[4]%2?l.kerb:abs(q[5])>0.09?l.pale:l.edge"},w+${neon?12:14});
  for(let q of near)line(q[0],q[1],q[2],q[3],l.path,w);
  ${{asphalt:'for(let q of near)if(q[4]%2)line(q[0],q[1],q[2],q[3],l.lane,4);',dirt:'for(let q of near)if(q[4]%2){line(q[0]-16,q[1],q[2]-16,q[3],l.lane,7);line(q[0]+18,q[1]+6,q[2]+18,q[3]+6,l.lane,7);}',
    ice:'for(let q of near)if(q[4]%3===0)line(q[0]-20,q[1]-12,q[0]+22,q[1]-26,l.lane,5);',water:'for(let q of near)if(q[4]%2){let m=sin(time*2+q[4])*8;line(q[0]-22+m,q[1],q[0]+m,q[1]-6,l.lane,4);line(q[0]+m,q[1]-6,q[0]+22+m,q[1],l.lane,4);}',
    wood:'for(let q of near){let a=atan2(q[3]-q[1],q[2]-q[0]),c=-sin(a)*w*0.46,d=cos(a)*w*0.46;line(q[0]-c,q[1]-d,q[0]+c,q[1]+d,l.lane,4);}',neon:'for(let q of near)line(q[0],q[1],q[2],q[3],l.lane,q[4]%2?5:2);'}[road]}
  start9();
}
function beside(){
  for(let d of s.decor){
    let x=seenX(d.x,d.y),y=seenY(d.x,d.y);
    if(x>-60&&x<1020&&y>-60&&y<600){circle(x+7,y+d.z*0.36,d.z*0.36,'#00000030');sprite(d.k,x,y,d.z,d.c);}
  }
}
function start9(){
  let l=s.look;
  for(let k=0;k<8;k++)for(let r=0;r<2;r++){let a=spot(r*0.9-0.4,(k-3.5)*s.wide/8);disc(a.x,a.y,0.5,(k+r)%2?l.pale:l.deep);}
}`
  const soft=road==='water'||road==='ice'||neon
  return `// The camera, the ground, the road and what stands beside it.
function ground(){
  let l=s.look,p=${crew?'eyes9()':'s.p'},n=s.track.length,j=s.shake>0?sin(s.clock*2.3)*s.shake*0.03:0;
  backdrop('${look.backdrop}');
  ${spec.camera==='chase3d'?`let c=cos(s.eye),e=sin(s.eye);
  camera(p.x-c*8.4-e*j,4.1+p.up*0.5,p.y-e*8.4+c*j,p.x+c*7,0.9+p.up*0.4,p.y+e*7,s.fov);
  if(s.phase===0){let a=s.eye+0.5+sin(time*0.4)*0.4;camera(p.x+cos(a)*8.5,3,p.y+sin(a)*8.5,p.x,-0.6,p.y,50);}`:'camera(s.cx+j,25,s.cy+19+(s.phase?0:6),s.cx,0,s.cy-1.5+(s.phase?0:6),44);'}
  ${floors.length<2?`surface(${below(floor)}`:`let mat=${floors.map((name,k)=>k<floors.length-1?`s.floor===${k}?${below(name)}:`:below(name)).join('')};\n  surface(mat`},s.cx,${fall?-16:-0.3},s.cy,${spec.camera==='chase3d'?'460,0.5,460':'150,0.5,150'},l.ground);
  for(let j9=${spec.camera==='chase3d'?'-4;j9<27':'0;j9<n'};j9++){
    let k=${spec.camera==='chase3d'?'(p.k+j9+n)%n':'j9'},a=s.track[k],b=s.track[(k+1)%n];
    ${spec.camera==='high3d'?'if(abs(a[0]-s.cx)>42||a[1]-s.cy>16||a[1]-s.cy<-38)continue;':''}
    let x=(a[0]+b[0])/2,z=(a[1]+b[1])/2,yaw=-(a[2]+PI/2),long=s.gap+s.wide*(abs(a[3])+abs(s.track[(k+n-1)%n][3]))*0.5+0.1;
    box(x,${fall?-.42:.0},z,s.wide+${wall?1.2:1.7},${fall?.9:.1},long,k%2?l.kerb:abs(a[3])>0.09?l.pale:l.edge,yaw);
    ${soft?`surface('${road==='neon'?'glass':road}',x,0.05,z,s.wide,0.1,long,l.path,yaw);`:'box(x,0.05,z,s.wide,0.1,long,l.path,yaw);'}
    ${{asphalt:'if(k%2)box(x,0.11,z,0.22,0.02,s.gap*0.7,l.lane,yaw);',dirt:'box(x,0.105,z,s.wide*0.5,0.02,long,l.lane,yaw);',ice:'if(k%3===0)box(x,0.11,z,s.wide*0.6,0.02,0.18,l.lane,yaw+0.5);',
    water:'if(k%2)box(x,0.11,z,1.8,0.02,0.16,l.lane,yaw+sin(time+k)*0.3);',wood:'box(x,0.105,z,s.wide,0.03,0.16,l.lane,yaw);',neon:'box(x,0.12,z,0.16,0.04,long,l.accent,yaw);'}[road]}${when(wall||neon,`
    let c1=-sin(a[2])*(s.wide/2+0.35),c2=cos(a[2])*(s.wide/2+0.35);
    box(x+c1,${neon&&!wall?.2:.55},z+c2,0.4,${neon&&!wall?.2:1},long,${neon?'l.accent':'k%2?l.kerb:l.pale'},yaw);box(x-c1,${neon&&!wall?.2:.55},z-c2,0.4,${neon&&!wall?.2:1},long,${neon?'l.accent':'k%2?l.kerb:l.pale'},yaw);`)}${when(road==='water'&&!wall,`
    if(k%2){let c1=-sin(a[2])*(s.wide/2+0.5),c2=cos(a[2])*(s.wide/2+0.5);sphere(a[0]+c1,0.45,a[1]+c2,0.55,l.kerb);sphere(a[0]-c1,0.45,a[1]-c2,0.55,l.pale);}`)}
  }
  for(let q of s.signs)if(abs(q[0]-p.x)+abs(q[1]-p.y)<110){
    let c=cos(q[2]),e=sin(q[2]),side=q[3];
    box(q[0],1.5,q[1],3.6,1.5,0.2,l.deep,-(q[2]+PI/2));
    for(let k=-1;k<2;k++){let u=q[0]-e*k*1.05*1-c*0.14,v=q[1]+c*k*1.05-e*0.14;line(u+e*side*0.3,2,v-c*side*0.3,u-e*side*0.2,1.5,v+c*side*0.2,l.kerb,0.16);line(u+e*side*0.3,1,v-c*side*0.3,u-e*side*0.2,1.5,v+c*side*0.2,l.kerb,0.16);}
  }
  start9();
}
function beside(){
  let p=${crew?'eyes9()':'s.p'},c=cos(s.eye),e=sin(s.eye);
  for(let d of s.decor){
    let u=d.x-${spec.camera==='chase3d'?'p.x':'s.cx'},v=d.y-${spec.camera==='chase3d'?'p.y':'s.cy'};
    ${spec.camera==='chase3d'?'if(u*c+v*e<-10||abs(u)+abs(v)>150)continue;':'if(abs(u)>42||v>15||v<-40)continue;'}
    model(d.k,d.x,${fall?'d.z*0.5-3':'d.z*0.48'},d.y,d.z,d.c,d.r);
  }
}
function start9(){
  let l=s.look,a=spot(0,s.wide/2+1),b=spot(0,-s.wide/2-1),yaw=-(a.a+PI/2);
  cylinder(a.x,3,a.y,0.25,6,l.deep);cylinder(b.x,3,b.y,0.25,6,l.deep);
  box((a.x+b.x)/2,5.6,(a.y+b.y)/2,s.wide+2,1.3,0.35,l.accent,yaw);
  for(let k=0;k<8;k++){
    let q=spot(0,(k-3.5)*s.wide/8);
    box(q.x,0.13,q.y,s.wide/8,0.03,1.1,k%2?l.pale:l.deep,yaw);
    box(q.x,5.6,q.y,s.wide/8*0.9,0.9,0.4,k%2?l.pale:l.deep,yaw);
  }
}`
}

function sceneModule(spec:RaceSpec,crew:number){
  const flat=flatCamera(spec.camera),{rivals,traffic,goal,pads,blocks,prize,fuel}=spec
  const reach=flat?'abs(q.x-s.cx)<50&&abs(q.y-s.cy)<50':spec.camera==='chase3d'?'abs(q.x-p.x)+abs(q.y-p.y)<120':'abs(q.x-s.cx)<42&&abs(q.y-s.cy)<42'
  const placed=(kind:string)=>spec.maps?.some(map=>map.things.some(item=>item[0]===kind))
  const mines=has(spec,'mine')||rivals.some(item=>item.style==='tricky')
  return `// Everything on the road, back to front.
function scene(){
  let l=s.look,p=${crew?'eyes9()':'s.p'},room=${flat?14:12};
  for(let b of s.things){
    let q=b;
    if(b.on>0&&b.k!=='boost'&&b.k!=='ramp'&&b.k!=='slick'||!(${reach}))continue;
    let c=cos(b.a),e=sin(b.a);${when(pads.boost||placed('boost'),`
    if(b.k==='boost'){for(let k=0;k<2;k++){let x=b.x+c*(k*1.5-0.4),y=b.y+e*(k*1.5-0.4);stripe(x-c*0.9-e*1.3,y-e*0.9+c*1.3,x+c*0.5,y+e*0.5,s.clock%12<6===(k>0)?l.accent:l.pale,${flat?.42:.24});stripe(x-c*0.9+e*1.3,y-e*0.9-c*1.3,x+c*0.5,y+e*0.5,s.clock%12<6===(k>0)?l.accent:l.pale,${flat?.42:.24});}continue;}`)}${when(pads.slick||placed('slick'),`
    if(b.k==='slick'){disc(b.x,b.y,1.7,l.slick);disc(b.x+0.9,b.y+0.8,0.9,l.slick);disc(b.x-0.5,b.y-0.4,0.5,l.shine);continue;}`)}${when(pads.ramp||placed('ramp'),flat?`
    if(b.k==='ramp'){for(let k=0;k<4;k++)stripe(b.x+c*(k*0.8-1.2)-e*1.8,b.y+e*(k*0.8-1.2)+c*1.8,b.x+c*(k*0.8-1.2)+e*1.8,b.y+e*(k*0.8-1.2)-c*1.8,k===3?l.accent:k%2?l.kerb:l.pale,0.8);continue;}`:`
    if(b.k==='ramp'){box(b.x,0.45,b.y,3.8,0.16,3.4,l.kerb,-(b.a+PI/2),0.26);box(b.x+c*1.5,0.86,b.y+e*1.5,3.8,0.18,0.4,l.accent,-(b.a+PI/2),0.26);continue;}`)}${when(fuel==='box',flat?`
    if(b.k==='box'){orb(b.x,b.y,1.25+0.12*sin(time*5+b.d),l.accent,0);tag('?',b.x,b.y,26,l.onAccent);continue;}`:`
    if(b.k==='box'){box(b.x,1.3,b.y,1.6,1.6,1.6,l.accent,time*1.6+b.d,time);continue;}`)}${when(prize,`
    if(b.k==='prize'){stand(s.forms[s.prize.form],b.x,b.y,${flat?1.25:1},s.prize.a,s.prize.b,1,-PI/2,0,room,0.4+0.25*sin(time*4+b.d));continue;}`)}${when(blocks.length,`
    if(b.k==='block'){let z=s.blocks[b.n];stand(s.forms[z.form],b.x,b.y,${flat?1.45:1.25},z.a,z.b,1,b.a,0,room);}`)}
  }${when(goal==='deliver',`
  let q=s.stop;
  if(q){ring(q.x,q.y,3+0.4*sin(time*5),l.good);ring(q.x,q.y,1.8+0.4*sin(time*5),l.accent);${flat?'':'cylinder(q.x,6,q.y,0.22,12,l.good);'}stand(s.forms[s.prize.form],q.x,q.y,1.7,s.prize.a,s.prize.b,1,-PI/2,0,room,${flat?.5:2});}`)}
  beside();${when(mines,`
  for(let q of s.mines){orb(q.x,q.y,0.75,q.by?l.danger:l.accent,0);ring(q.x,q.y,1.3,q.by?l.danger:l.accent);}`)}${when(traffic.length,`
  for(let q of s.cars)if(q.off<=0&&${reach}){let z=s.drivers[q.n],t=s.forms[z.form];stand(t,q.x,q.y,1.55,z.a,z.b,t.turn||cos(q.a+s.rot)>=0?1:-1,q.a,0,room);}`)}${when(rivals.length,`
  for(let q of s.rivals)if(!q.end&&${reach}){let z=s.racers[q.n];stand(s.forms[z.form],q.x,q.y,1.6,z.a,z.b,1,q.a+q.whirl,q.spin>40?1:0,room);${goal==='race'?`if(abs(q.d-p.d)<30)tag(z.name,q.x,q.y${flat?'-2.6':''},14,l.pale);`:''}}`)}
  ${crew?`let e9=p;
  for(let p of s.team){
  let q=p;
  if(p.out||p.end||!(${reach.replaceAll('p.x)','e9.x)').replaceAll('p.y)','e9.y)')}))continue;
  if(p.id!==s.p.id)tag('P'+(p.id+1),p.x,p.y${flat?'-2.6':''},17,s.hues[p.id]);
  `:''}if(p.fall<=0||p.fall>10){
    let size=${flat?'1.65*(1+p.up*0.09)*(p.fall>0?p.fall/34:1)':'1.65'},lean=p.slide>0?p.st*0.5:p.st*0.1;
    if(p.boost>0)for(let k=0;k<3;k++)orb(p.x-cos(p.a)*(1.7+k*0.8)+sin(time*50+k)*0.2,p.y-sin(p.a)*(1.7+k*0.8),0.55-k*0.13,k%2?l.pale:l.accent,0.2+p.up);
    if(p.safe%8<5)stand(s.forms[s.hero.form],p.x,p.y,size,${crew?'p.a9,p.b9':'s.hero.a,s.hero.b'},1,p.a+p.whirl+lean,0,20,p.up${flat?'*0.5':'-(p.fall>0?(34-p.fall)*0.4:0)'});
    if(p.ward>0)ring(p.x,p.y,2.4+0.1*sin(time*9),p.ward<40&&s.clock%8<4?l.pale:l.good);
  }${when(crew,'\n  }')}${when(has(spec,'shot'),`
  for(let q of s.shots)if(q.t>0)orb(q.x,q.y,0.7,l.accent,0.3);`)}
  ownDraw();
  sparks();
}`
}

const cupLines=(spec:RaceSpec,crew:number)=>spec.cup?cupPanel(spec,crew)+'\n':''
function panelModule(spec:RaceSpec,crew:number){
  const {goal,twist,camera}=spec,clock=timed(spec),hearts=fragile(spec),box=spec.fuel==='box'
  const button=twist.rule.on==='button'||!!twist.code?.step.some(line=>line.includes('s.push'))
  const count=goal==='collect'||goal==='deliver'
  const how=`'← → '+s.w.steer+' · ↓ '+s.w.brake+' · Space '+s.powers[0]${button?"+' · '+s.w.own":''}`
  return `// Readouts, the start, the title and the end.
function panel(){
  let l=s.look,p=s.p;
  if(s.phase===0){titleCard();return;}${when(spec.cup,`
  if(s.phase===3){pitCard();return;}
  if(s.phase===2){cupEnd();return;}`)}
  rect(14,12,232,${goal==='race'||hearts?152:146},l.panel,18);
  ${goal==='race'?`text(${crew?'(s.p.end?s.at9:rank())':'rank()'}+'',28,46,44,l.accent,'left');text('/ '+(s.racers.length+${crew||1}),64,54,20,l.soft,'left');text(s.w.lap+' '+min(s.laps,s.lap+1)+' / '+s.laps,232,46,20,l.ink,'right');`:
    count?"text(s.got+' / '+s.count,28,44,30,l.accent,'left');text('♥ '+s.hp,232,44,24,s.hp>1?l.good:l.danger,'right');":
    hearts?"text(s.w.lap+' '+min(s.laps,s.lap+1)+' / '+s.laps,28,44,22,l.ink,'left');text('♥ '+s.hp,232,44,26,s.hp>1?l.good:l.danger,'right');":
    "text(s.w.lap+' '+min(s.laps,s.lap+1)+' / '+s.laps,28,44,24,l.ink,'left');"}
  gauge(28,86,204,s.fuel,${box?"s.fuel>=1?s.powers[s.hold9]:'?'":'s.powers[0]'},l.accent,s.fuel>=1);
  gauge(28,124,204,s.tw.fill,${quote(twist.name)},l.good,s.tw.fill>=1);
  let t=${clock?'s.left':'s.ticks'},c=floor(t/30);
  rect(412,12,136,44,l.panel,16);text(floor(c/60)+':'+(c%60<10?'0':'')+c%60,480,36,26,${clock?'s.left<300&&s.clock%30<15?l.danger:l.ink':'l.ink'});${when(spec.cup,'\n  '+roundLine)}
  // The map of the track.
  rect(806,12,142,108,l.panel,18);
  let m=s.map,n=m.length;
  for(let k=0;k<n;k+=2)line(m[k],m[k+1],m[(k+2)%n],m[(k+3)%n],l.soft,4);
  ${goal==='deliver'?'if(s.stop)onMap(s.stop,5,l.good);':''}${spec.rivals.length?'for(let r of s.rivals)if(!r.end)onMap(r,3.5,s.racers[r.n].a);':''}${when(crew,'\n  for(let q of s.team)if(!q.out&&!q.end&&q.id!==p.id)onMap(q,4.5,s.hues[q.id]);')}
  onMap(p,5,l.accent);circle(s.mx+p.x*s.mz,s.my+p.y*s.mz,2,l.pale);
  rect(820,480,128,46,l.panel,16);text(max(0,round(hypot(p.vx,p.vy)*210))+'',888,504,26,p.boost>0?l.accent:l.ink,'right');text(s.w.speed,896,506,14,l.soft,'left');${when(goal==='deliver',`
  // Which way to go.
  if(s.stop&&s.phase===1){
    let q=s.stop,a=atan2(q.y-p.y,q.x-p.x)${camera==='chase3d'?'-s.eye-PI/2':camera==='turn2d'?'+s.rot':''},x=480+cos(a)*13,y=92+sin(a)*13;
    circle(480,92,30,l.panel);triangle(x+cos(a)*12,y+sin(a)*12,x+cos(a+2.3)*15,y+sin(a+2.3)*15,x+cos(a-2.3)*15,y+sin(a-2.3)*15,l.good);
  }`)}
  toast(${goal==='deliver'?150:104});${when(crew,'\n  mates();')}
  if(s.go>0&&s.phase===1)for(let k=0;k<3;k++){circle(400+k*80,190,30,l.deep);circle(400+k*80,190,24,s.go<75-k*25?l.good:l.dark);}
  if(s.phase===2)endCard(${goal==='race'?`s.at9?s.w.place+' '+s.at9+' / '+(s.racers.length+${crew||1}):''`:count?"s.got+' / '+s.count":"s.w.lap+' '+min(s.lap,s.laps)+' / '+s.laps"});
}
function onMap(q,r,color){circle(s.mx+q.x*s.mz,s.my+q.y*s.mz,r,color);}
${when(spec.cup,cupLines(spec,crew))}${cardSource(spec,how)}${when(crew,'\n'+matesSource(versus(spec)?"rank9(q)+'.'":"'♥'+q.mine.hp"))}`
}
export const viewModules=(spec:RaceSpec,crew=0)=>[
  {id:'places',source:placesModule(spec,crew)},{id:'ground',source:trackView(spec,crew)},
  {id:'scene',source:sceneModule(spec,crew)},{id:'panel',source:panelModule(spec,crew)}]
