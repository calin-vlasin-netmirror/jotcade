import {matesSource} from '../crew'
import {awayFrom} from './engine'
import {flatCamera,type ActionSpec} from './types'

const when=(test:unknown,text:string)=>test?text:''
const side=(spec:ActionSpec)=>spec.camera==='side2d'
const scroll=(spec:ActionSpec)=>spec.camera.startsWith('scroll')

// `ox,oy` is the corner of the view in the field, so patterns stay on the ground.
const cells=(w:number,h:number,body:string)=>`for(let c=floor(ox/${w});c*${w}<ox+960;c++)for(let r=floor(oy/${h});r*${h}<oy+540;r++){
    let x=c*${w}-ox,y=r*${h}-oy,h=abs(c*73+r*151)%17;
    ${body}
  }`
const floors:Record<ActionSpec['look']['floor'],string>={
  grid:`for(let k=0;k<13;k++){let x=k*80-(ox%80+80)%80;line(x,0,x,540,l.pattern,2);}
  for(let k=0;k<8;k++){let y=k*80-(oy%80+80)%80;line(0,y,960,y,l.pattern,2);}`,
  tiles:cells(110,110,"if((c+r)%2===0)rect(x,y,110,110,l.pattern);if(h===3)rect(x+40,y+40,30,30,l.ground,6);"),
  tufts:cells(124,104,"if(h<13){let u=x+h*7,v=y+h*5%90;line(u,v,u-5,v-13,l.pattern,4);line(u+6,v,u+9,v-16,l.pattern,4);if(h<4)circle(u+22,v-6,5,l.accent+'88');}"),
  planks:`for(let r=floor(oy/62);r*62<oy+540;r++){
    let y=r*62-oy;line(0,y,960,y,l.pattern,3);
    for(let c=floor(ox/260);c*260<ox+960;c++){let x=c*260+abs(r)%2*130-ox;line(x,y,x,y+62,l.pattern,3);circle(x+12,y+14,2.5,l.pattern);}
  }`,
  waves:cells(150,66,"let w=sin(time*1.6+c+r*0.8)*8;line(x+w,y+20,x+38+w,y+11,l.pattern,4);line(x+38+w,y+11,x+76+w,y+20,l.pattern,4);"),
  cracks:cells(190,150,"let u=x+h*6,v=y+h*4;line(u,v,u+34,v+22,l.pattern,4);line(u+34,v+22,u+26,v+58,l.pattern,4);if(h%3===0)line(u+34,v+22,u+84,v+18,l.accent+'66',3);"),
  rings:`for(let k=6;k>0;k--)circle(s.fw/2-ox,s.fh/2-oy,k*k*17+30,k%2?l.pattern:l.ground);
  for(let k=0;k<12;k++){let a=k*0.5236;line(s.fw/2-ox+cos(a)*300,s.fh/2-oy+sin(a)*300,s.fw/2-ox+cos(a)*620,s.fh/2-oy+sin(a)*620,l.pattern,4);}`,
  stars:`for(let k=0;k<54;k++){
    let far=1+k%3,x=((k*197-ox*far*0.3)%980+980)%980,y=((k*k*31-oy*far*0.33)%560+560)%560;
    circle(x,y,far*0.9,k%7?l.pattern:l.accent);
  }`,
  streets:cells(250,210,"rect(x+34,y+34,182,142,l.pattern,14);if(h%2)rect(x+54,y+54,60,46,l.ground,8);line(x+16,y+20,x+16,y+60,l.accent+'77',4);line(x+60,y+14,x+110,y+14,l.accent+'77',4);"),
  dots:cells(88,88,"circle(x+abs(r)%2*44,y+44,h<3?9:4,l.pattern);"),
}
const materials:Record<ActionSpec['look']['floor'],string>={grid:'metal',tiles:'stone',tufts:'moss',planks:'wood',waves:'water',cracks:'stone',rings:'stone',stars:'glass',streets:'metal',dots:'sand'}

const colors="q[2]===0?a:q[2]===1?b:q[2]===2?s.look.deep:q[2]===3?s.look.pale:q[2]"
const motion=`let m=q[1],mx=0,my=0,g=1;
    if(m===1)my=sin(t*0.5)*0.07;
    else if(m===2)my=sin(t*1.7)*0.13;
    else if(m===3){mx=cos(t*2)*0.09;my=sin(t*2)*0.09;}
    else if(m===4)g=1+sin(t*0.7)*0.08;
    else if(m===5)my=sin(t+q[3]*6)*0.13;`
