// Ten answers a model could give for the action base, written by hand. Tests
// and the comparison sheet use them, so neither one costs an AI request.
type Answer=Record<string,unknown>
const cards=(...list:[string,string][])=>list.map(([id,name])=>({id,name}))
const foe=(name:string,figure:string,act:string,color:string,trim:string,size=3,tough=3,speed=3)=>({name,figure,act,color,trim,size,tough,speed})
const code=(part:Record<string,string[]>)=>({init:[],step:[],kill:[],hurt:[],wave:[],draw:[],...part})
const pearl={name:'Relicvă',figure:'gem',color:'#7de8ff'}
const game=(prompt:string,format:'2d'|'3d',title:string,answer:Answer)=>({prompt,format,title,
  answer:{result:'game',locale:'ro',field:'open',level:'normal',waves:4,seconds:80,figures:[],boss:null,core:null,relic:pearl,words:[],...answer} as Answer})

export const waveSamples=[
  game('Un urs grădinar își apără stupul de viespi într-o livadă însorită.','2d','Livada de miere',{
    objective:'Apără stupul de viespi până trece al patrulea val.',camera:'arena2d',goal:'defend',rhythm:'steady',
    look:{floor:'tufts',finish:'ink',hud:'bar',backdrop:'meadow',ground:'#8fcf6a',pattern:'#5fa84b',ink:'#fffbe6',accent:'#ffd23f',danger:'#e5383b',good:'#b7f171',decor:['tree','mushroom'],music:'calm'},
    figures:[{id:'bear',turn:false,parts:['circle -.45 -.75 .22 body','circle .45 -.75 .22 body','circle 0 .35 .68 body','circle 0 .45 .42 trim','circle 0 -.4 .5 body','circle 0 -.25 .24 trim','circle -.18 -.48 .07 dark','circle .18 -.48 .07 dark','circle 0 -.32 .08 dark','line .6 .3 1 -.5 .12 #6b4a2b flap']},
      {id:'hive',turn:false,parts:['rect 0 .75 1.5 .3 .1 #8a5a34','rect 0 .4 1.5 .42 .2 body','rect 0 .02 1.24 .42 .2 trim','rect 0 -.36 .92 .42 .2 body','rect 0 -.7 .5 .34 .16 trim','circle 0 .2 .2 dark']}],
    hero:{name:'Ursul Moș Martin',figure:'bear',color:'#8a5a34',trim:'#e8c48e',hp:6,speed:3,glide:false,weapon:'swing',shot:'#fff3b0',skill:'nova',skillName:'Tropăit'},
    foes:[foe('Viespe','wasp','weaver','#ffb703','#3d2b1f',3,2,3),foe('Bondar greu','wasp','brute','#6d4c2f','#ffd166',3,3,3),foe('Săgetător','wasp','charger','#e85d04','#fff3b0',3,2,3)],
    boss:{name:'Regina viespilor',figure:'wasp',color:'#d00000',trim:'#ffd166',moves:['summon','charge','fan']},
    core:{name:'Stupul',figure:'hive',color:'#f4a62a'},
    cards:cards(['dmg','Labă grea'],['rate','Labă iute'],['hp','Blană deasă'],['speed','Alergat'],['size','Braț lung'],['mines','Borcane cu miere'],['twist','Polen bogat']),
    twist:{name:'Polenizare',hint:'Stai lângă o floare ca să o deschizi: vindecă stupul.',rule:{on:'gather',every:6,effect:'pull'},
      code:code({
        init:['s.tw.flowers=[];','for(let k=0;k<5;k++)s.tw.flowers.push({x:s.fw*(0.2+0.15*k),y:s.fh*(k%2?0.24:0.78),n:0,rest:0});'],
        step:['let best=0;','for(let q of t.flowers){','  if(q.rest>0){q.rest--;continue;}','  if(hypot(p.x-q.x,p.y-q.y)<72)q.n++;','  best=max(best,q.n/45);',
          '  if(q.n>=45){','    q.n=0;q.rest=420;','    s.home.hp=min(s.home.max,s.home.hp+1+t.lv);','    blast(q.x,q.y,130,10*t.lv*s.power.dmg,s.look.accent);','    note("Floare deschisă!",s.look.good);sound("heal");','  }','}','t.fill=best;'],
        draw:['for(let q of t.flowers){','  let open=q.rest>0?0.45:1;','  for(let k=0;k<6;k++)orb(q.x+cos(k*1.047+q.n*0.05)*15*open,q.y+sin(k*1.047+q.n*0.05)*15*open,9*open,q.rest>0?"#c9b27a":"#ff7eb6",0);','  orb(q.x,q.y,8,"#ffd23f",0);','  if(q.n>0)mark(q.x,q.y,72,s.look.accent);','}'],
      })}}),
  game('Un robot curăță un laborator spațial de drone scăpate de sub control, în 3D.','3d','Reactorul 9',{
    objective:'Curăță laboratorul de drone și oprește nucleul.',camera:'arena3d',goal:'clear',rhythm:'ambush',field:'pillars',
    look:{floor:'grid',finish:'neon',hud:'corners',backdrop:'orbit',ground:'#141a3a',pattern:'#2f4b9e',ink:'#eaf2ff',accent:'#3df5ff',danger:'#ff3d81',good:'#7dff9b',decor:['lantern'],music:'battle'},
    hero:{name:'Unitatea R9',figure:'robot',color:'#e9f1ff',trim:'#3df5ff',hp:6,speed:3,glide:false,weapon:'blaster',shot:'#9ff8ff',skill:'dash',skillName:'Salt'},
    foes:[foe('Dronă','drone','orbiter','#ff3d81','#ffd1e3',3,2,3),foe('Prisma','crystal','shooter','#a06bff','#e2d1ff',3,3,3),foe('Paznic','golem','brute','#ff8a3d','#ffe0c2',3,3,3),foe('Sferă','eye','chaser','#ff5ef0','#ffd1fb',2,2,4)],
    boss:{name:'Nucleul 9',figure:'reactor',color:'#ff3d81',trim:'#3df5ff',moves:['sweep','ring','spiral']},
    cards:cards(['dmg','Tensiune'],['rate','Răcire'],['hp','Blindaj'],['speed','Servomotoare'],['size','Calibru'],['chain','Arc electric'],['ward','Scut'],['twist','Cablu dublu']),
    twist:{name:'Cablu viu',hint:'Aproape de un pilon, între tine și el apare un arc care arde.',rule:{on:'still',every:2,effect:'storm'},
      code:code({
        init:['s.tw.posts=[{x:s.fw*0.25,y:s.fh*0.3},{x:s.fw*0.75,y:s.fh*0.3},{x:s.fw*0.5,y:s.fh*0.78}];','s.tw.on=-1;'],
        step:['t.on=-1;','let reach=300+30*t.lv;','for(let k=0;k<3;k++){','  let d=hypot(t.posts[k].x-p.x,t.posts[k].y-p.y);','  if(d<reach){reach=d;t.on=k;}','}','t.fill=t.on<0?0:1-reach/360;',
          'if(t.on>=0&&s.clock%5===0){','  let q=t.posts[t.on],dx=q.x-p.x,dy=q.y-p.y,n=max(1,hypot(dx,dy));','  for(let f of s.foes){','    let along=((f.x-p.x)*dx+(f.y-p.y)*dy)/n;','    if(along>0&&along<n&&abs((f.x-p.x)*dy-(f.y-p.y)*dx)/n<f.r+12)hit(f,(5+3*t.lv)*s.power.dmg,1);','  }','}'],
        draw:['for(let k=0;k<3;k++){','  let q=t.posts[k];','  mark(q.x,q.y,26,k===t.on?s.look.good:s.look.accent);','  orb(q.x,q.y,15,k===t.on?s.look.good:"#5a7dff",26);','}',
          'if(t.on>=0){','  let q=t.posts[t.on],mx=(q.x+p.x)/2+sin(time*31)*26,my=(q.y+p.y)/2+cos(time*27)*26;','  tether(p.x,p.y,mx,my,"#d8ffff",7);tether(mx,my,q.x,q.y,"#d8ffff",7);','}'],
      })}}),
  game('Navă spațială 2D care zboară în sus prin roiuri de meteori și învinge un amiral.','2d','Cometa Astra',{
    objective:'Trece prin roiul de meteori și învinge amiralul.',camera:'scroll2d',goal:'clear',rhythm:'march',
    look:{floor:'stars',finish:'neon',hud:'bottom',backdrop:'orbit',ground:'#0b0b24',pattern:'#5b62c9',ink:'#f3f0ff',accent:'#ffcf5c',danger:'#ff5470',good:'#5df2d6',decor:['rock'],music:'drive'},
    hero:{name:'Astra',figure:'fighter',color:'#ffcf5c',trim:'#ff7a59',hp:5,speed:4,glide:true,weapon:'spread',shot:'#fff1b8',skill:'rocket',skillName:'Torpilă'},
    foes:[foe('Cercetaș','saucer','weaver','#5df2d6','#e6fffa',3,2,3),foe('Tun','tank','shooter','#ff5470','#ffd6de',3,3,3),foe('Asteroid','rock','brute','#9a8fbf','#ffffff',3,3,3)],
    boss:{name:'Amiralul Vid',figure:'saucer',color:'#b14aed',trim:'#ffcf5c',moves:['wall','fan','spiral']},
    cards:cards(['dmg','Plasmă'],['rate','Cadență'],['hp','Fuzelaj'],['speed','Motor'],['more','Tun în plus'],['seeker','Rachete'],['pierce','Vârf dur'],['twist','Nervi tari']),
    twist:{name:'Zbor razant',hint:'Trece razant pe lângă focuri: la plin, le întorci spre inamici.',rule:{on:'graze',every:5,effect:'shield'},
      code:code({
        step:['if(s.grazed){s.grazed=0;t.n++;spark(1,p.x,p.y,44,s.look.good,10);sound("coin");}','let want=max(3,7-t.lv);','t.fill=min(1,t.n/want);',
          'if(t.n>=want){','  t.n=0;let n=0;','  for(let o of s.darts)if(n<16){n++;shoot(o.x,o.y,-PI/2+(luck()-0.5)*0.8,14*s.power.dmg,14,7,"b");}','  s.darts=[];','  if(n<6)blast(p.x,p.y-120,150,26*s.power.dmg,s.look.good);','  note("Focuri întoarse!",s.look.good);sound("power");s.shake=8;','}'],
        draw:['if(t.fill>0.7)mark(p.x,p.y,40,s.look.good);','for(let k=0;k<t.n;k++)orb(p.x+cos(time*3+k)*34,p.y+sin(time*3+k)*34,4,s.look.good,0);'],
      })}}),
  game('O vulpe poștaș trebuie să reziste până dimineața pe străzile cu lampioane, sărind pe platforme.','2d','Strada lampioanelor',{
    objective:'Rezistă 80 de secunde, până răsare soarele.',camera:'side2d',goal:'survive',rhythm:'steady',
    look:{floor:'planks',finish:'shade',hud:'bar',backdrop:'skyline',ground:'#3a2352',pattern:'#ff9f43',ink:'#fff4e6',accent:'#ff9f43',danger:'#ff4d6d',good:'#8ef6a0',decor:['tree'],music:'drive'},
    hero:{name:'Vulpea poștaș',figure:'fox',color:'#ff7b2e',trim:'#fff1e0',hp:6,speed:3,glide:false,weapon:'boomerang',shot:'#ffe29a',skill:'decoy',skillName:'Momeală'},
    foes:[foe('Umbră','ghost','ghost','#8f7bff','#e4dcff',3,2,3),foe('Păianjen','spider','chaser','#5bc0be','#ff4d6d',3,2,3),foe('Mască','mask','bomber','#ff4d6d','#ffe29a',3,2,3)],
    boss:{name:'Domnul Întuneric',figure:'mask',color:'#6a4cff',trim:'#ff9f43',moves:['rain','summon']},
    cards:cards(['dmg','Plic greu'],['rate','Aruncare iute'],['hp','Ghiozdan'],['speed','Labe iuți'],['size','Plic mare'],['pull','Miros fin'],['more','Încă un plic'],['twist','Flacără vie']),
    twist:{name:'Lampioane',hint:'Atinge lampioanele stinse. Lumina lor arde umbrele.',rule:{on:'moving',every:12,effect:'trail'},
      code:code({
        init:['s.tw.lamps=[];','for(let k=0;k<6;k++)s.tw.lamps.push({x:150+k*284,y:s.fh-96,n:k%2?0:300});'],
        step:['let lit=0;','for(let q of t.lamps){','  if(q.n>0){','    q.n--;lit++;','    if((s.clock+floor(q.x))%10===0)for(let f of s.foes)if(hypot(f.x-q.x,f.y-q.y)<112+f.r)hit(f,4+2*t.lv,3);','  }else if(abs(p.x-q.x)<38&&p.y>s.fh-190){','    q.n=420+90*t.lv;spark(1,q.x,q.y,112,s.look.accent,20);sound("power");give(15);','  }','}','t.fill=lit/6;'],
        draw:['for(let q of t.lamps){','  tether(q.x,q.y+36,q.x,q.y-6,"#2a1b3d",6);','  if(q.n>0){glow(q.x,q.y,112-(q.n<90&&q.n%12<6?24:0),"#ffcf7a");orb(q.x,q.y-14,13,"#fff0b8",0);}else orb(q.x,q.y-14,10,"#5b4a76",0);','}'],
      })}}),
  game('Un bucătar adună ingrediente de la legume care au prins viață.','2d','Bucătăria nebună',{
    objective:'Adună ingredientele scăpate de legumele furioase.',camera:'arena2d',goal:'harvest',rhythm:'swarm',
    look:{floor:'tiles',finish:'flat',hud:'corners',backdrop:'castle',ground:'#f6e7cb',pattern:'#ecd2a3',ink:'#fffaf0',accent:'#ffb703',danger:'#d62828',good:'#80ed99',decor:[],music:'calm'},
    figures:[{id:'tomato',turn:false,parts:['circle 0 .1 .85 body','circle -.35 -.2 .2 #ff8fa0','triangle -.45 -.62 .45 -.62 0 -1.1 trim flap','circle -.22 .1 .12 light','circle .28 .1 .12 light','circle -.2 .12 .06 dark','circle .3 .12 .06 dark','line -.2 .5 .3 .5 .1 dark']},
      {id:'carrot',turn:false,parts:['triangle -.5 -.5 .5 -.5 0 1 body bob','line -.2 -.6 -.4 -1.1 .16 trim flap','line .1 -.6 .3 -1.1 .16 trim flap','circle -.16 -.22 .11 light','circle .18 -.22 .11 light','circle -.14 -.2 .05 dark','circle .2 -.2 .05 dark']},
      {id:'broccoli',turn:false,parts:['rect 0 .5 .5 .9 .2 #a7d676','circle -.5 -.2 .42 body','circle .5 -.2 .42 body','circle 0 -.5 .52 body','circle -.16 .3 .1 dark','circle .16 .3 .1 dark']}],
    hero:{name:'Chef Toma',figure:'cook',color:'#ffffff',trim:'#d62828',hp:7,speed:3,glide:false,weapon:'pulse',shot:'#f77f00',skill:'blink',skillName:'Făină'},
    foes:[foe('Roșie','tomato','chaser','#e63946','#2b9348',3,2,3),foe('Morcov','carrot','charger','#f3722c','#2b9348',3,2,3),foe('Broccoli','broccoli','splitter','#2b9348','#a7d676',3,2,3)],
    relic:{name:'Ingredient',figure:'potion',color:'#2a9d8f'},
    cards:cards(['dmg','Tigaie grea'],['rate','Foc iute'],['hp','Șorț gros'],['speed','Papuci'],['size','Tigaie mare'],['mines','Capcane'],['heal','Ciorbă'],['twist','Rețetă scurtă']),
    twist:{name:'Rețeta zilei',hint:'Învinge legumele în ordinea din rețetă pentru un ospăț.',rule:{on:'combo',every:8,effect:'grow'},
      code:code({
        init:['s.tw.list=[0,1,0];','s.tw.at=0;'],
        kill:['if(f.at<0)return;','if(f.at===t.list[t.at]){','  t.at++;give(25);sound("coin");','  if(t.at>2){','    t.at=0;blast(p.x,p.y,230+20*t.lv,30*t.lv,s.look.accent);mend(1);note("Poftă bună!",s.look.good);sound("win");','    for(let k=0;k<3;k++)t.list[k]=floor(luck()*min(3,1+s.wave));','  }','}'],
        step:['t.fill=t.at/3;'],
        draw:['for(let k=0;k<3;k++){','  let x=p.x+(k-1)*34,y=p.y-58;','  orb(x,y,k<t.at?8:14,k<t.at?"#80ed99":"#fffaf0",0);','  if(k>=t.at)orb(x,y,10,s.colors[min(s.colors.length-1,t.list[k])],0);','}','if(t.at<3)mark(p.x+(t.at-1)*34,p.y-58,18,s.look.danger);'],
      })}}),
  game('Zbor 3D pe un dragon printre fiorduri înghețate, cu inamici în formații.','3d','Dragonul din fiord',{
    objective:'Rezistă 75 de secunde peste fiordul înghețat.',camera:'scroll3d',goal:'survive',rhythm:'march',seconds:75,
    look:{floor:'waves',finish:'shade',hud:'bar',backdrop:'tundra',ground:'#3f7fa6',pattern:'#bfe9ff',ink:'#f4fbff',accent:'#ffe08a',danger:'#ff5d73',good:'#a8ffcf',decor:['tree','rock'],music:'drive'},
    figures:[{id:'dragon',turn:true,parts:['triangle -.2 .1 -1.3 .5 -.2 .6 trim flap','triangle .2 .1 1.3 .5 .2 .6 trim flap','circle 0 .2 .36 body','circle 0 -.3 .28 body','circle 0 -.72 .24 body','line 0 .5 0 1.2 .16 body','triangle -.1 -.85 .1 -.85 0 -1.15 #ffe08a','circle -.13 -.75 .06 dark','circle .13 -.75 .06 dark']}],
    hero:{name:'Skadi',figure:'dragon',color:'#1fae7a',trim:'#8ff0c0',hp:6,speed:4,glide:true,weapon:'seeker',shot:'#ffb35c',skill:'shield',skillName:'Solzi'},
    foes:[foe('Corb de gheață','ghost','weaver','#e9f7ff','#7aa8ff',3,2,3),foe('Bloc','crystal','brute','#8fd3ff','#ffffff',3,3,3),foe('Vânător','fighter','shooter','#c0392b','#ffd6cf',3,3,3)],
    boss:{name:'Vulturul furtunii',figure:'mask',color:'#5a4fcf',trim:'#ffe08a',moves:['fan','ring','wall']},
    cards:cards(['dmg','Foc fierbinte'],['rate','Răsuflare'],['hp','Piele groasă'],['speed','Aripi'],['more','Două flăcări'],['spread','Evantai'],['regen','Vatră'],['twist','Vânt prielnic']),
    twist:{name:'Curentul',hint:'Intră în curentul de aer: tragi dublu cât stai în el.',rule:{on:'time',every:9,effect:'rage'},
      code:code({
        init:['s.tw.x=480;','s.tw.w=95;','s.tw.in=0;'],
        step:['t.x=480+sin(s.clock*0.013)*330;','t.w=90+14*t.lv;','let now=abs(p.x-t.x)<t.w?1:0;','if(now!==t.in){s.power.rate*=now?2:0.5;t.in=now;if(now)sound("power");}','if(now&&s.clock%30===0)give(5);','t.fill=now?1:max(0,1-abs(p.x-t.x)/480);'],
        draw:['for(let k=0;k<7;k++){','  let y=(s.clock*9+k*92)%640;','  tether(t.x-t.w,y,t.x-t.w,y+44,t.in?s.look.good:"#e8fbff",4);','  tether(t.x+t.w,y,t.x+t.w,y+44,t.in?s.look.good:"#e8fbff",4);','}'],
      })}}),
  game('Duel de samurai sub lună plină, puțini inamici dar foarte periculoși, văzut de sus.','2d','Oglinda lunii',{
    objective:'Învinge maeștrii care te așteaptă sub lună.',camera:'arena2d',goal:'clear',rhythm:'duel',waves:4,
    look:{floor:'rings',finish:'ink',hud:'bottom',backdrop:'castle',ground:'#d9cfe8',pattern:'#c3b4dc',ink:'#fdf6ff',accent:'#d7263d',danger:'#8c1c3a',good:'#3fb8a2',decor:['lantern'],music:'battle'},
    figures:[{id:'samurai',turn:false,parts:['triangle -.7 1 .7 1 0 -.3 body','rect 0 .1 .8 .3 .08 trim','circle 0 -.5 .34 #f2d3b0','triangle -.62 -.55 .62 -.55 0 -1.15 dark','circle -.12 -.45 .06 dark','circle .14 -.45 .06 dark','line .4 .3 1.2 -.5 .09 light flap']}],
    hero:{name:'Akari',figure:'samurai',color:'#2b2d5b',trim:'#d7263d',hp:5,speed:4,glide:false,weapon:'blades',shot:'#ffffff',skill:'dash',skillName:'Pas fulger'},
    foes:[foe('Ucenic','samurai','charger','#7a5c99','#ffd166',3,3,3),foe('Arcaș','samurai','shooter','#386641','#f2e8cf',3,2,3),foe('Oni','mask','brute','#bc4749','#ffd166',4,3,4)],
    boss:{name:'Maestrul Kage',figure:'samurai',color:'#1b1b2f',trim:'#e43f5a',moves:['charge','spiral','charge','ring']},
    cards:cards(['dmg','Oțel rece'],['rate','Rotire'],['hp','Armură'],['speed','Pași ușori'],['crit','Punct slab'],['more','Încă o lamă'],['ward','Talisman'],['twist','Ecou lung']),
    twist:{name:'Ecoul',hint:'Umbra ta îți repetă drumul de acum două secunde și taie.',rule:{on:'time',every:8,effect:'clone'},
      code:code({
        init:['s.tw.path=[];'],
        step:['if(s.clock%3===0||!t.path.length){t.path.push({x:p.x,y:p.y});if(t.path.length>20)t.path.shift();}','let q=t.path[0];','if(s.clock%6===0)for(let f of s.foes)if(hypot(f.x-q.x,f.y-q.y)<f.r+44+6*t.lv)hit(f,(8+4*t.lv)*s.power.dmg,6);','t.fill=min(1,hypot(p.x-q.x,p.y-q.y)/220);'],
        draw:['if(t.path.length>1){','  let q=t.path[0];','  for(let k=2;k<t.path.length;k+=3)orb(t.path[k].x,t.path[k].y,3,"#7c5cff",0);','  mark(q.x,q.y,44,"#7c5cff");','  orb(q.x,q.y-10,13,"#4b3a99",0);orb(q.x,q.y+10,16,"#4b3a99",0);','}'],
      })}}),
  game('Submarin care adună perle în adâncuri întunecate printre creaturi ascunse.','2d','Adâncuri',{
    objective:'Adună perlele pierdute în întuneric.',camera:'arena2d',goal:'harvest',rhythm:'ambush',field:'pillars',
    look:{floor:'waves',finish:'neon',hud:'corners',backdrop:'reef',ground:'#06303a',pattern:'#0d4a52',ink:'#e6fff9',accent:'#6dffc8',danger:'#ff6b5e',good:'#ffe27a',decor:['coral','rock'],music:'calm'},
    hero:{name:'Nautica',figure:'submarine',color:'#ffd23f',trim:'#ff8c42',hp:6,speed:3,glide:true,weapon:'mines',shot:'#ffe27a',skill:'nova',skillName:'Val de șoc'},
    foes:[foe('Meduză','jelly','weaver','#ff8fd0','#ffe0f3',3,2,3),foe('Țipar','serpent','charger','#7bdff2','#e0fbff',3,2,3),foe('Pește-lanternă','eye','ghost','#ff6b5e','#ffe27a',3,2,3)],
    boss:{name:'Leviatan',figure:'serpent',color:'#7b2cbf',trim:'#6dffc8',moves:['charge','summon','ring']},
    relic:{name:'Perlă',figure:'ball',color:'#fdf0ff'},
    cards:cards(['dmg','Torpile'],['rate','Încărcător'],['hp','Carenă'],['speed','Elice'],['size','Explozie'],['pull','Curent'],['chain','Descărcare'],['twist','Sonar larg']),
    twist:{name:'Sonar',hint:'Apasă E: sonarul arată și lovește ce se ascunde în jur.',rule:{on:'button',every:6,effect:'freeze'},
      code:code({
        init:['s.tw.n=120;','s.tw.ping=0;'],
        step:['if(t.n<120)t.n++;','t.fill=t.n/120;','if(i.pressB&&t.n>=120){t.n=0;t.ping=1;t.x=p.x;t.y=p.y;sound("alarm");}','if(t.ping>0){','  t.ping+=13;','  for(let f of s.foes){','    let d=hypot(f.x-t.x,f.y-t.y);','    if(d<t.ping&&d>t.ping-14){f.veil=0;f.slow=90;hit(f,(16+6*t.lv)*s.power.dmg,6);}','  }','  if(t.ping>380+50*t.lv)t.ping=0;','}'],
        draw:['if(t.ping>0){mark(t.x,t.y,t.ping,s.look.accent);mark(t.x,t.y,max(4,t.ping-26),"#2a8f80");}','if(t.n>=120)mark(p.x,p.y,34+3*sin(time*6),s.look.accent);'],
      })}}),
  game('Gladiator 3D pe marginea unui vulcan, arena se micșorează și lava erupe.','3d','Arena de cenușă',{
    objective:'Rămâi ultimul în arena care se micșorează.',camera:'arena3d',goal:'survive',rhythm:'swarm',field:'shrinking',seconds:75,
    look:{floor:'rings',finish:'flat',hud:'bottom',backdrop:'dunes',ground:'#7a3b22',pattern:'#a8532d',ink:'#fff3e2',accent:'#ffc247',danger:'#ff3b1f',good:'#8be36b',decor:['rock'],music:'battle'},
    hero:{name:'Ferox',figure:'knight',color:'#d9a441',trim:'#8c1c13',hp:7,speed:3,glide:false,weapon:'chain',shot:'#ffe9a8',skill:'slow',skillName:'Timp oprit'},
    foes:[foe('Demon mic','flame','chaser','#ff7b00','#ffe08a',2,2,3),foe('Scorpion','spider','charger','#5a189a','#ff9e00',3,2,3),foe('Titan de bazalt','golem','brute','#4a4e69','#ff7b00',3,3,3)],
    boss:{name:'Inima vulcanului',figure:'flame',color:'#ff3b1f',trim:'#ffe08a',moves:['rain','ring','charge']},
    cards:cards(['dmg','Furie'],['rate','Lovituri iuți'],['hp','Cuirasă'],['speed','Sandale'],['more','Lanț lung'],['swing','Sabie'],['heal','Vin'],['twist','Lavă aliată']),
    twist:{name:'Erupții',hint:'Atrage inamicii peste crăpăturile care se înroșesc.',rule:{on:'time',every:7,effect:'storm'},
      code:code({
        init:['s.tw.vents=[];','for(let k=0;k<5;k++)s.tw.vents.push({x:s.fw/2+cos(k*1.257)*190,y:s.fh/2+sin(k*1.257)*150,n:k*42});'],
        step:['let hot=0;','for(let q of t.vents){','  q.n++;hot=max(hot,q.n/210);','  if(q.n>=210){','    q.n=0;blast(q.x,q.y,105+8*t.lv,(24+10*t.lv)*s.power.dmg,s.look.danger);s.shake=max(s.shake,6);sound("alarm");','    if(hypot(p.x-q.x,p.y-q.y)<95)hurt(1);','  }','}','t.fill=hot;'],
        draw:['for(let q of t.vents){','  glow(q.x,q.y,40,q.n>150?"#ff5a1f":"#3b1a10");','  if(q.n>150){mark(q.x,q.y,105,s.look.danger);orb(q.x,q.y,(q.n-150)*0.4,"#ffd23f",0);}','}'],
      })}}),
  game('Joc cu platforme în care un băiat cu un magnet se luptă cu roboți de jucărie într-un magazin.','2d','Magnet și Tinichele',{
    objective:'Oprește toți roboții de jucărie scăpați din raft.',camera:'side2d',goal:'clear',rhythm:'duel',waves:5,
    look:{floor:'planks',finish:'flat',hud:'corners',backdrop:'stadium',ground:'#fff1c9',pattern:'#ff8fab',ink:'#fffdf5',accent:'#ff5d8f',danger:'#e63946',good:'#57cc99',decor:['chest','ball','flower'],music:'drive'},
    figures:[{id:'kid',turn:false,parts:['rect 0 .45 .8 .8 .2 body','rect -.22 .95 .26 .3 .08 dark step','rect .22 .95 .26 .3 .08 dark step','circle 0 -.35 .48 #ffd9b3','rect 0 -.7 .9 .28 .12 trim','circle -.12 -.32 .07 dark','circle .22 -.32 .07 dark','line .5 .4 .95 .1 .16 #e63946','line .95 .1 1.1 -.1 .16 light']},
      {id:'tinbot',turn:false,parts:['rect 0 .3 1.1 .9 .12 body','rect 0 -.55 .8 .6 .12 trim','line 0 -.85 0 -1.15 .08 dark','circle 0 -1.15 .12 #ffd23f pulse','circle -.18 -.55 .12 light','circle .18 -.55 .12 light','rect -.3 .92 .28 .25 .05 dark step','rect .3 .92 .28 .25 .05 dark step']}],
    hero:{name:'Radu',figure:'kid',color:'#3a86ff',trim:'#ffbe0b',hp:6,speed:4,glide:false,weapon:'beam',shot:'#ff006e',skill:'rocket',skillName:'Arc'},
    foes:[foe('Tinichea','tinbot','chaser','#8ecae6','#219ebc',3,2,3),foe('Avion de hârtie','fighter','weaver','#fb8500','#ffffff',3,2,3),foe('Cutie cu surprize','tinbot','nest','#8338ec','#ffbe0b',4,2,3)],
    boss:{name:'Ursul mecanic',figure:'tinbot',color:'#bc6c25',trim:'#ffb703',moves:['charge','rain','fan']},
    cards:cards(['dmg','Baterii'],['rate','Curent'],['hp','Plasture'],['speed','Teniși'],['size','Rază lată'],['blades','Titirez'],['pull','Buzunare'],['twist','Magnet mare']),
    twist:{name:'Magnet',hint:'Ține apăsat E: tragi roboții în aer și îi trântești.',rule:{on:'button',every:5,effect:'pull'},
      code:code({
        init:['s.tw.n=90;','s.tw.held=0;'],
        step:['if(i.b&&t.n>0&&(t.held||t.n>30)){','  t.n-=1;t.held=1;','  for(let f of s.foes)if(!f.boss&&hypot(f.x-p.x,f.y-p.y)<230+30*t.lv){','    f.x+=(p.x+p.face*120-f.x)*0.06;f.y+=(p.y-130-f.y)*0.1;f.vy=0;','  }','  if(s.clock%10===0)sound("engine");',
          '}else{','  if(t.held){','    t.held=0;s.shake=8;sound("hit");','    blast(p.x+p.face*120,p.y-90,120,(20+10*t.lv)*s.power.dmg,s.look.accent);','  }','  t.n=min(90,t.n+0.6);','}','t.fill=t.n/90;'],
        draw:['if(t.held){','  let x=p.x+p.face*120,y=p.y-130;','  mark(x,y,60+6*sin(time*20),s.look.accent);','  for(let k=0;k<3;k++)tether(p.x+p.face*18,p.y-10+k*8,x-p.face*30,y+k*24-24,"#ff5d8f",3);','}'],
      })}}),
]
