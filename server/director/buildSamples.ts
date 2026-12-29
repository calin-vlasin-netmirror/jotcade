// Twelve answers a model could give for the building base, written by hand.
// Tests and the comparison sheet use them without any AI cost.
type Answer=Record<string,unknown>
const part=(line:string)=>{const [name,figure,color,trim]=line.split('|');return {name,figure,color:'#'+color,trim:'#'+trim}}
/** name|figure|colour|trim|role|price|makes|needs|near */
const b=(line:string)=>{const v=line.split('|'),n=(k:number)=>Number(v[k]??-1);return {...part(line),role:v[4],price:n(5),makes:n(6),needs:n(7),near:n(8)}}
/** name|figure|colour|trim|kind */
const foe=(line:string)=>({...part(line),kind:line.split('|')[4]})
const boss=(line:string)=>({...part(line),act:line.split('|')[4]})
const good=(line:string)=>line.split(' ').map(v=>({name:v.split(':')[0].replace(/_/g,' '),color:'#'+v.split(':')[1]}))
const map=(shape:string,floor:string,colors:string,decor:string,rich:string)=>{
  const [ground,pattern,path,ore]=colors.split(' ').map(c=>'#'+c)
  return {shape,floor,ground,pattern,path,decor:decor.split(' '),richName:rich,rich:ore}
}
const look=(finish:string,backdrop:string,colors:string,music='drive')=>{
  const [ink,accent,good,danger]=colors.split(' ').map(c=>'#'+c)
  return {finish,backdrop,ink,accent,good,danger,music}
}
const code=(lines:Record<string,string[]>)=>({init:[],step:[],kill:[],leak:[],build:[],wave:[],make:[],draw:[],...lines})
const game=(prompt:string,title:string,answer:Answer)=>({prompt,title,
  answer:{result:'game',locale:'ro',view:'2d',goal:'waves',waves:8,minutes:5,level:'normal',goods:good('Bani:ffd166'),foes:[],boss:null,figures:[],words:[],...answer} as Answer})