/** Draws a flat body from its parts. The puzzle base uses it too. */
export const flatFigure=`// Bodies in s.forms: rows of [shape, motion, colour, numbers].
function figure(rows,x,y,r,a,b,face,head,turn,flash,edge,room){
  let t=time*9+x*0.02,c=turn?cos(head+PI/2):1,n=turn?sin(head+PI/2):0;
  for(let j=0;j<rows.length&&j<room;j++){
    let q=rows[j];
    let ink=edge?s.look.deep:flash?'#ffffff':${colors};
    ${motion}
    let px=(q[3]+mx)*face,py=q[4]+my,k=q[0];
    if(k===3){px=q[3]*face;py=q[4];}
    let u=x+(px*c-py*n)*r,v=y+(px*n+py*c)*r;
    if(k===0)circle(u,v,q[5]*r*g+edge,ink);
    else if(k===1){
      if(turn){
        let w=q[5],h=q[6],lx=w>h?(w-h)/2*r:0,ly=h>w?(h-w)/2*r:0;
        line(u-lx*c+ly*n,v-lx*n-ly*c,u+lx*c-ly*n,v+lx*n+ly*c,ink,min(w,h)*r+edge*2);
      }else rect(u-q[5]*r/2-edge,v-q[6]*r/2-edge,q[5]*r+edge*2,q[6]*r+edge*2,ink,q[7]*r);
    }else if(k===2){
      let qx=(q[5]+mx)*face,qy=q[6]+my,wx=(q[7]+mx)*face,wy=q[8]+my;
      if(edge){let e=1+edge/r*1.6,gx=(px+qx+wx)/3,gy=(py+qy+wy)/3;px=gx+(px-gx)*e;py=gy+(py-gy)*e;qx=gx+(qx-gx)*e;qy=gy+(qy-gy)*e;wx=gx+(wx-gx)*e;wy=gy+(wy-gy)*e;}
      triangle(x+(px*c-py*n)*r,y+(px*n+py*c)*r,x+(qx*c-qy*n)*r,y+(qx*n+qy*c)*r,x+(wx*c-wy*n)*r,y+(wx*n+wy*c)*r,ink);
    }else{
      let qx=(q[5]+mx)*face,qy=q[6]+my;
      line(u,v,x+(qx*c-qy*n)*r,y+(qx*n+qy*c)*r,ink,q[7]*r+edge*2);
    }
  }
}
`
/** The same body in 3D. The building base uses it too. */
export const solidFigure=`// Bodies in s.forms: rows of [shape, motion, colour, numbers, depth].
function figure(rows,x,z,r,a,b,face,head,turn,flash,lift,room){
  let t=time*9+x,yaw=turn?-(head+PI/2):0,c=cos(-yaw),n=sin(-yaw);
  for(let j=0;j<rows.length&&j<room;j++){
    let q=rows[j];
    let ink=flash?'#ffffff':${colors};
    ${motion}
    let k=q[0],e=q[q.length-1]*r,px=(q[3]+mx)*face,py=q[4]+my;
    if(k===3){px=q[3]*face;py=q[4];}
    let qx=k===2||k===3?(q[5]+mx)*face:0,qy=k===2||k===3?q[6]+my:0;
    if(turn){
      let u=x+(px*c-py*n)*r,v=z+(px*n+py*c)*r,y=lift+e;
      if(k===0)sphere(u,y,v,q[5]*r*g,ink);
      else if(k===1)box(u,y,v,q[5]*r,min(q[5],q[6])*r*0.6,q[6]*r,ink,yaw);
      else if(k===3)line(u,y,v,x+(qx*c-qy*n)*r,y,z+(qx*n+qy*c)*r,ink,q[7]*r);
      else{
        let mxx=(px+qx)/2,myy=(py+qy)/2,wx=(q[7]+mx)*face,wy=q[8]+my,dx=(wx-mxx)*c-(wy-myy)*n,dz=(wx-mxx)*n+(wy-myy)*c;
        cone(x+((mxx+wx)/2*c-(myy+wy)/2*n)*r,y,z+((mxx+wx)/2*n+(myy+wy)/2*c)*r,hypot(qx-px,qy-py)/2*r,hypot(dx,dz)*r,ink,atan2(dx,dz),PI/2,0);
      }
    }else{
      let u=x+px*r,y=lift+(1-py)*r,v=z+e;
      if(k===0)sphere(u,y,v,q[5]*r*g,ink);
      else if(k===1)box(u,y,v,q[5]*r,q[6]*r,min(q[5],q[6])*r*0.8,ink);
      else if(k===3)line(u,y,v,x+qx*r,lift+(1-qy)*r,v,ink,q[7]*r);
      else{
        let mxx=(px+qx)/2,myy=(py+qy)/2,wx=(q[7]+mx)*face,wy=q[8]+my,dx=wx-mxx,dy=myy-wy;
        cone(x+(mxx+wx)/2*r,lift+(1-(myy+wy)/2)*r,v,hypot(qx-px,qy-py)/2*r,hypot(dx,dy)*r,ink,0,0,-atan2(dx,dy));
      }
    }
  }
}
`
/** Draws a body from its parts, the same data in both dimensions. */
function castModule(spec:ActionSpec){
  if(flatCamera(spec.camera))return `${flatFigure}// room is how many parts may be drawn, so a full field stays fast.
function actor(form,x,y,r,a,b,face,head,flash,room){
  room=room||20;
  x=seenX(x);y=seenY(y);
  if(x<-90||x>1050||y<-90||y>630)return;
${{neon:"  if(room>8){circle(x,y,r*2.1,a+'1f');circle(x,y,r*1.65,a+'30');}",flat:"  circle(x,y+r*0.95,r*0.8,'#00000030');",
    ink:'',shade:"  circle(x+r*0.34,y+r*0.76,r*1.15,'#00000038');"}[spec.look.finish]}
  if(form.k){sprite(form.k,x,y,r*3,flash?'#ffffff':a,form.turn?head+PI/2:0);return;}
${when(spec.look.finish==='ink','  if(room>15)figure(form.rows,x,y,r*1.32,a,b,face,head,form.turn,0,3,room);\n')}  figure(form.rows,x,y,r*1.32,a,b,face,head,form.turn,flash,0,room);
}
function orb(x,y,r,color,lift){
  x=seenX(x);y=seenY(y)-(lift||0);
  ${when(spec.look.finish==='neon',"if(color.length<8)circle(x,y,r*2,color+'38');")}circle(x,y,r,color);
}
function glow(x,y,r,color){circle(seenX(x),seenY(y),r,color+'66');}
function mark(x,y,r,color){
  x=seenX(x);y=seenY(y);
  let n=r>150?22:r>62?12:8;
  for(let k=0;k<n;k++)line(x+cos(k*6.283/n)*r,y+sin(k*6.283/n)*r,x+cos((k+0.7)*6.283/n)*r,y+sin((k+0.7)*6.283/n)*r,color,3);
}
function tether(x1,y1,x2,y2,color,width){line(seenX(x1),seenY(y1),seenX(x2),seenY(y2),color,width||3);}
function tag(words,x,y,size,color){text(words,clamp(seenX(x),40,920),max(96,seenY(y)),size,color);}`
  return `${solidFigure}// room is how many parts may be drawn, so a full field stays fast.
function actor(form,x,y,r,a,b,face,head,flash,room){
  room=room||20;
  let u=landX(x),v=landZ(y),e=r*${scroll(spec)?.046:.04};
  cylinder(u,0.02,v,e*0.9,0.02,s.look.deep);
  if(form.lib){model(form.k,u,e*1.4,v,e*2.8,a,form.lib===2?PI:-(head+PI/2),flash?'hit':'');return;}
  if(form.k){model(form.k,u,e*1.15,v,e*2.3,flash?'#ffffff':a,-(head+PI/2));return;}
  figure(form.rows,u,v,e,a,b,face,head,form.turn,flash,form.turn?0.5:0.05,room);
}
function orb(x,y,r,color,lift){sphere(landX(x),0.5+(lift||0)*0.025,landZ(y),r*0.028,color);}
function glow(x,y,r,color){cylinder(landX(x),0.05,landZ(y),r*0.03,0.03,color);}
function mark(x,y,r,color){
  let u=landX(x),v=landZ(y),e=r*0.025,n=r>150?22:r>62?12:8;
  for(let k=0;k<n;k++)line(u+cos(k*6.283/n)*e,0.07,v+sin(k*6.283/n)*e,u+cos((k+0.75)*6.283/n)*e,0.07,v+sin((k+0.75)*6.283/n)*e,color,0.06);
}
function tether(x1,y1,x2,y2,color,width){
  if(abs(x1-x2)+abs(y1-y2)>1)line(landX(x1),0.5,landZ(y1),landX(x2),0.5,landZ(y2),color,(width||3)*0.025);
}
function tag(words,x,y,size,color){worldLabel(words,landX(x),1.7,landZ(y),size,color);}`
}

