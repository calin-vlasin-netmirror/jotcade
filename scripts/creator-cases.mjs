// Synthetic evaluation prompts and independent test inputs. Importing this module never makes a network request.
export const cases={
  orbit:{
    format:'3d',prompt:'Fă un joc logic 3D în spațiu pe două platforme metalice plutitoare. Vreau cer cu stele și o planetă, fără sol sau apă. Camera se rotește ușor, automat. Pune etichete ancorate în 3D, „Sol” deasupra platformei stângi și „Luna” deasupra celei drepte. O navă începe pe Sol cu 2 unități de energie. Dreapta mă mută pe Luna și Stânga pe Sol, instantaneu. Fiecare schimbare consumă 1 energie. Când nu am energie, nu mă pot muta. Cu Spațiu iau o mostră doar pe Luna, apoi cu E o livrez pe Sol. Primesc 150 puncte și câștig imediat. În rest scorul este zero. Fără limită de timp sau alte condiții.',
    tests:[['a;b','running',0],['right;a;b','running',0],['right;left;right;a;left;b','running',0],['right;a;left;b','won',150]],
  },
  runes:{
    format:'2d',prompt:'A 2D memory puzzle in an overgrown observatory. Touch a sun at the center of the top half, then press Space to spin a mirror, then touch a moon at the center of the bottom half. A wrong symbol restarts the sequence. Ignore touches far from the two symbols. Only after the completed sequence, E opens the roof for an immediate win and 70 points total. Score stays zero before that. No movement, timer or other requirements. Use visible feedback and hints. Make the objects large for mobile.',
    tests:[['a;tap 480 405;b','running',0],['tap 480 135;tap 480 405;a;tap 480 405;b','running',0],['tap 480 135;a;b','running',0],['tap 480 135;a;tap 480 405;b','won',70]],
  },
  lanterns:{
    format:'3d',prompt:'Construiește un puzzle 3D cu o procesiune de lampioane pe un ponton de lemn, într-o lagună. La fiecare apăsare separată aduc un lampion. Spațiu aduce roșu, E aduce auriu, Q aduce alb. Îmi trebuie exact ordinea alb, roșu, roșu, auriu, altfel progresul revine la zero. După încărcare țin Sus timp de 12 tickuri consecutive pentru a porni procesiunea. Dacă dau drumul devreme, reiau numai numărătoarea celor 12 tickuri. Victorie imediată și 200 puncte exact la final, scor 0 până la victorie. Fără alte condiții. Păstrează scena lizibilă pe un ecran mic.',
    tests:[['up 12','running',0],['c;a 2;b;up 12','running',0],['c;a;a;b;up 11;wait;up','running',0],['c;a;a;b;up 12','won',200]],
  },
  relay:{
    format:'2d',prompt:'Fă un puzzle 2D cu mecanici legate într-un recif. Desenează trei balize luminoase mari pe aceeași linie la înălțimea de 50% a ecranului, la mijlocul fiecărei treimi. Le ating cu mouse sau deget în ordinea dreapta, stânga, centru. Activează culoarea balizei corecte, un tap greșit pe o baliză resetează toată secvența. Un tap pe fundal nu schimbă nimic. Numai după această secvență butonul E deschide cufărul și câștig imediat. Acordă exact 45 puncte numai la victorie. Fără alte condiții, fără timer. Vreau să pot regla recompensa din Balance.',
    tests:[['tap 800 270;tap 160 270;b','running',0],['tap 800 270;tap 480 270;tap 160 270;tap 480 270;b','running',0],['tap 800 270;tap 160 270;tap 480 270','running',0],['tap 800 270;tap 50 30;tap 160 270;tap 480 270;b','won',45]],
  },
  smith:{
    format:'2d',prompt:'Un joc 2D de crafting cu inventar, forjă și poartă, pe un singur ecran. Noapte, jar și ruine. Încep cu zero cristale și fără cheie. La fiecare apăsare separată a tastei Spațiu adun un cristal, maximum 3. Ținerea tastei apăsate contează o singură dată. E consumă două cristale și îmi dă o cheie dacă am resurse și nu am deja cheie. Q deschide poarta doar dacă în acel moment am și cheia și încă un cristal, cu victorie imediată și exact 120 puncte. Orice comandă dată prea devreme nu are efect. Zero puncte până câștig. Fără timp limită sau deplasare. Arată inventarul și poarta în scenă.',
    tests:[['a 30;b;a;c','running',0],['a;a;b;c','running',0],['a;b;a;a;c','running',0],['a;a;b;a;c','won',120],['a;a;a;b;c','won',120]],
  },
  station:{
    format:'3d',prompt:'Make a 3D orbital cargo puzzle with three platforms in a row and a moving cargo drone. Start empty on the middle platform, no timer. Each distinct press of Left or Right instantly moves one platform, never past the ends. At the left dock Space picks up a battery. At the middle dock E charges the carried battery. Only at the right dock Q delivers a charged battery, immediately winning 95 points total. No other scoring or requirements. Early actions and actions at the wrong docks do nothing. Never lose the battery or charge on movement. Show three distinct docks, the battery status and a starry backdrop.',
    tests:[['left;a;right;right;b;c','running',0],['left;a;right;b;c','running',0],['a;b;right;c','running',0],['left;a;right;b;right;c','won',95]],
  },
  remix:{
    format:'3d',prompt:'În jocul existent, schimbă doar recompensa pentru fiecare cristal deja livrat la far, de la 250 la 400 de puncte. Păstrează restul formulei de scor, grafica și toate comenzile, temporizatoarele, regulile și testele actuale.',
    tests:[],
  },
  orchard:{
    format:'2d',prompt:'Creează în 2D un puzzle de grădină numit Sera de cristal, cu mecanici legate între ele și un singur ecran. Încep cu 0 apă, sol uscat și un mugure. Țin apăsate simultan Stânga și Dreapta ca să pompez. După 15 tick-uri consecutive obțin o picătură și pompa se resetează. Întreruperea înainte de 15 resetează progresul. Cu Space consum o picătură și ud solul, apoi E aprinde lampa și înflorește planta doar dacă solul este ud. La înflorire câștig cu 80 puncte. În rest scor 0. Nu pierd. Vreau lămpi aurii suspendate, frunze de smarald, sticlă turcoaz, floarea mare în centru și feedback pentru fiecare acțiune. Jocul începe direct.',
    tests:[['left+right 14;wait;left+right;a;b','running',0],['left 30;right 30;a;b','running',0],['left+right 15;b','running',0],['left+right 15;a;b','won',80]],
  },
  harbor:{
    format:'3d',prompt:'Fă un puzzle 3D izometric într-un port sub luminile aurorei. Combină un cod de direcții, farul și salvarea unei nave într-un singur stadiu. La început farul e oprit. Apăs pe rând Sus, Dreapta, Jos pentru a aprinde farul. O altă direcție resetează codul. Fiecare apăsare se numără o dată. Cu farul aprins, E semnalizează vaporului, apoi Q salvează echipajul și câștig cu 250 de puncte. E și Q nu au efect înaintea condiției lor. Scor 0 până la victorie. Fără timp limită sau mișcare obligatorie. Arată vaporul, stâncile, lumina care se aprinde și progresul codului. Jocul trebuie să răspundă de la primul tick.',
    tests:[['b;c','running',0],['up;right;left;down;b;c','running',0],['up;right;down;c','running',0],['up;right;down;b;c','won',250]],
  },
  tide:{
    format:'2d',prompt:'Make a 2D one-screen diving game called Tide Clock. Link oxygen, a lantern switch, and a timed pearl pickup. Start with air for 90 ticks. Lose on tick 90 if still playing. Press Space to turn the light on or off. Press E to take a pearl, once, only with the light on. Turning the light off must not remove the pearl. Q returns to the surface and wins with 60 points only when carrying the pearl and the lamp is OFF. Otherwise score stays zero. No additional requirements. Paint a twilight sea with visible bubbles, a coral arch, a glowing white pearl and a tiny diver. Show remaining air, lamp, pearl and controls. Start immediately.',
    tests:[['b;c','running',0],['a;b;c','running',0],['a;b;a;c','won',60],['wait 89','running',0],['wait 90','lost',0]],
  },
  beacon:{
    format:'3d',prompt:'Build a luminous 3D puzzle called Twin Beacons. Combine a two-position shuttle, persistent buttons and an exit. One room, a small robot standing on the left island at spawn, and a second floating island on the right. A tap of Right instantly moves to the right island and a tap of Left instantly returns. On each island Space flips the local beacon between off and on. Both start off. E opens a portal and wins for exactly 30 points only if both beacons are lit and the robot stands on the left island. Otherwise nothing happens and score stays zero. No automatic expiry, no enemies, no other conditions. Use a cinematic angled camera framing everything, magenta and jade glowing rings, stone plinths and a dusk sky. Start on the very first tick.',
    tests:[['a;b','running',0],['a;right;a;b','running',0],['a;right;a;a;left;b','running',0],['a;right;a;left;b','won',30]],
  },
}
// These two routes are intentionally part of the prompt. Keep the
// remaining checks out of the provider request, including the negative cases.
cases.contract={...cases.beacon,prompt:cases.beacon.prompt+'\nPlay check 3D: a; right; a; b = running\nPlay check 3D: a; right; a; left; b = 30 points'}
