// All sample selection and labels are fixed before submitting a request.
// Only prompt and dimension may enter generation. Expected replays stay private.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {matrix as loops} from './studio-prompts.mjs'
import {matrix as studio} from './studio-prompts76.mjs'

const original=['2d','3d'].flatMap(d=>JSON.parse(readFileSync(new URL('./bench57-'+d+'.json',import.meta.url),'utf8')))
const bench57=original.map(g=>({...g,id:'bench57-'+g.id,cohort:'bench57'}))
const studio76=Object.entries(studio).map(([id,g])=>({
  id:'studio76-'+id,dimension:g.format,genre:'scenario',lang:g.language,complex:id.startsWith('complex-'),
  prompt:g.prompt,cohort:'studio76',tests:g.tests,
}))
// The first matrix predates complexity labels. Assign whole families, never
// individual outcomes. Multi-step trips, state resets and repeat inputs.
const themes='vehicle logistics defense barter sequence farming spell transit exploration crafting rescue construction dialogue racing chord courier flight defense repair expedition'.split(' ')
const harder=new Set([1,3,5,7,10,12,13,14,16,20])
const legacy=Object.entries(loops).map(([id,g])=>{
  const family=Number(id.split('-')[1])
  return {id:'studio-'+id,dimension:g.format,genre:themes[family-1],lang:family<=10?'en':'ro',
    complex:harder.has(family),prompt:g.prompt,cohort:'studio',tests:g.tests}
})