function groundModule(spec:ActionSpec,crew:number){
  const {look}=spec
  if(side(spec))return `// The world behind the action.
function ground(){
  let l=s.look;
  backdrop('${look.backdrop}');
  let ox=s.cx-s.jx,oy=s.cy-s.jy;
  for(let d of s.decor)if(abs(d.x-ox-480)<620)sprite(d.k,d.x-ox,s.fh-62-d.z*0.42-oy,d.z,d.c);
  for(let b of s.shelves){
    let x=b.x-ox,y=b.y-oy;
    if(x>980||x+b.w<-20)continue;
    let deep=b.y>s.fh-90?90:26;
    rect(x,y,b.w,deep,l.ground,b.y>s.fh-90?0:9);rect(x,y,b.w,8,l.pattern,4);
    if(deep===26)for(let k=30;k<b.w-10;k+=60)rect(x+k-9,y+13,18,6,l.pattern,3);
  }
}`
  if(flatCamera(spec.camera))return `// The ground, its pattern and the things standing on it.
function ground(){
  let l=s.look;
  clear(l.ground);
  let ox=s.cx-s.jx,oy=${scroll(spec)?'-s.road':'s.cy'}-s.jy;
  ${floors[look.floor]}
  for(let d of s.decor){
    let x=d.x-ox,y=${scroll(spec)?'((d.y+s.road)%760+760)%760-110':'d.y-oy'};
    if(x>-70&&x<1030&&y>-70&&y<610){circle(x+4,y+d.z*0.34,d.z*0.33,'#00000030');sprite(d.k,x,y,d.z,d.c);}
  }${when(!scroll(spec),`
  let wall=l.deep;
  if(ox<0)rect(0,0,-ox,540,wall);if(oy<0)rect(0,0,960,-oy,wall);
  if(ox+960>s.fw)rect(s.fw-ox,0,ox+960-s.fw,540,wall);if(oy+540>s.fh)rect(0,s.fh-oy,960,oy+540-s.fh,wall);
  line(-ox,-oy,s.fw-ox,-oy,l.accent,6);line(-ox,s.fh-oy,s.fw-ox,s.fh-oy,l.accent,6);line(-ox,-oy,-ox,s.fh-oy,l.accent,6);line(s.fw-ox,-oy,s.fw-ox,s.fh-oy,l.accent,6);`)}
}`
  const camera=scroll(spec)?
    'camera(landX(p.x)*0.78+s.jx*0.02,7.6+s.jy*0.02,landZ(470)+6.4,landX(p.x)*0.78,0.4,landZ(215),54);':
    'camera(landX(p.x)+s.jx*0.02,13.6+s.jy*0.02,landZ(p.y)+10.9,landX(p.x),0.3,landZ(p.y)-2.2,37);'
  return `// The camera, the ground and the things standing on it.
function ground(){
  let l=s.look,p=${crew?'eyes9()':'s.p'};
  backdrop('${look.backdrop}');
  ${camera}
${scroll(spec)?`  surface('${materials[look.floor]}',0,-0.25,-24,30,0.5,84,l.ground);
  for(let k=0;k<13;k++){let z=10-(k*6.5-(s.road*0.055)%6.5);box(0,0.02,z,30,0.04,0.3,l.pattern);}
  for(let d of s.decor){
    let z=12-((d.y*0.1-s.road*0.055)%84+84)%84;
    model(d.k,(d.x>480?1:-1)*(13+d.z*0.06),d.z*0.03,z,d.z*0.06,d.c,d.x>480?PI/2:-PI/2);
  }
  box(-12.4,0.14,-24,0.24,0.28,84,l.accent);box(12.4,0.14,-24,0.24,0.28,84,l.accent);`:
`  let w=s.fw*0.025,h=s.fh*0.025;
  surface('${materials[look.floor]}',0,-0.25,0,w+13,0.5,h+13,l.ground);
  ${look.floor==='rings'?"for(let k=5;k>0;k--)cylinder(0,0.006*(7-k),0,k*2.6,0.02,k%2?l.pattern:l.ground);":
    look.floor==='tiles'||look.floor==='streets'?"for(let c=0;c<8;c++)for(let r=0;r<5;r++)if((c+r)%2===0)box((c-3.5)*w/8,0.01,(r-2)*h/5,w/8-0.12,0.03,h/5-0.12,l.pattern);":
    look.floor==='tufts'?"box(0,0.01,0,w,0.03,2.3,l.path);box(0,0.012,0,2.3,0.03,h,l.path);cylinder(0,0.02,0,3.1,0.03,l.path);for(let k=0;k<30;k++){let x=(k*37%100/100-0.49)*w*0.96,z=(k*61%100/100-0.49)*h*0.94;if(abs(x)>1.5&&abs(z)>1.5){cone(x,0.15,z,0.07,0.34,l.leaf);cone(x+0.14,0.1,z+0.05,0.06,0.24,l.leaf);}}":
    "for(let k=1;k<10;k++)box((k-5)*w/10,0.01,0,0.07,0.03,h,l.pattern);for(let k=1;k<7;k++)box(0,0.01,(k-3.5)*h/7,w,0.03,0.07,l.pattern);"}
  for(let d of s.decor)model(d.k,landX(d.x),d.z*0.017,landZ(d.y),d.z*0.034,d.c,d.a);
  box(0,0.25,-h/2,w,0.5,0.3,l.accent);box(0,0.12,h/2,w,0.24,0.3,l.accent);box(-w/2,0.25,0,0.3,0.5,h,l.accent);box(w/2,0.25,0,0.3,0.5,h,l.accent);`}
}`
}

