// Sixteen answers a model could give for the puzzle base, one for each puzzle,
// written by hand. Tests and the comparison sheet use them without any AI cost.
type Answer=Record<string,unknown>
const e=(name:string,items:string,by=' ')=>({name,items:items.split(by)})
const piece=(name:string,figure:string,color:string,trim='#ffffff')=>({name,figure,color,trim})
const look=(scene:string,finish:string,colors:string,music='calm')=>{
  const [top,bottom,tile,ink,accent,good,bad]=colors.split(' ').map(c=>'#'+c)
  return {scene,finish,top,bottom,tile,ink,accent,good,bad,music}
}
const code=(part:Record<string,string[]>)=>({init:[],step:[],good:[],miss:[],move:[],round:[],draw:[],...part})
const game=(prompt:string,title:string,answer:Answer)=>({prompt,title,
  answer:{result:'game',locale:'ro',level:'normal',rounds:4,daily:true,hidden:false,pieces:[],figures:[],content:[],words:[],...answer} as Answer})

export const puzzleSamples=[
  game('Un joc zilnic în care ghicești un cuvânt de cinci litere din bucătăria bunicii.','Cuvântul din cuptor',{
    objective:'Ghicește cuvântul de cinci litere. Verde e la locul lui, galben e în altă parte.',puzzle:'guess',limit:'mistakes',rounds:3,
    look:look('dots','card','5a2a1f 2a1310 fff1d6 3a1d12 ff9f43 5cb85c e05a47'),pieces:[piece('Pâinea','cook','#ffe3b0','#c96f3b')],
    content:[e('Bucătărie','pâine făină mălai carne pește ardei ceapă roșii sarea piper cafea ceaiuri masă mazăre fasole lapte unture brânză smântână iaurt prune mere caise nucă salam supă ciorbă friptură sarma cozonac tort biscuit gogoașă cireșe vișine struguri linte orez grâu aluat drojdie coacă frige gustă untură miere zahăr bulion borș sarmale oțet ulei hrean mărar leuștean cimbru gutui pepene afine zmeură mure alune praz varză morcov usturoi țelină salată dovleac vinete ghebe hribi cușcuș crema sirop dulce amară acrit sărat crudă fript copte tigaie cratiță oală ceaun linguri cuțit furcă pahar ceașcă farfurie')],
    twist:{name:'Miros de scorțișoară',hint:'La fiecare 3 încercări bucătarul îți șoptește o literă.',rule:{on:'move',every:3,effect:'hint'},code:null}}),
  game('Word search about the deep ocean with glowing words.','Glowing Depths',{
    locale:'en',objective:'Find every hidden word before the air runs out.',puzzle:'search',limit:'time',rounds:4,
    look:look('waves','neon','04263f 020b1c 0f3a5a d8fbff 3ce8ff 56f0a8 ff6b81'),pieces:[piece('Diver','diver','#ffd166')],
    content:[e('Sea animals','whale shark octopus squid turtle lobster dolphin urchin seal oyster'),e('Deep places','trench reef cave ridge abyss canyon vent wreck lagoon'),e('On the ship','anchor deck mast rudder cabin sailor captain rope galley'),
      e('Diving','mask fins tank valve bubble depth hose snorkel buoy'),e('Water words','wave tide foam current ripple splash drift storm spray')],
    twist:{name:'Air bubble',hint:'Three words in a row bring a bubble of air: more time.',rule:{on:'streak',every:3,effect:'time'},code:null}}),
  game('Un rebus mic despre istoria României, câte unul pe zi.','Rebusul de la han',{
    objective:'Completează rebusul. Apasă pe un cuvânt ca să îi vezi indiciul.',puzzle:'cross',limit:'none',rounds:3,
    look:look('plain','paper','e9dcc0 cbb78e fffaf0 2c2118 9c3d2e 7aa35a c8553d'),
    content:['Domnul care a ridicat Voronețul|Ștefan','Capitala Daciei romane, pe scurt|Ulpia','Rege dac învins de Traian|Decebal','Regele care i-a unit pe daci|Burebista','Voievod vestit pentru țepe|Vlad','Orașul Unirii din 1918|Alba','Primul domn al Principatelor Unite|Cuza','Prima regină a României|Elisabeta','Râul care trece prin București|Dâmbovița','Munții din mijlocul țării|Carpați',
      'Orașul lui Ștefan cel Mare|Suceava','Mănăstire cu fațade pictate|Moldovița','Port la Marea Neagră|Constanța','Arma dacilor cu lama curbă|falx','Metal scos din Apuseni|aur','Fluviu la granița de sud|Dunăre','Pasăre de pe stemă|acvilă','Cetate de lângă Bran|Râșnov','Oraș cu Biserica Neagră|Brașov','Fruct din care se face țuica|prună','Dans vechi în cerc|hora','Instrument de păstor|nai','Animal de pe steagul dacic|lup','Locuința țăranului de la munte|casă'].map(line=>e(line.split('|')[0],line.split('|')[1])),
    twist:{name:'Lumânarea hangiului',hint:'După fiecare două cuvinte bune primești un indiciu.',rule:{on:'good',every:2,effect:'points'},code:null}}),
  game('Group four words that belong together, theme: everyday life and nature.','Four of a Kind',{
    locale:'en',objective:'Find four groups of four. Four mistakes end the game.',puzzle:'groups',limit:'mistakes',rounds:3,
    look:look('tiles','block','f7c59f efa56f fff7ea 33272a e4572e 57a773 b8336a'),
    content:['Kinds of bread|rye|naan|pita|bagel','Things that ring|phone|bell|alarm|doorbell','Things with teeth|comb|saw|zipper|gear','Card games|bridge|rummy|poker|snap','Weather|hail|sleet|drizzle|gale','Parts of a shoe|sole|tongue|lace|heel','Units of time|second|minute|decade|fortnight','Trees|ash|elm|cedar|willow',
      'Dances|tango|waltz|salsa|polka','Birds|crane|swift|robin|finch','Types of cheese|brie|feta|gouda|cheddar','On a desk|stapler|lamp|mug|notebook','Shades of blue|navy|teal|azure|cobalt'].map(line=>e(line.split('|')[0],line.split('|').slice(1).join('|'),'|')),
    twist:{name:'Second chance',hint:'Two groups in a row give you a shield for the next mistake.',rule:{on:'streak',every:2,effect:'shield'},code:null}}),
  game('Joc de cuvinte cu litere în cerc, pe o plajă la apus.','Scoici și silabe',{
    objective:'Leagă literele din scoici și găsește toate cuvintele.',puzzle:'wheel',limit:'none',rounds:4,
    look:look('hills','glass','ff9e6d 6b3fa0 fff0e0 4a2545 ff5d8f 2ec4b6 e63946'),
    content:[e('castel','castel cale alte sac act tac case scale lac last ceas'),e('marine','marine mare mină rame mai arin rime are mine arme ani nea'),e('pietre','pietre piet rit trei piere pere ire tip tir peri'),e('soarec','soare sare rosa oase cer rac soc arc rece cap oare acer'),
      e('barcă','bar bac arc crab cab rac abc bara'),e('litera','litera tare rial altei tir lira arte real alt rata trai ilar')],
    twist:{name:'Mareea',hint:'La fiecare 40 de secunde valul aduce o stea pe o literă.',rule:{on:'time',every:40,effect:'star'},code:null}}),
  game('Quiz despre spațiu pentru copii, cu un robot simpatic.','Întreabă-l pe Robo',{
    objective:'Răspunde corect la întrebările lui Robo despre spațiu.',puzzle:'quiz',limit:'mistakes',rounds:4,level:'easy',
    look:look('orbit','glass','1b1f4b 0b0d26 e9ecff 1b1f4b ffd23f 3ddc97 ff5c7a'),pieces:[piece('Robo','robot','#7de8ff')],
    content:['Care planetă este cea mai apropiată de Soare?|Mercur|Venus|Marte|Neptun','Ce planetă are cele mai vizibile inele?|Saturn|Marte|Pământ|Mercur','Cum se numește satelitul natural al Pământului?|Luna|Titan|Europa|Phobos','Ce stea este cea mai apropiată de noi?|Soarele|Sirius|Steaua Polară|Vega','Cine a pășit primul pe Lună?|Neil Armstrong|Iuri Gagarin|Buzz Aldrin|Laika',
      'Ce planetă este numită planeta roșie?|Marte|Venus|Jupiter|Uranus','Care este cea mai mare planetă?|Jupiter|Pământ|Saturn|Marte','Cum se numește galaxia noastră?|Calea Lactee|Andromeda|Orion|Carul Mare','Cine a fost primul om în spațiu?|Iuri Gagarin|Neil Armstrong|D. Prunariu|Laika','Cât durează un an pe Pământ?|365 de zile|30 de zile|100 de zile|700 de zile',
      'Primul român în spațiu a fost|D. Prunariu|H. Oberth|A. Vlaicu|T. Vuia','Din ce este făcută coada unei comete?|Gaz și praf|Foc|Lavă|Apă caldă','Ce folosim ca să vedem stelele departe?|Telescop|Microscop|Busolă|Termometru','Ce ne ține cu picioarele pe Pământ?|Gravitația|Vântul|Magneții|Norii'].map(line=>e(line.split('|')[0],line.split('|').slice(1).join('|'),'|')),
    twist:{name:'Baterie de rezervă',hint:'Trei răspunsuri corecte la rând îi dau lui Robo o viață.',rule:{on:'streak',every:3,effect:'heart'},code:null}}),
  game('Memory cu animale din pădure, cărțile stau cu fața în jos.','Perechi în pădure',{
    objective:'Întoarce câte două cărți și găsește toate perechile.',puzzle:'pairs',limit:'moves',hidden:true,rounds:4,
    look:look('grove','card','2f5d3a 16321f f3ead2 24361f f2a541 6cc551 d1495b'),
    pieces:[piece('Vulpe','fox','#e8702a','#fff1dd'),piece('Iepure','rabbit','#b9a48c'),piece('Lup','wolf','#77838f'),piece('Ciupercă','mushroom','#d1495b'),piece('Gândac','beetle','#3d7c47','#f2c14e'),piece('Viespe','wasp','#f2b705','#2d2a26'),piece('Copac','tree','#4c9f50'),piece('Floare','flower','#c77dff')],
    twist:{name:'Licurici',hint:'La fiecare 25 de secunde un licurici arată o carte. Atinge-l!',rule:{on:'time',every:25,effect:'star'},code:code({
      init:['s.tw.x=0;','s.tw.y=0;','s.tw.a=0;'],step:['t.n++;','t.fill=min(1,t.n/600);','t.a+=0.05;','t.x=386+cos(t.a)*300;','t.y=300+sin(t.a*1.7)*180;',
        'if(t.n>=600&&i.tap&&hypot(i.x-t.x,i.y-t.y)<60){','  t.n=0;','  if(aid()){note("Licuriciul arată drumul",s.look.good);sound("spark");}','}'],
      draw:['let glow=t.n>=600?1:0.35;','disc(t.x,t.y,16*glow+3*sin(s.clock*0.2),s.look.accent+"66");','disc(t.x,t.y,6,"#fffbd0");'],
    })}}),
  game('Connect the pipes so the greenhouse plants get water.','Greenhouse Flow',{
    locale:'en',objective:'Turn the pipes until water reaches every plant.',puzzle:'pipes',limit:'moves',rounds:5,
    look:look('meadow','card','bfe8c5 5aa469 e8fff0 17402a 39c0ed 7ed957 ff7f51'),pieces:[piece('Pump','reactor','#39c0ed','#0d3b66'),piece('Seedling','sprout','#7ed957')],
    twist:{name:'Rain barrel',hint:'Every 12 turns the barrel is full and gives you 3 more moves.',rule:{on:'move',every:12,effect:'heart'},code:null}}),
  game('Oglinzi și raze de lumină într-un templu egiptean.','Lumina lui Ra',{
    objective:'Rotește oglinzile ca raza să treacă prin toate cristalele.',puzzle:'mirrors',limit:'moves',rounds:6,
    look:look('dunes','block','e3b778 8a5a2b f2d6a2 3b2412 ffcf33 63c7b2 d7263d'),pieces:[piece('Ochiul lui Ra','eye','#ffcf33','#8a5a2b'),piece('Cristal','crystal','#7de8ff','#2a6f97')],
    twist:{name:'Scarabeul',hint:'Fiecare rundă ascunde o stea. Atinge-o pentru puncte.',rule:{on:'round',every:1,effect:'star'},code:null}}),
  game('Lights out puzzle: turn on all the windows of a sleepy city.','City Lights Out',{
    locale:'en',objective:'Light every window. Each switch also flips its neighbours.',puzzle:'lights',limit:'moves',rounds:6,
    look:look('skyline','neon','1a1040 07061a 2b2560 f5f0ff ffd447 64dfdf ff4d6d','drive'),pieces:[piece('Window','lantern','#ffd447')],
    twist:{name:'Night bus',hint:'Every 30 seconds the bus brings a free hint.',rule:{on:'time',every:30,effect:'hint'},code:null}}),
  game('Un urs împinge borcane cu miere la locul lor, ca la Sokoban.','Borcanele lui Moș Martin',{
    objective:'Împinge fiecare borcan pe locul lui. Poți da înapoi oricând.',puzzle:'push',limit:'none',rounds:6,
    look:look('plain','card','a7d17a 4f8a3c ffe9b8 4a2f16 f4a62a 7bc950 d1495b'),
    pieces:[piece('Moș Martin','bear','#8a5a34','#e8c48e'),piece('Borcan','jar','#f4a62a','#fff3b0'),piece('Raft','flower','#ff7eb6')],
    figures:[{id:'bear',turn:false,parts:['circle -.45 -.75 .22 body','circle .45 -.75 .22 body','circle 0 .35 .68 body','circle 0 .45 .42 trim','circle 0 -.4 .5 body','circle 0 -.25 .24 trim','circle -.18 -.48 .07 dark','circle .18 -.48 .07 dark','circle 0 -.32 .08 dark']},
      {id:'jar',turn:false,parts:['rect 0 .15 1.3 1.4 .25 body','rect 0 -.7 1 .3 .08 #8a5a34','rect 0 .2 .8 .7 .1 trim','circle 0 .2 .18 body']}],
    twist:{name:'Albinele',hint:'Fiecare rundă ascunde un fagure. Calcă pe el pentru puncte.',rule:{on:'round',every:1,effect:'star'},code:null}}),
  game('Sort potions by colour on a witch shelf.','Potion Shelf',{
    locale:'en',objective:'Sort the potions until every flask holds one kind.',puzzle:'sort',limit:'none',rounds:6,
    look:look('castle','glass','3b1f4e 170b22 dcc6ff 2a1238 b388ff 7ae582 ff5c8a'),
    pieces:[piece('Fire','flame','#ff6b3d','#ffd166'),piece('Moon','potion','#8ecbff'),piece('Moss','mushroom','#7ae582'),piece('Star','star','#ffd447'),piece('Heart','heart','#ff5c8a'),piece('Ghost','ghost','#f1e9ff'),piece('Gem','crystal','#9b5de5','#d9b8ff')],
    twist:{name:'Black cat',hint:'Every 40 seconds the cat purrs: double points for a while.',rule:{on:'time',every:40,effect:'points'},code:null}}),
  game('Un 2048 cu păsări care cresc, de la ou la vultur.','Din ou în zbor',{
    objective:'Unește păsările la fel și ajungi la vulturul de aur.',puzzle:'merge',limit:'none',rounds:4,
    look:look('meadow','card','9ad9ff 4a90c2 f4f9ff 1d3b53 ff8c42 5cc689 ef476f'),
    pieces:[piece('Ou','ball','#fff1d6'),piece('Pui','bird','#ffd93d','#ff8c42'),piece('Vrabie','bird','#a47551','#f4e3cf'),piece('Mierlă','bird','#3a3a4a','#ffb703'),piece('Papagal','bird','#2ec4b6','#ff5d5d'),piece('Flamingo','bird','#ff8fab','#fff0f3'),piece('Păun','bird','#4361ee','#7ae582'),piece('Vultur de aur','bird','#ffc300','#9c5a00')],
    figures:[{id:'bird',turn:false,parts:['triangle -.5 .3 -.5 -.1 -1.1 -.3 trim','circle 0 .15 .62 body','circle .35 -.4 .4 body','triangle .65 -.5 .65 -.2 1.1 -.35 #ff9f1c','line -.3 .1 .15 .35 .3 trim flap','circle .45 -.48 .12 light','circle .49 -.48 .06 dark']}],
    twist:{name:'Vânt din spate',hint:'După 30 de mutări vântul ia două păsări mici de pe tablă.',rule:{on:'move',every:30,effect:'hint'},code:null}}),
  game('Block puzzle with gemstones, no timer.','Gemstone Blocks',{
    locale:'en',objective:'Place the shapes. Full rows and columns turn into points.',puzzle:'blocks',limit:'none',rounds:4,daily:false,
    look:look('aurora','glass','123c4a 061820 d5f5ee 0d2a33 5ef2c2 7ae582 ff6b6b'),
    pieces:[piece('Ruby','gem','#ff5c77'),piece('Topaz','gem','#ffc845'),piece('Emerald','gem','#36d399'),piece('Sapphire','gem','#4c8dff'),piece('Amethyst','gem','#b07bff'),piece('Amber','gem','#ff9150')],
    twist:{name:'Miner’s luck',hint:'Two clears in a row light up a star on the board.',rule:{on:'good',every:2,effect:'star'},code:null}}),
  game('Sudoku liniștit într-o grădină japoneză, unul pe zi.','Grădina cifrelor',{
    objective:'Pune fiecare cifră o singură dată pe rând, coloană și în pătrat.',puzzle:'numbers',limit:'mistakes',rounds:3,
    look:look('plain','paper','dfe8d5 a9bf9b fffdf6 2b3a2e b5473c 86b26b d1495b'),
    twist:{name:'Clopoțelul de vânt',hint:'La 8 cifre bune la rând, următoarea greșeală e iertată.',rule:{on:'streak',every:8,effect:'shield'},code:null}}),
  game('Match three cu fructe pe o tarabă din piață, cu obiective.','Taraba cu fructe',{
    objective:'Strânge fructele din comandă înainte să rămâi fără mutări.',puzzle:'match',limit:'moves',rounds:5,
    look:look('rays','card','ffe29a ff9f6b fff8e7 4a2c1a e63946 5cb85c 9d0208'),
    pieces:[piece('Măr','apple','#e63946','#5cb85c'),piece('Portocală','ball','#ff9f1c'),piece('Afină','berry','#4361ee','#8ea2ff'),piece('Lămâie','lemon','#ffd60a','#fff3b0'),piece('Pară','pear','#80b918','#6b4a2b'),piece('Prună','berry','#9d4edd','#d9b8ff')],
    figures:[{id:'apple',turn:false,parts:['circle -.25 .15 .62 body','circle .25 .15 .62 body','line 0 -.4 .1 -.9 .14 #6b4a2b','triangle .1 -.6 .6 -.9 .5 -.5 trim','circle -.35 -.05 .16 light']},
      {id:'berry',turn:false,parts:['circle -.4 .3 .5 body','circle .4 .3 .5 body','circle 0 -.3 .5 body','circle -.1 -.45 .16 trim','triangle -.3 -.7 .3 -.7 0 -1 #5cb85c']},
      {id:'lemon',turn:false,parts:['triangle -.6 -.3 -.6 .3 -1.1 0 body','triangle .6 -.3 .6 .3 1.1 0 body','circle 0 0 .75 body','circle -.2 -.25 .2 trim']},
      {id:'pear',turn:false,parts:['circle 0 .35 .68 body','circle 0 -.35 .42 body','line 0 -.7 .1 -1.05 .13 trim','circle -.25 .15 .16 light']}],
    twist:{name:'Coșul plin',hint:'La fiecare 5 potriviri coșul plin îți dă 3 mutări.',rule:{on:'good',every:5,effect:'heart'},code:null}}),
]