export const buildSamples=[
  game('Un tower defense în livada bunicii, cu albine și sperietori contra insectelor.','Livada bunicii',{
    objective:'Pune apărători lângă potecă. Nu lăsa gândacii să ajungă la mărul bătrân.',
    map:map('bend','grass','7fb65a 6aa348 d9b77a 8a5a2b','flower tree','Pământ bun'),look:look('soft','meadow','fffbe8 ffb703 8ad65c e4572e','calm'),
    goods:good('Mere:e5484d'),core:part('Mărul bătrân|greattree|3f8f46|e5484d'),
    buildings:[b('Stup|dish|ffb703|7a4a12|gun|1'),b('Praștie|ballista|a86b32|f4d58d|sniper|2'),b('Stropitoare|tank2|4aa8d8|e8f6ff|frost|2'),b('Pepene|mortar|2f8f4e|d9f2b4|cannon|2'),b('Capcană cu miere|spikes|f2a93b|7a4a12|trap|1'),b('Sperietoare|totem|c9803d|7a3e1d|booster|2')],
    foes:[foe('Furnică|beetle|7a3b2e|2b1a16|walker'),foe('Țânțar|wasp|5b6c8f|cfd8ea|flyer'),foe('Omidă|serpent|6aa84f|d9ead3|brute'),foe('Purici|beetle|3d3d3d|8c8c8c|swarm')],
    boss:boss('Coropișnița|spider|6b3f2a|e0a458|summon'),
    twist:{name:'Vântul de toamnă',hint:'La 25 de secunde apasă indicatorul: vântul încetinește toți gândacii.',rule:{on:'button',every:25,effect:'slow'},code:null}}),
  game('3D sci-fi tower defense on a space station with lasers and drones.','Relay Nine',{
    locale:'en',view:'3d',waves:10,objective:'Build guns along the corridor and keep the reactor of Relay Nine alive.',
    map:map('snake','metal','2a3350 354168 11182b 5be7ff','rock lantern','Power node'),look:look('neon','orbit','e6f4ff 5be7ff 6dffb0 ff5470','battle'),
    goods:good('Energy:5be7ff'),core:part('Reactor|reactor|5be7ff|ffffff'),
    buildings:[b('Pulse gun|turret|5be7ff|ffffff|gun|1'),b('Rail gun|scope|b388ff|ffffff|sniper|3'),b('Tesla coil|coil|ffe45e|ff9f1c|chain|2'),b('Cutter beam|obelisk|ff5470|ffd6de|beam|2'),b('Cryo vent|dish|9be4ff|ffffff|frost|2'),b('Relay mast|spire|6dffb0|ffffff|booster|2')],
    foes:[foe('Scout|drone|ff8fa3|ffffff|walker'),foe('Dart|fighter|ffb347|ffffff|runner'),foe('Hull mite|beetle|ff5470|ffd6de|swarm'),foe('Shielded crab|spider|c77dff|ffffff|shield'),foe('Glider|saucer|ff9f1c|ffffff|flyer')],
    boss:boss('Null Titan|golem|ff5470|2b0b14|jam'),
    twist:{name:'Overcharge',hint:'Every 12 kills all guns fire faster for a while.',rule:{on:'kill',every:12,effect:'boost'},code:null}}),
  game('Castel medieval asediat pe două drumuri, stil desen pe pergament.','Asediul de la Răscruce',{
    waves:9,objective:'Două drumuri duc la poartă. Întărește zidurile înainte de fiecare val.',
    map:map('fork','soil','d8c49a c7b185 a9855a 7d6b57','tree rock','Piatră'),look:look('paper','castle','fff6dc c0392b 6a994e 8c1c13','battle'),
    goods:good('Galbeni:e0a800'),core:part('Poarta|castle|9c8f7f|c0392b'),
    buildings:[b('Arcași|ballista|8a5a2b|f1e3c0|gun|1'),b('Catapultă|mortar|6d6875|e0c9a6|cannon|2'),b('Turn înalt|spire|7f8c8d|c0392b|sniper|2'),b('Smoală|cauldron|2d2a26|e07a1f|poison|1'),b('Țepi|spikes|7a4a2b|d9d2c5|trap|1'),b('Steag|banner|c0392b|e0a800|booster|2')],
    foes:[foe('Tâlhar|knight|8d6e63|3e2723|walker'),foe('Călăreț|wolf|6d4c41|ffffff|runner'),foe('Scutier|knight|546e7a|cfd8dc|shield'),foe('Vraci|mage|7b1fa2|e1bee7|healer'),foe('Berbec|tank|5d4037|a1887f|brute')],
    boss:boss('Baronul Negru|knight|212121|c0392b|charge'),
    twist:{name:'Mândria satului',hint:'La fiecare două clădiri noi satul dă bani în plus.',rule:{on:'build',every:2,effect:'money'},code:null}}),
  game('Mars colony in 3D: mine ice, make fuel and hold off the dust worms until the rocket is full.','Red Tide Station',{
    locale:'en',view:'3d',goal:'stock',waves:5,minutes:6,objective:'Make enough fuel to launch the rocket before the storm. Guard it from the worms.',
    map:map('open','sand','b5532f a04526 8a3a20 9be4ff','rock lantern','Ice field'),look:look('soft','dunes','fff1e6 ffb347 8ce99a ff4d4d'),
    goods:good('Credits:ffd166 Ice:9be4ff Fuel:c77dff'),core:part('Rocket|rocket|f1f5f9|e63946'),
    buildings:[b('Ice drill|mine|7fd1ea|ffffff|maker|1|1'),b('Refinery|factory|c77dff|ffffff|works|2|2|1|0'),b('Solar farm|dish|ffd166|33415c|maker|2|0'),b('Sentry|turret|e2e8f0|e63946|gun|1'),b('Mortar|mortar|94a3b8|ffb347|cannon|2'),b('Arc fence|coil|7dd3fc|ffffff|chain|2')],
    foes:[foe('Dust worm|serpent|e07a3f|ffe0c2|walker'),foe('Skitter|spider|5c2a1a|ffb347|swarm'),foe('Boulder back|golem|8a5a44|ffcf99|brute')],
    twist:{name:'Dust storm',hint:'Every 45 seconds the storm slows every worm.',rule:{on:'time',every:45,effect:'slow'},code:null}}),
  game('Joc de construit un orășel medieval liniștit, cu câmpuri, moară și case.','Târgul de pe deal',{
    goal:'people',waves:0,minutes:6,level:'easy',objective:'Construiește ferme, mori și case. Adu destui locuitori înainte de iarnă.',
    map:map('none','grass','9cc46b 86b356 c8a96a c98b2b','tree rock','Pământ negru'),look:look('soft','meadow','fffaf0 f4a259 7fc96b d1495b','calm'),
    goods:good('Bani:f6c344 Grâu:e3b23c Pâine:c97b3d'),core:part('Fântâna|shrine|8fa3ad|4aa8d8'),
    buildings:[b('Ogor|field|e3b23c|8ab04a|maker|1|1'),b('Moară|mill|b5654a|fff1d6|works|2|2|1|0'),b('Casă|hut|d1603d|ffe8b8|home|1|-1|2|4'),b('Târg|market|c0392b|fff3e0|maker|2|0'),b('Biserică|spire|e8dcc4|7a5c43|booster|3')],
    twist:{name:'Zi de târg',hint:'La fiecare 12 livrări prețurile scad pentru câteva secunde.',rule:{on:'make',every:12,effect:'discount'},code:null}}),
  game('Cozy 3D toy factory with conveyor feeling: wood, paint and toys before Christmas.','Tinsel & Timber',{
    locale:'en',view:'3d',goal:'stock',waves:0,minutes:6,objective:'Saw wood, mix paint and finish enough toys before the sleigh leaves.',
    map:map('none','snow','e8f1f8 d3e2ee b7c9d8 a9713f','tree rock','Old forest'),look:look('soft','tundra','ffffff ff6b6b 5fd38d ff9f43','calm'),
    goods:good('Coins:ffd166 Wood:b5793f Toys:ff6b6b'),core:part('Sleigh post|market|c1121f|fff3e0'),
    buildings:[b('Sawmill|mill|a9713f|fff1d6|maker|1|1'),b('Toy bench|factory|ff6b6b|ffffff|works|2|2|1|0'),b('Cocoa stand|oven|8d5524|ffe8d6|maker|1|0'),b('Music box|totem|7bdff2|ffffff|booster|2')],
    twist:{name:'Elf shift',hint:'Tap the meter every 20 s: all workshops speed up.',rule:{on:'button',every:20,effect:'boost'},code:null}}),
  game('Apără reciful de corali de plastic și pește-spadă, traseu în spirală.','Inima recifului',{
    waves:8,objective:'Curentul duce gunoiul spre inima recifului. Oprește-l cu corali vii.',
    map:map('spiral','water','1f7a8c 2b8ea1 bfdbe8 ff7f6b','coral rock','Coral roșu'),look:look('soft','reef','eafcff ffd166 7ae582 ff595e','calm'),
    goods:good('Perle:fff3c4'),core:part('Inima|jelly|ff7fae|ffe5ef'),
    buildings:[b('Anemonă|cauldron|ff7f6b|ffe066|gun|1'),b('Arici de mare|crystal|5e548e|d6ccff|cannon|2'),b('Meduză|jelly|b388ff|ffffff|chain|2'),b('Curent rece|dish|9be4ff|ffffff|frost|1'),b('Scoică|dome|ffd6a5|ff7fae|booster|2')],
    foes:[foe('Pungă|ghost|e0e0e0|9e9e9e|walker'),foe('Doză|tank|c1121f|ffffff|shield'),foe('Paie|wasp|06d6a0|ffffff|swarm'),foe('Pește-spadă|fish|577590|ffffff|runner'),foe('Butoi|golem|3d405b|f2cc8f|splitter')],
    boss:boss('Plasa fantomă|spider|264653|e9c46a|shield'),
    twist:{name:'Flux și reflux',hint:'Valul mare lovește tot ce plutește, din 30 în 30 de secunde.',rule:{on:'time',every:30,effect:'blast'},code:code({
      init:['t.x=-1;'],step:['t.n++;','t.fill=min(1,t.n/900);','if(t.n>=900){t.n=0;t.x=0;note("Fluxul!",s.look.accent);sound("boom");}','if(t.x>=0){','  t.x+=0.2;','  for(let f of s.foes)if(abs(f.x-t.x)<0.25){hit(f,26);f.slow=60;}','  if(t.x>15)t.x=-1;','}'],
      draw:['if(t.x>=0)for(let k=0;k<9;k++)disc(t.x+sin(k+t.x)*0.3,k+0.5,0.42,k%2?"#bff4ff":"#7fdcf0");']})}}),
  game('Candy kingdom tower defense for little kids with gummy bears.','Gumdrop Guard',{
    locale:'en',waves:6,level:'easy',objective:'Place sweets by the road and tickle the gummies before they eat the cake.',
    map:map('zigzag','snow','ffd6e8 ffc2dc fff4c9 ff8fab','flower mushroom','Sugar'),look:look('flat','meadow','ffffff ff5d8f 5fd38d ff924c','calm'),
    goods:good('Candy:ff5d8f'),core:part('The cake|cook|ffffff|ff8fab'),
    buildings:[b('Sprinkler|turret|ff5d8f|ffffff|gun|1'),b('Jelly cannon|mortar|9b5de5|f1c0e8|cannon|2'),b('Ice lolly|coil|7bdff2|ffffff|frost|1'),b('Lollipop|banner|f15bb5|fee440|booster|2')],
    foes:[foe('Red gummy|blob|ff4d6d|ffffff|walker'),foe('Jumping bean|blob|80ed99|ffffff|runner'),foe('Big gummy|golem|ffb703|ffffff|brute')],
    twist:{name:'Sugar rush',hint:'Every 3 upgrades you get extra candy.',rule:{on:'upgrade',every:3,effect:'money'},code:null}}),
  game('Port de pirați în 3D, atacat din două părți. Tunuri și farmec de caraibe.','Golful Ancorei',{
    view:'3d',waves:9,level:'hard',objective:'Vin din ambele capete ale golfului. Ține comoara în siguranță.',
    map:map('twin','sand','e6c98a d8b974 3d8fb0 ffd166','boat rock','Aur îngropat'),look:look('soft','reef','fffaf0 ff9f1c 70e000 e63946','battle'),
    goods:good('Dubloni:ffd166'),core:part('Comoara|chest|b5651d|ffd166'),
    buildings:[b('Tun|mortar|3a3a3a|c0a062|cannon|2'),b('Flintă|scope|7a4a2b|e0c097|sniper|2'),b('Papagali|dish|2a9d8f|e9c46a|gun|1'),b('Butoi cu rom|tank2|8d5524|ffb347|poison|1'),b('Depozit|market|bc6c25|fefae0|maker|2|0'),b('Farul|spire|f1faee|e63946|booster|2')],
    foes:[foe('Marinar|knight|1d3557|f1faee|walker'),foe('Barcă iute|boat|457b9d|ffffff|runner'),foe('Pescăruș|wasp|f1faee|f4a261|flyer'),foe('Galion|submarine|6d4c41|ffd166|brute')],
    boss:boss('Amiralul|submarine|1d3557|e63946|summon'),
    twist:{name:'Recompensa',hint:'După fiecare val primești plată dublă câteva secunde.',rule:{on:'wave',every:1,effect:'bounty'},code:null}}),
  game('Haunted manor maze: players build walls and towers and ghosts must walk around them.','Wax & Whispers',{
    locale:'en',waves:9,objective:'Ghosts walk around your candles. Build a maze and let none reach the bell.',
    map:map('open','stone','2b2640 363052 1f1b30 b8f2a8','lantern rock','Grave soil'),look:look('neon','castle','f4efff ffb86b 9cf6a8 ff6e8a'),
    goods:good('Wax:ffb86b'),core:part('The bell|shrine|c9b458|fff6c9'),
    buildings:[b('Candle|coil|ffb86b|fff1c9|gun|1'),b('Mirror|obelisk|a5d8ff|ffffff|beam|2'),b('Salt circle|spikes|ffffff|b8b8d1|trap|1'),b('Iron bell|cauldron|7d7f9a|ffb86b|frost|2'),b('Gargoyle|totem|6c757d|ff6e8a|chain|3')],
    foes:[foe('Whisper|ghost|cdb4ff|ffffff|walker'),foe('Fading maid|ghost|ff9ec7|ffffff|ghost'),foe('Bat|wasp|7a6ff0|ffffff|flyer'),foe('Butler|mask|8ecae6|ffffff|brute')],
    boss:boss('Lady Ash|mask|ff6e8a|2b2640|mend'),
    twist:{name:'Second wick',hint:'After 3 hits on the bell its light grows back a little.',rule:{on:'leak',every:3,effect:'repair'},code:null}}),
  game('Oraș solar pe apă: crești populația, dar furtunile trimit drone stricate.','Orașul Aurora',{
    goal:'people',waves:5,minutes:7,objective:'Adu locuitori în orașul solar și apără-l de dronele scăpate de sub control.',
    map:map('cross','metal','cfe8ef bcdbe5 8fb3c0 2ec4b6','lantern flower','Curent cald'),look:look('flat','skyline','f7fdff ffb703 3ddc97 ef476f'),
    goods:good('Credite:ffd166 Alge:3ddc97'),core:part('Turnul solar|spire|fdfcdc|ffb703'),
    buildings:[b('Fermă de alge|dome|3ddc97|e0fff4|maker|1|1'),b('Bloc plutitor|block|4895ef|fff3b0|home|2|-1|1|0'),b('Panou solar|dish|1d3557|ffd166|maker|1|0'),b('Turelă|turret|ef476f|ffffff|gun|1'),b('Magnet|coil|7209b7|ffffff|chain|2')],
    foes:[foe('Dronă|drone|6c757d|ef476f|walker'),foe('Dronă rapidă|fighter|adb5bd|ef476f|runner'),foe('Roi|wasp|495057|ffd166|swarm')],
    twist:{name:'Bateria mare',hint:'La 10 inamici învinși clădirile lucrează mai repede.',rule:{on:'kill',every:10,effect:'boost'},code:null}}),
  game('Ant colony: gather leaves, grow fungus and stop the beetles underground.','Under the Oak',{
    locale:'en',goal:'stock',waves:4,minutes:6,objective:'Grow enough fungus for the queen while beetles dig toward her.',
    map:map('bend','soil','6b4a2f 5a3d26 a57c52 7ec850','mushroom sprout','Leaf root'),look:look('paper','grove','fff3df ffb347 9bdc5f ff5a4d','calm'),
    goods:good('Crumbs:f6d186 Leaves:7ec850 Fungus:e8b4ff'),core:part('The queen|beetle|c0562f|ffd9a0'),
    buildings:[b('Leaf cutters|field|7ec850|3f7d20|maker|1|1'),b('Fungus farm|dome|e8b4ff|ffffff|works|2|2|1|0'),b('Crumb store|mine|f6d186|8a5a2b|maker|1|0'),b('Soldiers|ballista|c0562f|ffd9a0|gun|1'),b('Acid spitter|cauldron|b5e550|3f7d20|poison|2')],
    foes:[foe('Beetle|beetle|2f3e46|84a98c|walker'),foe('Mite|spider|9a031e|ffb4a2|swarm'),foe('Stag|tank|1b263b|778da9|shield')],
    twist:{name:'Queen’s call',hint:'Every 8 deliveries the queen sends extra fungus.',rule:{on:'make',every:8,effect:'goods'},code:null}}),
]