function actionModule(spec:ActionSpec,crew:number){
  const flat=flatCamera(spec.camera),{goal,field,hero}=spec
  return `// Everything that moves, back to front.
function scene(){
  let l=s.look,p=s.p;${when(field==='pillars'&&!side(spec),flat?`
  for(let b of s.rocks){let x=seenX(b.x),y=seenY(b.y);circle(x+6,y+12,b.r,'#00000038');circle(x,y,b.r,l.deep);circle(x-4,y-6,b.r*0.82,l.pattern);circle(x-9,y-12,b.r*0.4,l.accent+'55');}`:`
  for(let b of s.rocks){cylinder(landX(b.x),0.9,landZ(b.y),b.r*0.025,1.8,l.pattern);cylinder(landX(b.x),1.84,landZ(b.y),b.r*0.028,0.12,l.accent);}`)}${when(field==='shrinking'&&!side(spec),`
  mark(s.fw/2,s.fh/2,s.ring,l.danger);`)}
  for(let z of s.zones){
    if(z.k==='mark'){mark(z.x,z.y,z.r,l.danger);${flat?"orb(z.x,z.y,z.r*z.t/z.n*0.5,l.danger+'70',0);":'glow(z.x,z.y,z.r*z.t/z.n*0.8,l.danger);'}}
    else if(z.k==='pool'){${flat?"circle(seenX(z.x),seenY(z.y),z.r,l.danger+'66');circle(seenX(z.x)+sin(time*2)*6,seenY(z.y),z.r*0.66,l.danger+'99');":"cylinder(landX(z.x),0.05,landZ(z.y),z.r*0.025,0.06,l.danger);"}}
    else if(z.k==='fire'){orb(z.x,z.y,z.r*(0.5+0.2*sin(time*14+z.t)),l.danger,6);orb(z.x,z.y,z.r*0.3,l.accent,10);}
    else if(z.k==='well'){mark(z.x,z.y,z.r*(1-z.t%20/26),l.accent);orb(z.x,z.y,18,l.deep,0);}
    else if(z.k==='turret'){mark(z.x,z.y,22,l.good);orb(z.x,z.y,14,l.good,8);orb(z.x,z.y,7,l.ink,20);}
    else{orb(z.x,z.y,10,l.shot,0);if(z.t%20<8)orb(z.x,z.y,5,l.danger,8);}
  }${when(goal==='defend',`
  let h=s.home;
  mark(h.x,h.y,h.r+14,h.hp>h.max*0.35?l.good:l.danger);
  actor(s.forms[s.homeForm],h.x,h.y,h.r,h.a,h.b,1,-PI/2,h.flash);`)}
  for(let o of s.drops){
    let lift=6+4*sin(time*5+o.x);
    if(o.k===2)actor(s.forms[s.relicForm],o.x,o.y-lift,15,s.relicColor,l.accent,1,-PI/2,o.t>440&&o.t%10<5?1:0);
    else if(o.k===1){${flat?"sprite('heart',seenX(o.x),seenY(o.y)-lift,28,l.good);":"orb(o.x-5,o.y,8,l.good,lift+4);orb(o.x+5,o.y,8,l.good,lift+4);orb(o.x,o.y,7,l.good,lift-6);"}}
    else orb(o.x,o.y,6,l.accent,lift);
  }
  let busy=${260+crew*34}+s.shots.length*2+s.darts.length*2+s.drops.length*2+s.zones.length*7,crowd=max(1,s.foes.length);
  for(let q of s.fx)busy+=q.k===1&&q.t<q.n?(q.r>150?22:12):1;
  let room=clamp(floor(min(580-busy,320)/crowd)-1,3,20);
  for(let f of s.foes){
    let q=f.at===-2?s.chief:f.at<0?s.mini:s.kinds[f.at],big=f.born>0?1-f.born/40:1;
    if(f.veil){orb(f.x,f.y,6,q.color,0);continue;}
    if(f.wind)glow(f.x,f.y,f.r*1.3+9,l.danger);
    if(f.beam)for(let k=0;k<2;k++)tether(f.x,f.y,f.x+cos(f.a+k*3.142)*460,f.y+sin(f.a+k*3.142)*460,l.danger+'${flat?"'+(f.beam>1?'':'55')+'":''}',f.beam>1?14:4);
    actor(s.forms[q.form],f.x,f.y,f.r*big,q.color,q.trim,f.face,f.head||1.57,f.flash>1||f.wind&&s.clock%8<3?1:0,f.boss?20:room);
    if(!f.boss&&f.hp<f.max&&f.r>24)${flat?"meter(seenX(f.x)-24,seenY(f.y)-f.r-14,48,f.hp,f.max,l.danger);":"line(landX(f.x)-0.6,f.r*0.075,landZ(f.y),landX(f.x)-0.6+1.2*max(0.02,f.hp/f.max),f.r*0.075,landZ(f.y),l.danger,0.09);"}
  }
${heroDraw(spec,crew)}
  for(let o of s.shots){
    if(o.k==='o'){tether(o.x-cos(s.clock*0.7)*o.r,o.y-sin(s.clock*0.7)*o.r,o.x+cos(s.clock*0.7)*o.r,o.y+sin(s.clock*0.7)*o.r,l.shot,7);}
    else if(o.k==='r')orb(o.x,o.y,o.r,l.accent,0);
    else{tether(o.x-cos(o.a)*o.v*1.1,o.y-sin(o.a)*o.v*1.1,o.x,o.y,l.shot,o.r*1.1);}
  }
  for(let o of s.darts){orb(o.x,o.y,o.r,l.danger,0);${flat?'circle(seenX(o.x),seenY(o.y),o.r*0.45,l.pale);':''}}
  for(let q of s.fx){
    let a=q.t/q.n;
    if(a>=1)continue;
    if(q.k===1)mark(q.x,q.y,q.r*(0.3+0.7*a),q.c);
    else if(q.k===2)tag(q.r,q.x,q.y-a*26,22,q.c);
    else if(q.k===3)tether(q.x,q.y,q.r,q.q,q.c,6*(1-a)+1);
    else ${flat?"burst(seenX(q.x),seenY(q.y),a,q.c,q.r,q.k===4?6:9);":"burst3D(landX(q.x),0.6,landZ(q.y),a,q.c,q.r*0.025,q.k===4?6:9);"}
  }
  twistDraw();
}`
}
function heroDraw(spec:ActionSpec,crew:number){
  const one=`  if(s.lure){mark(s.lure.x,s.lure.y,26,l.accent);actor(s.forms[0],s.lure.x,s.lure.y,p.r*0.9,l.accent,l.ink,1,0,0);}
  if(p.down<=0&&(p.safe%6<4||p.shell>0)){
    actor(s.forms[0],p.x,p.y,p.r,s.heroColor,s.heroTrim,p.face,${!side(spec)&&!scroll(spec)?'s.open?p.aim:p.ang':scroll(spec)?'-PI/2+clamp(p.vx*0.05,-0.4,0.4)':'p.ang'},p.safe>34?1:0);
    if(p.ward>0||p.shell>0)mark(p.x,p.y,p.r+12,p.shell>0?l.accent:l.good);
  }
${weaponDraw(spec)}`
  if(!crew)return one
  return `  for(let p of s.team){
  if(p.out)continue;
  let m=p.mine;
${one.replace(/\bs\.(lure|open|ray|arms|spin|slash|slashAt|slashFar|power)\b/g,'m.$1').replace('s.heroColor,s.heroTrim','p.a9,p.b9')}
  if(s.phase===1&&p.down<=0)tag(p.id===s.p.id?'▼':'P'+(p.id+1),p.x,p.y-p.r-16,p.id===s.p.id?15:17,s.hues[p.id]);
  }`
}
function weaponDraw(spec:ActionSpec){
  const used=[spec.hero.weapon,...spec.cards.map(c=>c.id)]
  return [
    used.includes('beam')?"  if(s.ray&&s.phase===1){tether(p.x,p.y,p.x+cos(p.aim)*s.ray,p.y+sin(p.aim)*s.ray,l.shot,9*s.power.size+2*sin(time*40));tether(p.x,p.y,p.x+cos(p.aim)*s.ray,p.y+sin(p.aim)*s.ray,l.pale,3);}":'',
    used.includes('blades')?"  for(let a of s.arms)if(a.k==='blades'&&p.down<=0){\n    let n=2+a.lv+s.power.more;\n    for(let j=0;j<n;j++){let g=s.spin+j*6.283/n;tether(p.x+cos(g)*66,p.y+sin(g)*66,p.x+cos(g+0.12)*102,p.y+sin(g+0.12)*102,l.shot,8*s.power.size);}\n  }":'',
    used.includes('swing')?"  if(s.slash>0)for(let k=0;k<7;k++){let g=s.slashAt-1+k*0.29;tether(p.x+cos(g)*s.slashFar,p.y+sin(g)*s.slashFar,p.x+cos(g+0.29)*s.slashFar,p.y+sin(g+0.29)*s.slashFar,l.shot,s.slash*2);}":'',
  ].filter(Boolean).join('\n')
}

