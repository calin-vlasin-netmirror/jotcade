// Own systems for one game of every base, as the model returns them.
const answer=(name:string,hint:string,systems:[string,string][],code:Record<string,string[]>,helpers:string[]=[])=>
  ({result:'game',name,hint,systems:systems.map(([name,does])=>({name,does})),code,helpers})
export const ownSamples={
  // A storm system, a season of sap and a contract for the orchard defense.
  build:answer('Furtuna și seva','Prinde stropii de sevă și alege când chemi roiul din indicator.',[
    ['Seva','Inamicii învinși lasă stropi pe care îi aduni cu un clic.'],
    ['Furtuna','La fiecare 25 de secunde un nor trece pe hartă, încetinește inamicii și lovește ce prinde sub el.'],
    ['Roiul','Seva umple indicatorul. O atingere pe el grăbește toate clădirile.'],
  ],{
    init:['t.drops=[];t.sap=0;t.need=8;t.storm={on:0,x:0,y:0,left:0};t.next=750;t.told=0;'],
    step:['myDrops();','myStorm();','t.fill=min(1,t.sap/t.need);',
      "if(s.push&&t.sap>=t.need){t.sap=0;t.need=min(20,t.need+2);haste(210);note('Roiul lucrează!',s.look.good);sound('power');}"],
    kill:['if(t.drops.length<12)t.drops.push({x:s.lastX,y:s.lastY,left:300});',"if(!t.told){t.told=1;note('Adună stropii de sevă',s.look.accent);}"],
    leak:['t.sap=max(0,t.sap-1);'],build:[],wave:['t.next=min(t.next,240);'],make:[],
    draw:['for(let q of s.tw.drops){disc(q.x,q.y,.22,s.look.accent);ring(q.x,q.y,.34,s.look.ink);}','let c=s.tw.storm;','if(c.on){ring(c.x,c.y,1.8,s.look.good);disc(c.x,c.y,.5,s.look.good);}'],
  },['function myDrops(){','let t=s.tw;','for(let q of t.drops)q.left--;',
    "if(i.tap&&s.px>=0)for(let q of t.drops)if(q.left>0&&abs(q.x-s.px)<.7&&abs(q.y-s.py)<.7){q.left=0;t.sap++;earn(4,q.x,q.y);}",
    'if(s.clock%10===0)t.drops=t.drops.filter(q=>q.left>0);','}',
    'function myStorm(){','let t=s.tw,c=t.storm;',
    "if(!c.on){t.next--;if(t.next<=0){t.next=750;c.on=1;c.left=240;c.x=1;c.y=2+dice(5);note('Vine furtuna',s.look.good);sound('zap');}return;}",
    'c.x+=.055;c.left--;','if(c.left<=0||c.x>14.5)c.on=0;',
    'if(c.left%30===0)for(let f of s.foes)if(abs(f.x-c.x)<1.8&&abs(f.y-c.y)<1.8){hit(f,4);f.slow=max(f.slow,40);}','}']),
  // Flowers feed a honey store, honey buys traps, and a rain wave changes both.
  action:answer('Miere și ploaie','Adună polen de la flori, apoi apasă E ca să pui un borcan capcană.',[
    ['Florile','Stai lângă o floare deschisă ca să iei polen. Se închide o vreme după aceea.'],
    ['Borcanele','Trei porții de polen fac un borcan care prinde și lovește viespile.'],
    ['Ploaia','La fiecare al doilea val plouă: florile se umplu mai repede, dar viespile vin mai iute.'],
  ],{
    init:['s.tw.flowers=[];for(let k=0;k<5;k++)s.tw.flowers.push({x:s.fw*(.2+.15*k),y:s.fh*(k%2?.24:.78),n:0,rest:0});','s.tw.pollen=0;s.tw.jars=[];s.tw.rain=0;'],
    step:['myFlowers();','myJars();','if(t.rain>0)t.rain--;','t.fill=min(1,t.pollen/3);'],
    kill:['if(f.boss)give(200);'],hurt:['t.pollen=max(0,t.pollen-1);'],
    wave:["if(s.wave%2===0){t.rain=600;note('Plouă! Florile se umplu mai repede.',s.look.good);sound('spark');}"],
    draw:["for(let q of t.flowers){let open=q.rest>0?.45:1;for(let k=0;k<5;k++)orb(q.x+cos(k*1.257)*14*open,q.y+sin(k*1.257)*14*open,8*open,q.rest>0?'#c9b27a':'#ff7eb6',0);if(q.n>0)mark(q.x,q.y,20+q.n*.4,s.look.good);}",
      "for(let j of t.jars){orb(j.x,j.y,12,'#ffb703',4);mark(j.x,j.y,70,s.look.accent);}"],
  },['function myFlowers(){','let t=s.tw,p=s.p;','for(let q of t.flowers){','if(q.rest>0){q.rest--;continue;}',
    'if(hypot(p.x-q.x,p.y-q.y)<72)q.n+=t.rain>0?2:1;',"if(q.n>=40){q.n=0;q.rest=300;t.pollen=min(9,t.pollen+1);give(15);sound('coin');}",'}','}',
    'function myJars(){','let t=s.tw,p=s.p;',"if(i.pressB){if(t.pollen>=3&&t.jars.length<6){t.pollen-=3;t.jars.push({x:p.x,y:p.y,left:360,cd:0});sound('power');}else note('Ai nevoie de 3 porții de polen',s.look.danger);}",
    'for(let j of t.jars){j.left--;if(j.cd>0)j.cd--;else for(let f of s.foes)if(j.cd<=0&&hypot(f.x-j.x,f.y-j.y)<70+f.r){blast(j.x,j.y,90,14*s.power.dmg,s.look.accent);j.cd=30;}}','t.jars=t.jars.filter(j=>j.left>0);','}']),
  // Orders of the guests and a hot oven around a word puzzle.
  puzzle:answer('Comenzi și cuptor','Rezolvă înainte să se răcească cuptorul și servește oaspeții la rând.',[
    ['Cuptorul','Se răcește cu timpul. Cât este fierbinte, fiecare mutare bună plătește în plus.'],
    ['Oaspeții','La fiecare trei mutări bune servești un oaspete și primești un ajutor ales de el.'],
  ],{
    init:['t.heat=1800;t.served=0;t.good=0;t.guest=dice(3);'],
    step:["if(t.heat>0){t.heat--;if(t.heat===0)note('Cuptorul s-a răcit',s.look.bad);}",'t.fill=t.heat/1800;'],
    good:['t.good++;t.heat=min(1800,t.heat+240);','if(t.heat>900)award(20,480,120);','if(t.good>=3){t.good=0;myServe();}'],
    miss:['t.heat=max(0,t.heat-300);'],move:[],round:['t.heat=1800;'],
    draw:["disc(60,250,18,s.tw.heat>900?s.look.accent:s.look.bad);ring(60,250,22,s.look.ink);tag(''+s.tw.served,60,300,18,s.look.ink);"],
  },['function myServe(){','let t=s.tw;','t.served++;',"if(t.guest===0){heart(1);note('Bunicul lasă o încercare',s.look.good);}","else if(t.guest===1){s.shield=min(3,s.shield+1);note('Nepoata iartă o greșeală',s.look.good);}","else{award(60,480,120);note('Vecinul plătește dublu',s.look.good);}",'t.guest=dice(3);',"sound('power');",'}']),
}
