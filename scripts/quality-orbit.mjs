// A hand-authored visual remix for the local gallery only. Retain all R17
// rules, state and tests. The failed independent run still counts as failed.
export function artPass(p){
  const draw=`backdrop('orbit');
let turn=sin(time*.24);
camera(turn*1.25,4.4,11.2,0,.86,0,51);
for(let j=0;j<2;j++){
  let x=j===0?-4:4;
  let ink=j===0?'#24eddb':'#ffb752';
  surface('metal',x,-.46,0,3.7,.68,3.2,'#283a59');
  surface('metal',x,-.13,0,3.96,.22,3.4,'#718ba8');
  box(x,-.56,1.625,2.9,.08,.05,ink);
  for(let k=0;k<4;k++){
    let dx=k%2===0?-1.7:1.7;
    let z=k<2?-1.46:1.46;
    cylinder(x+dx,-.72,z,.19,1.34,'#283653');
    cylinder(x+dx,-1.39,z,.115,.22,ink);
    cylinder(x+dx,.06,z,.112,.15,ink);
  }
  for(let n=0;n<20;n++){
    let a=6.283185*n/20;
    let b=6.283185*(n+.8)/20;
    line(x+cos(a)*1.36,.026,sin(a)*1.36,x+cos(b)*1.36,.026,sin(b)*1.36,ink,.061);
  }
  worldLabel(j===0?'SOL':'LUNA',x,-1.86,0,22,ink);
}
let x=s.side===0?-4:4;
let h=.99+.08*sin(time*3);
model('ship',x,h,0,2.18,'#b9fbf7',s.side===0?-1.14:1.14);
if(s.sample===0)model('gem',5.35,.7+.12*sin(time*2),.56,.79,'#ffd267',time);
else model('gem',x,h+1.04,0,.56,'#ffd267',time);
rect(26,23,182,48,'#0e192d',13);
text('Energie  '+s.energy+' / 2',117,47,23,'#b9fbf7');
rect(691,23,243,48,'#0e192d',13);
text(s.sample===1?'Mostră la bord':'Cală goală',812,47,23,'#ffda95');
rect(113,461,734,58,'#0e192d',17);
let tip=s.side===0?'Dreapta   /   Zboară spre Luna':'Spațiu   /   Ia mostra aurie';
if(s.sample===1)tip=s.side===1?'Stânga   /   Întoarce-te pe Sol':'E   /   Livrează mostra';
else if(s.energy===0)tip='Fără energie. Reîncepe cursa.';
if(s.wonState===1)tip='Mostră livrată   +150';
text(tip,480,490,25,'#ffffff');`
  return {...p,title:'Orbital Courier',objective:'Fly right to Luna. Take the sample with Space. Fly left to Sol and press E to deliver. Two jumps, one delivery.',
    scripts:p.scripts.map(f=>f.id==='draw'?{...f,source:draw}:f)}
}