// Each row supplies two different challenges. Each challenge has a short
// version and a variant with extra interacting rules. The alternate camera
// also changes the controls, e.g. keyboard grid vs direct mouse selection.
// This is a factorial set, not 200 unique genres.
const families=[
  ['chase',
    'Un urs pe patine urmărit de coioți trebuie să treacă podul de gheață fără să fie prins.',
    'Cu Space accelerez pentru scurt timp, dar pe gheață subțire viteza mare sparge podul. Arată fisurile și distanța până la haită.',
    'Escape a rising flood on a mine cart by switching rails at junctions.',
    'Switches freeze after use. Rescue a miner from a dead end by reversing once. Lose if the water reaches the wheels.'],
  ['stealth',
    'Strecor un motan printre lanterne și fur clopoțelul fără să mă vadă paznicul.',
    'O dată pot răsturna o vază ca să atrag paznicul. După furt trebuie să mă întorc la fereastră, iar lanterna își mărește raza.',
    'Sneak through a museum and photograph a statue without stepping into a searchlight.',
    'A photo flash attracts guards to the last camera position. Collect two different views and return to the lobby. A second detection ends the round.'],
  ['rescue',
    'Adun trei pui de rață rătăciți și îi duc pe mal evitând bărcile.',
    'Puii mă urmează în șir. Orice pui lovit se întoarce la locul inițial. Curentul își schimbă sensul după prima salvare.',
    'Pilot a rescue helicopter and lift stranded climbers to the ridge.',
    'The winch takes time to lower. Carry only one passenger and refill a limited fuel tank at base. A crash or empty tank ends the mission.'],
  ['puzzle',
    'Împing două lăzi pe dalele potrivite ca să deschid ușa templului.',
    'O ladă se mișcă până lovește un zid, cealaltă avansează o singură celulă. Un buton anulează ultima mutare inclusiv efectul asupra ușii.',
    'Rotate mirrors to aim a beam at a lighthouse receiver.',
    'Split the beam and light both receivers at once without hitting the battery. Show the live path. Exceeding eight rotations loses.'],
  ['racing',
    'Câștig o cursă de bărci printre geamanduri fără să ating recifele.',
    'Trec porțile numerotate în ordine. Pot întoarce la o poartă omisă. Valurile mă împing lateral, iar o izbitură puternică rupe barca.',
    'Beat a rival on a single lap of a short lunar buggy circuit.',
    'Low gravity changes cornering. Boost drains battery, drifting recharges it and a shortcut requires jumping a crater. Missing a gate invalidates the finish.'],
  ['construction',
    'Construiesc o scară din blocuri și urc până la balcon.',
    'Am doar cinci blocuri. Recuperez blocurile nefolosite, dar dacă scot un suport, piesele de deasupra cad. Nu pot construi peste personaj.',
    'Build a bridge from spare planks and escort a caravan over the gorge.',
    'Each plank can carry one wagon. Reinforce only two spans and choose when to send the second wagon. Lost cargo ends the crossing.'],
  ['sports',
    'Vreau să trimit pucul de hochei în poartă pe lângă un portar mobil.',
    'Țin apăsat pentru forță și eliberez ca să trag. Pucul ricoșează din mantinelă. Am trei lovituri pentru două goluri, cu un portar mai rapid după primul.',
    'Play a short tennis rally against a bot and land a shot behind it.',
    'Alternate serves, charge a lob or a drive and show the landing shadow. Lose a point on the second bounce or an out shot. First to three wins.'],
  ['defense',
    'Apăr un stup de viespi alegând unde să trimit albinele.',
    'Trimiterea consumă miere regenerată de flori. În al doilea val o viespe mare cere două albine simultan. Stupul rezistă la trei lovituri.',
    'Defend a convoy from raiders by placing turrets on the road.',
    'Towers have limited range, can be resold for half price and must prioritize the nearest threat to the convoy. Survive two waves with one cart intact.'],
  ['delivery',
    'Duc pizza la două adrese de pe hartă, evitând mașinile.',
    'Prima adresă cere plata cash. Folosesc banii la benzinărie ca să pot ajunge la a doua. Nu pot încasa de două ori. Rămân fără benzină dacă ocolesc prea mult.',
    'Deliver fragile glass to a workshop on a handcart without breaking it.',
    'Braking too hard damages the load. Descending slopes accelerate the cart. Stop inside the delivery zone and unload only at rest. Show a crack after each impact.'],
  ['rhythm',
    'Sar de pe o tobă pe alta în ritmul impulsurilor luminoase și ajung pe scenă.',
    'A doua secțiune schimbă ritmul. Pot rata o bătaie, apoi pierd. Arată separat săriturile prea devreme și cele întârziate.',
    'Tap the matching drum pad as each firefly passes a marker.',
    'Some notes require a hold until a trail ends. Release early to break the streak. Two simultaneous colors need a chord. Earn six correct hits before three misses.'],
  ['platform',
    'Un arici sare între ciuperci elastice și adună o stea înainte de sosire.',
    'Ciupercile albastre permit un salt suplimentar. Cele roșii dispar după prima aterizare. Căderea mă readuce la ultimul punct sigur, cu o viață în minus.',
    'Cross a clock tower by jumping between moving gears to reach the bell.',
    'Carry the clapper from a side ledge. It reduces jump height until dropped. Reverse gear rotation at a lever. Falling costs a life and resets the clapper.'],
  ['strategy',
    'Mut pe rând două echipe de exploratori și ocup tabăra adversă.',
    'Eu controlez doar echipa albastră. Adversarul apără baza când mă apropii. Fiecare unitate se mișcă sau atacă o dată pe tură, iar pădurea blochează atacul la distanță.',
    'Use scouts to reveal a hidden map and claim three signal posts.',
    'Posts must connect to base through friendly tiles. A rival patrol can cut supply lines. Keep all three connected for one enemy turn before ten rounds elapse.'],
  ['survival',
    'Țin focul aprins pe o insulă până la răsărit adunând lemne.',
    'Plouă de două ori și lemnele ude trebuie întâi uscate. Pot căra doar două. Arată căldura și timpul rămas. Pierd imediat dacă focul se stinge.',
    'Explore a wreck for spare oxygen and escape through the airlock.',
    'Seal two leaks in any order. Running spends extra oxygen. A sealed room becomes safe to breathe in, but reopening its door floods it. Lose at zero oxygen.'],
  ['economy',
    'Vând limonadă în parc și strâng bani pentru o tarabă nouă.',
    'Aleg prețul și cumpăr ingredientele înaintea zilei de vânzare. Căldura influențează cererea, iar gheața rămasă se topește. Am trei zile să ating ținta afișată.',
    'Run a market stall and trade spices for enough coins to buy a boat.',
    'Each sale moves the local price. A second village has different demand and charges a toll. Win by purchasing the boat with no debt before sunset.'],
  ['logic',
    'Pornesc un tren schimbând macazurile ca să ajungă la peronul verde.',
    'Două trenuri împart o intersecție. Controlez separat semafoarele și macazurile, dar nu pot roti un macaz ocupat. Coliziunea pierde partida. Fiecare tren are alt peron.',
    'Route clean water through rotating pipe sections to fill a fountain.',
    'Keep sewage disconnected. Pressure pushes water one tile per beat. Use a shutoff valve before turning live pieces. A spill empties the reservoir.'],
  ['fishing',
    'Prind un pește auriu cu undița dintr-un lac plin de nuferi.',
    'Las fir când peștele trage și îl strâng când obosește. Tensiunea excesivă rupe firul, iar firul prea slab eliberează peștele. Arată zona sigură.',
    'Catch two crabs with a baited trap and bring them to the pier.',
    'Bait attracts an octopus as well. Move the trap after each catch, release undersized crabs and avoid losing all three baits before returning.'],
  ['combat',
    'Înfrunt un cavaler într-o arenă și îi evit loviturile de ciocan.',
    'Pot ataca doar când coboară scutul după o lovitură ratată. Eschiva consumă energie. La jumătate de viață adversarul lovește de două ori la rând.',
    'Fight a mechanical serpent by hitting its exposed tail.',
    'The tail is vulnerable only after charging into a pillar. Broken pillars stay down. Use a timed dodge and survive three successful counters.'],
  ['navigation',
    'Găsesc ieșirea dintr-o mină luminând drumul cu o lanternă.',
    'Pot lăsa două marcaje și reîncărca lanterna la generator. Pe întuneric văd doar celulele vecine. Iau cheia din galeria laterală înainte de ieșire.',
    'Sail through fog guided by rotating lighthouse beams to reach the harbor.',
    'Use a compass and shifting wind. The beam reveals reefs temporarily. Collect a harbor pass from a buoy and approach the dock slowly. Two hull strikes sink the ship.'],
  ['crafting',
    'Combin plante de pe deal ca să prepar antidotul pentru un pui de dragon.',
    'Rețeta se află la un sătean. O plantă trebuie măcinată înainte de fierbere, cealaltă adăugată crudă. Un amestec greșit consumă plantele, care cresc din nou.',
    'Repair a stranded rover by assembling a motor and battery from scrap.',
    'Copper is shared between both recipes. Salvage a failed assembly at a cost and collect a replacement coil. Start the rover only after both modules are installed.'],
  ['physics',
    'Catapultez o piatră peste un zid ca să dobor turnul de conserve.',
    'Aleg înclinarea și țin apăsat pentru forță. Vântul se schimbă între încercări. Trebuie să răstorn toate conservele din trei lovituri fără să lovesc geamul.',
    'Guide a marble through a tilting maze into a cup.',
    'Tilt accelerates the ball, with friction when level. Hit two switches to retract a barrier. Falling into a hole resets the marble but retains the switches. Three falls lose.'],
  ['memory',
    'Memorez poteca de pietre care se aprind și o refac în întuneric.',
    'Potecile devin mai lungi după fiecare reușită. O singură dată pot revedea secvența curentă. Două greșeli în total încheie jocul.',
    'Find matching fossils by flipping buried tiles in pairs.',
    'Mismatches swap positions after a short reveal. Matched pairs stay visible. A shovel lets me inspect one tile without spending a turn. Match all pairs in eight turns.'],
  ['cooperative',
    'Alternează între doi roboți ca să țină deschise porțile și să iasă împreună.',
    'Un robot poate trece prin apă și celălalt poate muta lăzi. O ladă poate ține o placă apăsată când robotul pleacă. Ies doar dacă ambii sunt în lift.',
    'Control twin ghosts that move in opposite directions to reach separate shrines.',
    'One ghost can anchor for a single move before a cooldown. Walls stop each independently. Both must land on the correct shrine together before the lantern runs out.'],
  ['arcade',
    'Prind picături de ploaie cu o găleată și evit grindina.',
    'Găleata plină e mai lentă. Trebuie să o golesc de două ori la cisterna laterală. Grindina îngheață comenzile o clipă și varsă jumătate din apă.',
    'Bounce sparks with a paddle and light every lantern.',
    'A hit near the paddle edge changes the reflection angle. Charged sparks light two lanterns before fading. A dark lantern absorbs an uncharged spark. Lose after three drops.'],
  ['tactics',
    'Așez oglinzi de protecție astfel încât un magician să reflecte atacul adversarului.',
    'Fiecare oglindă rezistă la o singură lovitură. Văd direcția viitorului atac. Trebuie să întorc două raze spre rival fără să rănesc aliatul din mijloc.',
    'Plan a route past sentries by deploying decoys on a board.',
    'Guards always move toward the closest audible decoy after my turn. A wall blocks sound. Recover a spent decoy to reuse it. Reach the safe zone unseen.'],
  ['management',
    'Coordonez avioanele de pe un aeroport mic până aterizează toate în siguranță.',
    'O pistă se închide după prima aterizare. Pot trimite avioanele în așteptare, dar fiecare are combustibil propriu. Două avioane pe aceeași pistă provoacă un accident.',
    'Manage elevator stops and bring passengers to the floors they request.',
    'A heavy crate fills both slots. Riders have different patience meters. Only board and unload with doors open. Deliver everyone before anyone gives up.'],
]

