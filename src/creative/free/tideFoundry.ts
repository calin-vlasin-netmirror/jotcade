import type {CreativeProject} from '../types'

// Also used as a playable conformance example for the shared world API.
export const tideFoundry:CreativeProject={
  version:1,format:'2d',audio:'no-music',title:'Tide Foundry',
  objective:'Tap the buttons or use keys. Space mines ore. E sells two ore to the Guild. Q spends 3 credits and one permit to light a relay. Power all three before the air runs out.',
  memory:'An underwater settlement in a reef. Courier Sol remembers trades. Supply pushes prices down until a freighter collects the stock every six seconds. Earn a permit with each trade. Light three relays before the air runs out. Play solo or share the settlement in co-op.',
  scenes:[],scripts:[
    {id:'init',source:`s.book={};s.q={}
s.bag=worldData(s.book,'inventory','crew',{ore:0,credits:0})
s.guild=worldData(s.book,'faction','guild',{stock:0,permits:0})
s.sol=worldData(s.book,'npc','sol',{trades:0})
s.reef=worldData(s.book,'zone','reef',{air:60})
s.grid=worldData(s.book,'building','relay',{lit:0})
s.quote=marketQuote(2,0,2)
s.note='Mine two crystals. Each relay costs 3 credits and a permit.'
scheduleEvent(s.q,'air',30,30)
scheduleEvent(s.q,'freighter',180,180)`},
    {id:'update',source:`if(takeEvent(s.q,'air'))s.reef.air--
if(s.reef.air<=0){lose();return}
const tapped=i.tap&&i.y>=390&&i.y<=516&&i.x>=24&&i.x<=936
if(i.pressA||(tapped&&i.x<330)){
  s.bag.ore++
  s.note=s.bag.ore<2?'One more crystal for Sol.':'Ore ready. Trade with Sol for credits and a permit.'
  sound('coin')
}
if(i.pressB||(tapped&&i.x>=330&&i.x<630)){
  const traded=worldRule([[s.bag,'ore','>=',2]],[[s.bag,'ore','-',2],[s.bag,'credits','+',s.quote],[s.guild,'stock','+',1],[s.guild,'permits','+',1],[s.sol,'trades','+',1]])
  s.note=traded?'Sol paid '+s.quote+' credits. Permit issued.':'Bring Sol two crystals per trade.'
  if(traded)sound('power')
}
if(i.pressC||(tapped&&i.x>=630)){
  const built=worldRule([[s.bag,'credits','>=',3],[s.guild,'permits','>',0]],[[s.bag,'credits','-',3],[s.guild,'permits','-',1],[s.grid,'lit','+',1]])
  s.note=built?'Relay online. '+(3-s.grid.lit)+' remaining.':'Trade for a permit and three credits first.'
  if(built)sound('power')
}
if(takeEvent(s.q,'freighter'))s.guild.stock=0
s.quote=marketQuote(2,s.guild.stock,2)
score(100*s.grid.lit)
if(s.grid.lit===3)win()`},
    {id:'draw',source:`backdrop('reef')
for(let j=0;j<16;j++){
  circle((j*311+11*sin(j+time))%960,374-(j*31+time*25)%296,1+j%3,'#85dfed')
}
for(let j=0;j<5;j++){
  sprite('fish',(j*241+time*35)%960,120+j*21+8*sin(j+time),26+j*3,'#ffcc8f')
}
for(let j=0;j<3;j++){
  const x=665+j*96
  const y=280-j*34
  const light=j<s.grid.lit?'#77ffbd':'#375779'
  line(x,350,x,y,'#102b47',34)
  line(x,350,x,y,'#2a5367',18)
  circle(x,y,38,'#082039')
  circle(x,y,31,light)
  circle(x,y,24,'#133249')
  sprite('gem',x,y,30,light,time)
  line(x,y+42,x,y+64,light,6)
}
sprite('coral',95,318,82,'#fa9276')
sprite('gem',190,313,72,'#a9f4fa',time)
sprite('gem',248,328,46,'#9abaff',-time)
sprite('diver',168,230+8*sin(time*2),92,'#ffb853')
circle(466,340,106,'#10304c')
circle(466,340,97,'#2a91a7')
circle(466,340,87,'#18425f')
sprite('diver',466,312+4*sin(time),90,'#fb948c')
rect(28,22,904,66,'#091f35',18)
text('TIDE  FOUNDRY',60,55,24,'#affaff','left')
text('AIR   '+s.reef.air+'s',418,55,22,s.reef.air<10?'#ff9980':'#e5fcff','center')
text('POWER   '+s.grid.lit+'  /  3',892,55,22,'#8fffd4','right')
rect(24,348,912,165,'#091f35',18)
text(s.note,480,375,23,'#ffe2a1','center')
for(let n=0;n<3;n++){
  const x=42+298*n
  const ready=n===0||n===1&&s.bag.ore>=2||n===2&&s.bag.credits>=3&&s.guild.permits>0
  rect(x,400,280,94,ready?'#1c5363':'#163752',14)
  if(ready)rect(x+36,490,208,4,'#8fffd4',2)
}
text('SPACE  /  Mine',182,432,25,'#8fffd4','center')
text('Ore   '+s.bag.ore,182,471,21,'#defcff','center')
text('E  /  Trade',480,432,25,'#8fffd4','center')
text('2 ore for '+s.quote+' credits',480,471,21,'#defcff','center')
text('Q  /  Build',778,432,25,'#8fffd4','center')
text(s.bag.credits+' cr   •   '+s.guild.permits+(s.guild.permits===1?' permit':' permits'),778,471,21,'#defcff','center')
rect(354,163,224,72,'#10304c',18)
text('Ship in '+ceil(eventIn(s.q,'freighter')/30)+'s',466,211,18,'#83f9f6','center')
text(s.sol.trades?'Sol   •   '+s.sol.trades+' trades':'Sol   •   Guild trader',466,185,19,'#fff6d3','center')`},
  ],
}