function panelModule(spec:ActionSpec,crew:number){
  // In the side view the player stands at the bottom, so nothing may cover it.
  const {goal}=spec,hud=side(spec)&&spec.look.hud==='bottom'?'bar':spec.look.hud
  const place=side(spec)&&hud==='corners'?{hp:[30,22],mid:480,score:[930,34],skill:[30,54],twist:[758,96],strip:'rect(14,10,300,66,l.panel,16);rect(744,66,202,54,l.panel,16);rect(800,12,146,44,l.panel,14);rect(400,12,160,44,l.panel,14);'}:{bar:{hp:[30,22],mid:480,score:[930,34],skill:[30,52],twist:[748,58],strip:'rect(14,10,932,64,l.panel,16);'},
    corners:{hp:[30,474],mid:480,score:[930,34],skill:[30,506],twist:[748,500],strip:'rect(14,460,300,66,l.panel,16);rect(730,470,216,56,l.panel,16);rect(800,12,146,44,l.panel,14);rect(400,12,160,44,l.panel,14);'},
    bottom:{hp:[40,484],mid:480,score:[920,494],skill:[40,512],twist:[590,508],strip:'rect(14,468,932,60,l.panel,18);'}}[hud]
  const midY=hud==='bottom'?496:34
  const mates=crew?'\n'+matesSource("'♥'+q.hp",14,side(spec)?84:hud==='corners'?420:hud==='bottom'?428:498,awayFrom(spec)):''
  return `// Readouts, the title card and the upgrade cards.
function panel(){
  let l=s.look,p=s.p;
  if(s.phase===0){titleCard();return;}
  ${place.strip}
  let pips=min(12,p.max);
  for(let k=0;k<pips;k++)rect(${place.hp[0]}+k*21,${place.hp[1]},17,17,k<p.hp?l.good:l.deep,5);
  rect(${place.skill[0]},${place.skill[1]},150,8,l.deep,4);
  rect(${place.skill[0]},${place.skill[1]},max(4,150*(1-p.cool/max(1,p.full))),8,p.cool>0?l.pattern:l.accent,4);
  text(${JSON.stringify(spec.hero.skillName)},${place.skill[0]+160},${place.skill[1]+3},16,p.cool>0?l.soft:l.accent,'left');
  text(${goal==='survive'?"ceil(s.left/30)+' s'":goal==='harvest'?"s.relics+' / '+s.want":"s.w.wave+' '+s.wave+' / '+s.waves"},${place.mid},${midY},24,l.ink);
  text(''+s.points,${place.score[0]},${place.score[1]},24,l.accent,'right');
  if(s.tw.fill!==undefined){
    rect(${place.twist[0]},${place.twist[1]},180,8,l.deep,4);rect(${place.twist[0]},${place.twist[1]},max(4,180*clamp(s.tw.fill,0,1)),8,s.tw.fill>=1&&s.clock%16<8?l.ink:l.good,4);
    text(${JSON.stringify(spec.twist.name)},${place.twist[0]+(hud==='bar'?-8:0)},${place.twist[1]+(hud==='bar'?3:-13)},15,l.soft,${hud==='bar'?"'right'":"'left'"});
  }${when(goal==='defend',`
  let h=s.home;
  rect(330,${hud==='bar'?84:64},300,14,l.deep,7);rect(330,${hud==='bar'?84:64},max(8,300*h.hp/h.max),14,h.hp>h.max*0.35?l.good:l.danger,7);
  text(s.coreName,480,${hud==='bar'?112:92},16,l.ink);`)}
  for(let f of s.foes)if(f.boss){
    rect(220,${goal==='defend'?126:88},520,18,l.deep,9);rect(220,${goal==='defend'?126:88},max(10,520*f.hp/f.max),18,l.danger,9);
    text(s.chief.name,480,${goal==='defend'?160:122},20,l.ink);
  }
  let age=s.clock-s.noteAt;
  if(age<64&&s.note&&s.phase===1){
    let slide=max(0,8-age)*18;
    rect(300-slide,172,360,54,l.panel,16);text(s.note,480-slide,199,28,s.noteColor);
  }
  if(p.down>0)text(ceil(p.down/30)+'',480,300,64,l.danger);${when(crew,`
  if(p.out>0)text(ceil(p.out/30)+'',480,300,64,l.danger);
  mates();`)}
  if(s.phase===2)cards();
  if(s.phase===3){rect(250,196,460,120,l.deep,24);text(s.won?s.w.won:s.w.lost,480,240,48,s.won?l.good:l.danger);text(''+s.points,480,288,26,l.ink);}
}
function titleCard(){
  let l=s.look;
  rect(170,96,620,330,l.deep,30);rect(170,96,620,8,l.accent,4);
  text(s.title,480,148,${spec.title.length>36?27:spec.title.length>24?34:42},l.accent);
  lines(s.goalLine,196,19,l.ink);
  text(s.w.move+' · ${spec.camera==='side2d'?'↑ ↑ · ':''}'+${JSON.stringify(spec.hero.skillName)}+' (Space)',480,240,18,l.soft);
  text(${JSON.stringify(spec.twist.name)},480,284,22,l.good);
  lines(s.hint,316,17,l.ink);
  rect(300,350,360,46,l.accent,23);text(s.w.start,480,373,18,l.deep);
}
function lines(rows,y,size,color){
  for(let k=0;k<rows.length;k++)text(rows[k],480,y+(k-(rows.length-1)/2)*(size+4),size,color);
}
function cards(){
  let l=s.look,n=s.offer.length;
  rect(0,96,960,366,l.panel,0);
  ${crew?`if(!n){
    // The others are still choosing.
    for(let k=0;k<s.team.length;k++){let x=480+(k-(s.team.length-1)/2)*96;circle(x,280,34,s.hues[k]);text(s.team[k].mine.offer.length?'…':'✓',x,282,30,'#10121c');}
    return;
  }
  `:''}text(s.w.choose,480,126,28,l.ink);
  for(let k=0;k<n;k++){
    let c=s.deck[s.offer[k]],x=480+(k-(n-1)/2)*260,on=k===s.pick;
    if(on)rect(x-122,154,244,254,l.accent,22);
    rect(x-116,160,232,242,l.deep,18);
    circle(x,224,34,on?l.accent:l.pattern);
    emblem(c.id,x,224,on?l.deep:l.ink);
    text(c.name,x,292,20,l.ink);
    text(c.gain,x,326,22,l.good);
    for(let j=0;j<c.top;j++)circle(x+(j-(c.top-1)/2)*20,368,6,j<c.lv?l.accent:l.pattern);
  }
  text(s.w.pick,480,434,18,l.soft);
}
function emblem(id,x,y,c){
  if(id==='hp'||id==='heal'||id==='regen'){rect(x-5,y-17,10,34,c,3);rect(x-17,y-5,34,10,c,3);}
  else if(id==='speed'||id==='rate'||id==='skill')for(let k=0;k<3;k++)triangle(x-18+k*11,y-13,x-18+k*11,y+13,x-6+k*11,y,c);
  else if(id==='ward')circle(x,y,15,c);
  else if(id==='twist')for(let k=0;k<5;k++)circle(x+cos(k*1.257+time)*14,y+sin(k*1.257+time)*14,5,c);
  else if(id==='dmg'||id==='crit'||id==='pierce')triangle(x-9,y+17,x+9,y+17,x,y-19,c);
  else for(let k=0;k<4;k++)line(x+cos(k*1.571+0.785)*6,y+sin(k*1.571+0.785)*6,x+cos(k*1.571+0.785)*18,y+sin(k*1.571+0.785)*18,c,6);
}${mates}`
}
export const viewModules=(spec:ActionSpec,crew=0)=>[
  {id:'bodies',source:castModule(spec)},{id:'ground',source:groundModule(spec,crew)},
  {id:'scene',source:actionModule(spec,crew)},{id:'panel',source:panelModule(spec,crew)}]