const fresh=[]
for(const [i,[genre,ro,roRules,en,enRules]] of families.entries()){
  for(const dimension of ['2d','3d'])for(const language of ['ro','en'])for(const complex of [false,true]){
    // Counterbalance the 60/40 language split in bench57. Ten of the
    // short variants are independently worded English alternatives.
    const alternate=language==='ro'&&!complex&&i>=20
    const alt=[
      'Repeat a short light pattern backwards to escape a dream.',
      'Guide a linked pair of climbers to the summit without stretching their rope too far.',
      'Catch falling gears in the matching bins to restart a factory.',
      'Surround the rival king on three sides to capture him before he reaches the border.',
      'Assign incoming boats to docks of the right size without blocking the canal.',
    ]
    const lang=alternate?'en':language
    const discrete=['puzzle','construction','strategy','economy','logic','crafting','memory','cooperative','tactics','management'].includes(genre)
    const rules=dimension==='2d'?
      (discrete?(lang==='ro'?'Controlez pe grilă cu săgețile și Space.':'Use a grid with arrow keys and Space.'):
        (lang==='ro'?'Vreau să pot juca doar din tastatură.':'Make it playable entirely by keyboard.')):
      (discrete?(lang==='ro'?'Cameră oblică. Selectez direct obiectele cu mouse-ul.':'Angled view. Select objects directly by clicking them.'):
        (lang==='ro'?'Cameră oblică, control în timp real, cu inerție.':'Use an angled camera, real-time input and momentum.'))
    const prompt=[dimension.toUpperCase()+'.',alternate?alt[i-20]:lang==='ro'?ro:en,rules,
      complex?(lang==='ro'?roRules:enRules):''].join(' ').trim()
    fresh.push({id:'fresh62-'+String(fresh.length+1).padStart(3,'0'),dimension,genre,lang,complex,prompt,cohort:'fresh62'})
  }
}
assert.equal(families.length,25)

