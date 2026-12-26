// Twenty independent scenarios, each with five variations in art direction,
// payout and perspective. These are scripted game loops, not 100 genres.
const stories=[
  ['Drive a rover', 'E boards the rover, Up drives to the beacon, E exits, Space gathers a crystal on foot, Q builds an outpost. Require that order.', 'b;up;b;a;c','b;up;a;c','up;b;a;c'],
  ['Sort parcels', 'Space picks up one parcel. Right moves from the depot to the dock. E ships only a loaded parcel at the dock.', 'a;right;b','right;b','a;b'],
  ['Defend a tower', 'Start with zero ammo. Each Space press loads one round, up to 2. E shoots only with a full magazine, consuming both rounds. Q reports victory once the raider is hit.', 'a;a;b;c','a;b;c','a;a;c'],
  ['Trade at the harbor', 'Left buys salt, Right exchanges salt for silk, Space delivers silk. Start empty. A failed trade changes nothing.', 'left;right;a','right;a','left;a'],
  ['Uncover a relic', 'Open three seals with Up, Left, Down in order. Wrong inputs reset the sequence. E opens the vault only when all seals are lit.', 'up;left;down;b','up;down;b','left;up;down;b'],
  ['Grow an orchard', 'Plant with Space, water with E, pick with Q. Each action needs the previous state, starting from an empty pot.', 'a;b;c','b;c','a;c'],
  ['Cast a spell', 'Two distinct taps on Space, then one press of Q, charge a rune. E casts only the charged rune. Holding Space counts once.', 'a;a;c;b','a 12;c;b','a;a;b'],
  ['Catch a train', 'Up walks to the ticket office. Space collects a ticket there. Down returns to the platform. E boards only on the platform with a ticket.', 'up;a;down;b','up;down;b','up;a;b'],
  ['Navigate the stars', 'Start at home. A Right press jumps to a red planet, Space takes a sample there, Left brings it home, Q delivers it at home.', 'right;a;left;c','a;left;c','right;a;c'],
  ['Forge a key', 'Space mines one ore per tap. E trades exactly three ores for a key. Up exits only with the key.', 'a;a;a;b;up','a;a;b;up','a;a;a;up'],
  ['Salvează un scafandru','E pregătește tubul de aer, Jos scufundă barca doar dacă tubul e pregătit, Spațiu ia scafandrul de sub apă, Sus îl duce acasă.', 'b;down;a;up','down;a;up','b;down;up'],
  ['Construiește un pod','Fiecare apăsare separată pe Q adună un lemn. E consumă două lemne pentru pod. Dreapta traversează doar după construcție.', 'c;c;b;right','c;b;right','c;c;right'],
  ['Rezolvă o negociere','Spațiu pornește dialogul, Stânga cere oferta numai în dialog, Q acceptă oferta activă și primește cheia. E deschide poarta cu cheia.', 'a;left;c;b','left;c;b','a;left;b'],
  ['Creează un joc de curse','Pornește cu E. Sus trece de primul punct, Dreapta de al doilea, Spațiu trece linia de sosire. Respectă strict ordinea.', 'b;up;right;a','up;right;a','b;right;a'],
  ['Aprinde un far','Apasă simultan Stânga și Dreapta pentru a porni generatorul. Spațiu aprinde farul numai cu energie. E salvează nava dacă farul e aprins.', 'left+right;a;b','left;right;a;b','left+right;b'],
  ['Ghidează un curier','Sus ajunge în piață. E ridică pachetul doar în piață. Dreapta ajunge la turn. Q livrează numai la turn cu pachetul.', 'up;b;right;c','up;right;c','up;b;c'],
  ['Pilotează un avion','Q pregătește motorul, Sus decolează cu motorul pregătit, E deschide parașuta numai în aer, Jos aterizează cu parașuta.', 'c;up;b;down','c;up;down','up;b;down'],
  ['Protejează grădina','Dreapta alege sera, E ridică scutul deasupra serei alese, Spațiu respinge grindina numai cu scutul activ.', 'right;b;a','b;a','right;a'],
  ['Eliberează un robot','E aprinde lanterna. Stânga descoperă panoul dacă lanterna e aprinsă. E deschide panoul descoperit. Q eliberează robotul doar după deschidere.', 'b;left;b;c','b;left;c','left;b;c'],
  ['Organizează o expediție','Spațiu ia busola. Sus activează traseul dacă am busola. Dreapta găsește comoara pe traseul activ. E o aduce în tabără.', 'a;up;right;b','up;right;b','a;up;b']
]
export const matrix={}
for(let v=0;v<5;v++)for(const [i,[name,actions,win,negative,other]] of stories.entries()){
  const format=(i+v)%2?'3d':'2d',points=55+v*25+i
  const mood=['polar night','electric dusk','copper sunset','lantern woods','blue lagoon'][v]
  const prompt=i<10?'Build a '+format.toUpperCase()+' game. '+name+'. '+actions+' Award exactly '+points+' points and win on the final successful action. Start at zero. No other scoring or automatic movement. One press per action, no timer. Make each transition visible. Art direction '+mood+'.':
    'Creează un joc '+format.toUpperCase()+'. '+name+'. '+actions+' Câștig și primesc exact '+points+' puncte doar la ultima acțiune reușită. Pornesc de la zero. Fără alte puncte, fără mișcare automată sau timp limită. O apăsare per acțiune. Arată progresul. Stil vizual '+mood+'.'
  matrix['loop-'+(i+1)+'-'+(v+1)]={format,prompt,tests:[[negative,'running',0],[other,'running',0],['wait 30','running',0],[win,'won',points]]}
}