// A complete block of 20 always includes every cohort, both dimensions
// and both difficulty levels in the same proportions. Shuffle within cells
// by fixed strides coprime to 25 and 50, independent of the measured results.
const groups=[bench57,studio76,legacy,fresh]
const cells=groups.map((group,i)=>{
  const size=i===3?200:100
  assert.equal(group.length,size)
  return ['2d','3d'].flatMap((d,j)=>[!!j,!j].map(c=>{
    const rows=group.filter(g=>g.dimension===d&&g.complex===c)
    assert.equal(rows.length,size/4,d+' '+c+' '+group[0].cohort)
    return rows
  }))
})
export const cases=[]
for(let n=0;n<25;n++)for(let j=0;j<4;j++){
  for(const [k,i] of [0,3,1,3,2].entries()){
    const rows=cells[i][(j+k)%4]
    const index=i===3?2*n+(k===3?1:0):n
    cases.push(rows[(index*7+3*j+i)%rows.length])
  }
}

const unique=new Set(),ids=new Set()
for(const g of cases){
  const normalized=g.prompt.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\d]+/gu,' ').trim()
  assert(normalized.length>=40&&!unique.has(normalized)&&g.prompt.length<=2400,g.id)
  assert(/^[\w-]+$/.test(g.id)&&!ids.has(g.id)&&g.genre&&['en','ro'].includes(g.lang),g.id)
  assert(g.prompt.toLowerCase().includes(g.dimension),g.id)
  if(g.cohort.startsWith('studio')){
    assert.equal(g.tests.length,4,g.id)
    assert.equal(g.tests.at(-1)[1],'won',g.id)
    for(const [actions,status,score] of g.tests){
      assert(actions.length&&['won','running','lost'].includes(status)&&Number.isSafeInteger(score),g.id)
    }
  }
  ids.add(g.id)
  unique.add(normalized)
}
assert.equal(cases.length,500)
for(const field of ['dimension','lang','complex']){
  assert.equal(cases.filter(g=>g[field]===cases[0][field]).length,250,field)
}
export const digest=createHash('sha256').update(JSON.stringify(cases)).digest('hex')
assert.equal(digest,'84e4285538b34c5ccb61c4590f62c2450f712bb2a973281bb4ea20b009c22928')
