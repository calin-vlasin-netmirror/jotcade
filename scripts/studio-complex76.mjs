// Independently authored acceptance tapes. Only prompt is sent to Studio.
// Short names in this file represent physical taps, including a release
// between consecutive identical taps. Explicit holds/chords stay intact.
const keys={U:'up',D:'down',L:'left',R:'right',S:'a',E:'b',Q:'c'}
const tape=path=>{
  const steps=[]
  for(const token of path.split(' ')){
    if(token.includes('+')||token.includes(':')){
      steps.push(token.replace(':',' '))
      continue
    }
    for(const k of token){
      if(!Object.hasOwn(keys,k))throw Error('Invalid key '+k)
      if(steps.at(-1)===keys[k])steps.push('wait')
      steps.push(keys[k])
    }
  }
  return steps.join(';')
}
// The first three paths describe independent runs from spawn. ! requires
// defeat, + requires an alternative win, otherwise the game must be live.
const stories=[
  ['Floodline',145,
    'Manage a canal lock in a rainy port. A barge starts in the low chamber, both gates closed. Up pumps one level, Down drains one, from 0 to 2. Pumping above 2 floods the port and loses. Space toggles the exit gate only at level 2. The pumps are disabled while it is open. Right moves the barge out through the open gate. E wins by mooring it outside. Show the waterline, gate and boat.',
    'USRE','!UUU','UUSDSRE','UUSRE'],
  ['Brass Sentinel',170,
    'Fight a brass golem with 6 armor. Start with 2 stamina and no charge. Space strikes for 1 armor at the cost of 1 stamina. A strike without stamina loses. Down rests to refill stamina. E parries only after a successful strike, charging your spear once. Q spends that charge for 2 damage. Win by breaking the armor. Draw both fighters and their gauges.',
    'SEQ','!SSS','+SS D SS D SS','SEQSEQ'],
  ['Midnight Bakery',135,
    'Run a tiny bakery. Start with 5 coins and an empty counter. Left buys flour for 2 coins, Right buys fruit for 3. Buy one portion per purchase if affordable. Space spends one of each to prepare a pie. Up bakes a prepared pie. Baking a baked pie again burns it and loses. E serves only a baked pie to win. Show the pantry, cash, oven and customer.',
    'LSUE','LRE','!LRSUU','RLSUE'],
  ['Cliff Survey',180,
    'Lead a survey party over a ravine. At camp choose Left for a ridge or Right for a tunnel. The first choice locks. Space takes a rope at camp, E takes a lamp there. Carry either or both. Up attempts the crossing. The ridge requires rope, the tunnel needs a lamp. Missing gear loses. Q photographs the summit to win after the crossing. Show both paths and equipped gear.',
    '!ELU','SUQ','+ERUQ','SLUQ'],
  ['Two Fronts',205,
    'Command two squads in a tactical siege. Left selects red and Right selects blue. Start unselected with three supply crates. Space gives the selected squad one crate if available. E deploys red only with two crates, or blue only with one. Deployment is permanent. Up captures the keep and wins only when both squads are deployed. Show each formation, its crates and the keep.',
    'LSERSEU','SSERSEU','LSSE RS U','RS E LSS E U'],
  ['Blue Trench',165,
    'Explore a deep sea trench. Start at depth 0 with 4 oxygen. Down dives one layer, up to depth 2. Up ascends one layer. Every actual move consumes one oxygen. Running out underwater loses. Space takes a pearl at depth 2. E deposits it at the surface to win. Q restores 4 oxygen only at the surface. Show depth, pearl, diver and bubbles.',
    'D S U E','!DUDD','DDSE','DDSUUE'],
  ['Rail Switch',190,
    'Dispatch a freight train through two switches. At the depot, Left toggles switch A and Right toggles B. Both start off. Space loads freight once. Up on a loaded train advances one junction. A must be on at the first and B off at the second, otherwise you crash and lose. Switches lock on departure. E unloads at the third stop after two moves for victory. Draw both branches and the train.',
    '!SU','!LSRUU','LUUE','LSUUE'],
  ['Sky Crane',150,
    'Operate a tall harbor crane with three positions. Start left, empty and raised. Right and Left move one position only while raised. Down lowers the hook, Up lifts it. Space grabs the crate only at the leftmost position with the hook lowered. E releases a held crate when lowered. Release at the far right wins, elsewhere it breaks and loses. Show the hook height and suspended load.',
    'SURRDE','!DSURDE','DSRR','DSURRDE'],
  ['Glass Duel',220,
    'Win a duel using mana and a shield. Start with 1 mana, no shield, enemy health 4. Up gains 1 mana up to 3. Space spends 2 mana for a 2 damage spell. Every nonlethal spell causes a fatal counterattack unless you have a shield, consumed by that counter. E spends 1 mana to raise a shield. Insufficient mana does nothing. Win on the lethal spell. Show both mages and mana gems.',
    '!US','ESUS','EUUSUS','EUUSUUS'],
  ['Quiet Orbit',200,
    'Dock a satellite without overheating. Start 3 sectors away at heat 0 with the shield off. Up moves one sector and adds 1 heat. At heat 3 you lose. Space toggles a debris shield. Entering sector 1 from 2 without the shield also loses. Down vents all heat without moving. E docks at sector 0 only with the shield off to win. Show the orbital path and heat.',
    '!UU','!SUUU','SUUDUE','SUUDUSE'],
  ['Mirror Pair',125,
    'Two mirrored robots start at positions 0 and 4 on parallel tracks numbered 0 to 4. Right moves the first one step right and the second one step left, Left reverses both. Clamp each at the ends. Space toggles a brake on the second robot only. E locks the pair and wins if the first is at 3 and the second is at 2. Show both targets and the brake.',
    'RRRE','RRS E','+RSR SRE','RRSRE'],
  ['Volcano Lab',175,
    'Study lava samples in a basalt lab. Space gathers one sample up to 3, adding one heat each time. At heat 3 lose immediately. E consumes two samples to make one crystal. Down cools the tray completely without removing samples. Q powers the lab for victory by installing two crystals. Show heat, samples, crystals and the glowing lab.',
    '!SSS','SSEDQ','SSEDSEQ','SSED SSEQ'],
  ['Clocktower',160,
    'Repair a clock with two dials numbered 0 to 3, both initially 0. Left rotates only the small dial by +1, Right rotates only the large dial by +1, wrapping at 4. Space couples or uncouples them. When coupled either key turns both. E strikes midnight to win only at small 2 and large 3 while coupled. Draw brass hands and a coupling chain.',
    'LLRRRE','SLLLE','+LLRRRSE','RSRRE'],
  ['Ion Orchard',185,
    'Grow a floating tree on a space station. There are two empty pods. Left selects pod 1, Right selects pod 2. Space plants a seed, Up waters a planted pod. E harvests its single fruit only once after watering. Each pod works independently. Nothing is selected at first. Q powers the station with two harvested fruit for victory. Show both pods at every stage and the generator.',
    'LSUEEQ','LSUE RUEQ','RSUE LSEQ','RSUE LSUEQ'],
  ['Cinder Brigade',155,
    'Put out two house fires with a pump truck. Start at the well, tank empty. Space fills the tank to 2 at the well only. Right goes one street east, Left one west. The fires are at streets 1 and 2, the well at 0. E spends one water to put out a burning house at your street. Q wins at the well only after both fires are out. Draw both flames and the truck.',
    'RERELLQ','SRERELQ','SRRELLQ','SRERELLQ'],
  ['Icebreaker',210,
    'Steer an icebreaker from distance 3 to the polar dock. Space shatters ice directly ahead, charging 1 fuel. Up advances only through broken ice, consuming that opening. Each of the three crossings has new ice. Start with 2 fuel. E collects a fuel cell worth 2 fuel once at distance 1. Q radios home from the dock for victory. Show broken ice, fuel and ship position.',
    'SU SU SU Q','E SU SU SU Q','SU SU E U Q','SU SU E SU Q'],
  ['Lantern Market',195,
    'Run a lantern shop. Start with 4 wax and no lanterns. Space spends 1 wax per lantern. E trades a pair of lanterns for a ribbon. Right sells a ribbon together with one lantern to earn a stamp. Down melts a remaining lantern back into 1 wax. Q wins only with a stamp and exactly 1 wax. Show the stall, stock and stamp.',
    'SSERQ','SSSSERQ','SSSERDQ','SSSERQ'],
  ['Rift Knights',240,
    'Fight a warden with 5 health. Start in defense stance. Left switches to defense and Right to attack. Space in defense earns one focus up to 2. Space in attack spends 1 focus for 2 damage, but attacking at zero focus loses. E executes the warden only at exactly 1 health in defense to win. Show posture, focus and enemy health.',
    '!RS','SSRSSE','SRSLE','SSR SSLE'],
  ['Secret Press',155,
    'Print a two-color poster. Up loads blank paper only when the press is empty. Left selects gold ink, Right selects green. Space applies the selected ink to loaded paper. A duplicate color ruins the print and loses. Start with neither paper nor ink. Down dries only a sheet with both colors. E frames the dry print to win. Draw the layers as they appear.',
    'ULSDE','!ULSS','L S U R S D E','URSL SDE'],
  ['Aurora Ferry',195,
    'Ferry two researchers across an icy lake. The boat starts on the west bank with both researchers waiting there and room for only one aboard. Space boards one at the west bank. Right crosses east, Left crosses west. E unloads one only on the east bank. Q wins once both are safely ashore east. Show both banks, the boat and each person.',
    'SSREQ','SRE REQ','SRELSRQ','SREL SREQ'],
  ['Tidal Telegraph',175,
    'Restore a telegraph. Left toggles the blue relay and Right toggles the amber relay, both off initially. Up stores a pulse only when exactly one relay is on. Space consumes a stored pulse to transmit only while both relays are on. A transmission clears the relays and pulse. E wins after two transmissions. Display both lamps, pulse and sent messages.',
    'LRUS E','LURSE','LURS RS E','LURS RULSE'],
  ['Sands of Dawn',205,
    'Explore a desert temple at dawn. You start in the courtyard with 3 torches. Left visits the west room, Right the east room, consuming a torch for each trip from the courtyard. Down returns to the courtyard for free. Space takes a single unique tablet in each room. Up opens the central shrine from the courtyard only with both tablets. E offers them there for victory. Show rooms, tablets and torches.',
    'LSDLS DUE','LSDRSUE','LDRSDUE','LSDRSDUE'],
  ['Echo Vault',230,
    'Sneak through a gallery of three corridors. Start at corridor 0 with noise 0 and a sleeping guard. Right advances one corridor, increasing noise by 2. Reaching 4 noise wakes the guard and loses. Space reduces noise by 1 to a minimum of 0. E steals a gem only in corridor 3. Q wins by escaping through a hatch there with the gem and zero noise. Show the guard, gem and noise.',
    '!RR','RSSRSSREQ','RSSRSS RSSQ','RSSRSSRESSQ'],
  ['Twin Engines',215,
    'Launch a twin-engine test plane. Left adds one charge to port and Right adds one to starboard. Each starts at 0, charge above 2 causes a loss. Space ignites only with both at exactly 2. Up raises altitude from 0 to 1 only after ignition. Press E and Q simultaneously at altitude 1 to retract the wheels and win. Show both turbines, runway and landing gear.',
    '!LLL','LLRR SU E Q','LLR SU b+c','LRLR SU b+c'],
  ['Winter Council',185,
    'Win a council vote. Begin with 5 favors, no delegates. Left recruits the miner for 2 favors, Right the artist for 2, Up the scout for 1. Recruit each only once. Space proposes a charter if the miner and artist are present. Down appoints the scout as witness if present. E signs the proposed charter only with a witness for victory. Show the delegates, budget and parchment.',
    'LRSE','LUDSE','RLUS E','URLDSE'],
  ['Mina de chihlimbar',180,
    'Condu un lift între suprafață și două galerii subterane. Pleci de sus. Jos coboară un etaj, Sus urcă unul. Spațiu extrage o singură bucată de chihlimbar din fiecare galerie distinctă. E descarcă la suprafață tot ce ai strâns. Q încheie cu victorie după ce ai descărcat două bucăți. Arată liftul în secțiune, galeriile epuizate și depozitul.',
    'DSSUEQ','DSDSUUE','DSDSUEUQ','DSDSUUEQ'],
  ['Papetăria viselor',140,
    'Pregătește o carte pentru un client. Începi cu patru foi albe și fără copertă. Spațiu împăturește câte o foaie, E leagă trei foi împăturite într-un volum, consumându-le. Sus transformă o foaie albă într-o copertă. Dreapta montează coperta pe volum. Q predă cartea completă și aduce victoria. Arată filele, cotorul și coperta.',
    'SSUERQ','SSSSUERQ','SSSEUQ','USSSERQ'],
  ['Nori de furtună',210,
    'Pilotează un balon deasupra munților. Altitudinea pornește la 1. Sus urcă o treaptă, Jos coboară una. Pierzi dacă ajungi la 0 sau 4. Dreapta avansează o zonă. Treci prin prima zonă doar la altitudinea 2 și prin a doua doar la 3, altfel pierzi. E câștigă prin aterizare la altitudinea 1 după ambele zone. Desenează balonul, norii și platforma.',
    '!R','!URR','URURE','URURDDE'],
  ['Convoiul de noapte',200,
    'Protejează un convoi de două atacuri succesive. Începi cu 3 baterii. Stânga activează scutul de gheață, Dreapta pe cel de foc, consumând o baterie la fiecare activare. Doar ultimul scut rămâne activ. Spațiu declanșează următorul atac, întâi gheață apoi foc. Scutul corect dispare după blocare, lipsa lui sau alegerea greșită înseamnă înfrângere. E câștigă după ambele atacuri. Arată convoiul și următoarea amenințare.',
    '!RS','!LSS','LSRE','LSRSE'],
  ['Arena solară',235,
    'Înfruntă un cavaler solar cu 6 viață. Începi fără energie. Spațiu încarcă o unitate, maxim 3. E descarcă toată energia ca daune egale cu nivelul încărcării. După orice lovitură nevictorioasă cu energie pozitivă ești în pericol. Următoarea tastă trebuie să fie Jos pentru eschivă, altfel pierzi. Câștigi la eliminarea cavalerului. Arată arma, pericolul și viața adversarului.',
    '!SSSES','SSSEDSE','SSEDSS E','SSSEDSSSE'],
  ['Atelierul de zmee',165,
    'Ajută două echipe să ridice zmeie. Stânga alege echipa portocalie, Dreapta echipa mov, inițial niciuna. Spațiu montează cadrul echipei alese. E prinde pânza pe un cadru montat. Sus înalță simultan zmeiele și câștigă doar când ambele au pânză. Jos demontează doar zmeul selectat. Arată separat construcția fiecărei echipe și vântul.',
    'LSE REU','LSE RSE DU','SE RSE U','RSE LSE U'],
  ['Grădina de corali',190,
    'Curăță două recife cu un submarin. Ești la stația centrală, cu filtrul gol. Stânga și Dreapta pleacă din stație la reciful respectiv. Jos te aduce înapoi. Spațiu colectează impuritățile unui recif o singură dată dacă filtrul este gol. E golește filtrul doar în stație. Q câștigă în stație cu ambele recife curate și filtrul gol. Arată coralii și filtrul.',
    'LSDRSDEQ','LSDERSDQ','LSDELSDEQ','RSDEL SDEQ'],
  ['Bursa de alune',175,
    'Administrează o tarabă în pădure. Ai 6 frunze și nicio alună. Stânga cumpără o alună cu 2 frunze. Spațiu consumă două alune pentru un borcan de cremă. Dreapta vinde un borcan cu 7 frunze. E plătește chiria și câștigă doar dacă ai cel puțin 11 frunze. Arată stocul, banii și taraba.',
    'LLSRE','LLSLLRE','LLLSRE','LLSRLLSRE'],
  ['Trenul de zăpadă',215,
    'Pornește o locomotivă din depou. Începi cu presiune 0 și frâna trasă. Spațiu adaugă o unitate de presiune, dar peste 3 pierzi. E comută frâna. Sus parcurge un segment numai cu frâna eliberată, consumând o presiune dacă ai. După trei segmente ești la peron. Q câștigă cu trenul acolo, frâna trasă și presiunea zero. Arată manometrul și traseul.',
    '!SSSS','SSSUUUQ','SSSEUUUQ','ESS SUUUEQ'],
  ['Tipografia secretă',185,
    'Descifrează un mesaj de pe două benzi. Stânga rotește prima bandă cu o poziție, Dreapta pe a doua. Ambele au valori 0, 1, 2 și revin la 0 după 2. Pornești la 0 și 0. Spațiu schimbă între ele valorile benzilor. E imprimă un sigiliu la perechea 2 și 1. Q câștigă la perechea 0 și 0 dacă ai sigiliul. Arată cifrele și sigiliul permanent.',
    'ERRRQ','LLREQ','LRRSELQ','LRR SEL RRQ'],
  ['Gara orbitală',200,
    'Alimentează o stație orbitală din trei module. Stânga, Sus și Dreapta comută câte un modul, toate oprite la început. Dacă aprinzi toate trei pierzi. Spațiu stochează energie numai cu modulele stâng și central pornite simultan. E transferă energia stocată în navetă numai cu cel central și cel drept pornite. Q lansează naveta încărcată și câștigă după ce ai stins toate modulele. Arată circuitele.',
    '!LUR','LULREURQ','LUSLREQ','LUSLREURQ'],
  ['Festivalul măștilor',155,
    'Coordonează un spectacol pe două scene. Începi în culise fără mască. Spațiu alternează masca roșie și albastră, începând cu roșie. Stânga vizitează scena de foc, Dreapta pe cea de apă. E execută un dans numai dacă masca este roșie pe foc sau albastră pe apă. Jos revine în culise. Sus câștigă în culise după un dans reușit pe fiecare scenă. Arată publicul și măștile.',
    'SLE DRE DU','SSLE DRE DU','SLE DSRE U','SLE DSRE DU'],
  ['Templul gravitației',220,
    'Treci trei camere într-un templu suspendat. Începi pe podea înainte de prima cameră. Spațiu inversează gravitația între podea și tavan. Dreapta trece în camera următoare. Prima cere tavan, a doua podea și a treia tavan, altfel pierzi în capcane. E ia cheia doar în camera a doua pe podea. Q deschide portalul în camera a treia cu cheia și câștigă. Desenează fiecare schimbare de poziție.',
    '!R','!SRR','SRSRSRQ','SRSRESRQ'],
  ['Rezerva de apă',195,
    'Rezolvă un puzzle cu un vas de 3 litri și unul de 5, ambele goale. Stânga umple vasul mic, Dreapta pe cel mare. Sus toarnă din cel mare în cel mic cât încape. Jos golește vasul mic. Spațiu mută apa din vasul mic în cel mare cât încape. E câștigă doar dacă vasul mare conține exact 4 litri. Desenează nivelurile și valorile.',
    'RUE','RUDRE','LRUE','RUDURUE'],
  ['Pavilionul de sticlă',180,
    'Construiește un pavilion în trei faze. Pornești cu 5 materiale. Stânga cheltuie 2 pentru fundație, Dreapta cheltuie 2 pentru pereți doar după fundație. Fiecare fază se poate face o singură dată. Sus ridică acoperișul numai peste pereți, cost 1. Jos reciclează ultima fază și restituie costul ei. E inaugurează clădirea completă pentru victorie. Arată stadiul și bugetul.',
    'RLUE','LRUDE','LRDUE','LRDRUE'],
  ['Cursa oglinzilor',205,
    'Ghidează două lumini pe piste de patru pași. Ambele pornesc la 0. Stânga avansează lumina aurie cu 1, Dreapta pe cea argintie cu 1. Dacă distanța dintre lumini depășește 1 pierzi. Spațiu avansează ambele cu 1 numai când sunt aliniate și au depășit 0. E câștigă când ambele ajung la 4. Arată diferența pe piste.',
    '!LL','SSSSE','LRSSRE','RLSSSE'],
  ['Stația de triere',175,
    'Sortează trei sfere în ordinea în care apar pe bandă, coral, violet, coral. Banda începe oprită. Spațiu aduce următoarea sferă doar dacă banda este goală și mai sunt sfere. Stânga trimite sfera curentă în coșul coral, Dreapta în cel violet. O sortare greșită pierde jocul. După sortare banda se golește. E încheie victorios după trei sortări. Desenează coada și coșurile.',
    '!SR','!SLSL','SLSRE','SLSRSLE'],
  ['Luna mecanică',215,
    'Repară o sondă. Stânga și Dreapta aleg antena sau motorul, inițial nimic selectat. Începi cu 4 energie. Spațiu investește câte o energie în modulul selectat până la 2 pe modul. E calibrează un modul încărcat la 2. Q recuperează toată energia modulului selectat și îi anulează calibrarea. Sus câștigă când ambele module sunt calibrate. Arată sonda și nivelurile modulelor.',
    'LSERSSEU','LSSRSS EU','LSSE RSSEQ U','RSSE LSS EU'],
  ['Arhiva din ceață',185,
    'Caută două documente într-o arhivă. Pornești în hol cu lampa stinsă. E comută lampa. Stânga intră în sala hărților, Dreapta în sala cărților, Jos revine în hol. Spațiu ia o singură hartă în sala luminată și o singură carte în sala întunecată corespunzătoare. Q autentifică setul complet în hol pentru victorie. Arată lumina și documentele.',
    'LSDRSDQ','ELSDRSDQ','ELSDE RSQ','RSDE LSDQ'],
  ['Observatorul',230,
    'Îndreaptă un telescop spre două constelații. Pornești la azimut 0 și înălțime 0. Dreapta crește azimutul cu 1, Stânga îl scade cu 1. Sus și Jos modifică la fel înălțimea. Toate coordonatele rămân între 0 și 2. Spațiu fotografiază steaua aflată la coordonatele curente. Există una la 1 cu 2 și alta la 2 cu 1. E predă ambele fotografii pentru victorie. Desenează reticulul și albumul.',
    'RUUSE','RUS RUSE','RRUSLUE','RUUSRDSE'],
  ['Fântâna anotimpurilor',165,
    'Activează două izvoare. Începi vara lângă izvorul stâng. Spațiu alternează între iarnă și vară. Dreapta și Stânga mută personajul la izvorul indicat. E îngheață izvorul stâng doar iarna. Q umple izvorul drept doar vara și doar după înghețarea celui stâng. Ambele efecte persistă. Sus câștigă la izvorul stâng când ambele sunt active. Arată vegetația și apa.',
    'RQLSEU','SERQLU','SESRQU','SESRQLU'],
  ['Defileul roșu',220,
    'Traversează un defileu cu o mașină electrică. Începi pe pista stângă la segmentul 0, cu 3 energie. Stânga și Dreapta aleg pista. Sus avansează un segment cu o energie dacă ai suficient. Primul segment cere pista dreaptă, al doilea pe cea stângă, al treilea pe cea dreaptă și al patrulea pe cea stângă, altfel pierzi. E încarcă două unități o singură dată la segmentul 2. Q câștigă la final. Arată pistele și bateria.',
    '!U','!RUU','RULURULUQ','RULUERULUQ'],
  ['Vitraliul',170,
    'Asamblează un vitraliu din trei panouri. Stânga alege panoul 1, Sus panoul 2, Dreapta panoul 3. Inițial niciun panou selectat. Spațiu rotește doar panoul ales cu un sfert de tură. Fiecare începe la 0 și revine la 0 după patru rotiri. E fixează piesele și câștigă numai la valorile 1, 2 și 3 în ordine. Arată un desen care se unește la final.',
    'LSSUSRSSSE','LSUSSRSE','LUSSRSSSE','LSUSSRSSSE'],
  ['Portul de jad',210,
    'Redeschide un port după furtună. Începi pe chei, farul este stins și podul ridicat. Stânga te duce la far, Dreapta la pod, Jos înapoi pe chei. Spațiu aprinde farul numai acolo. E coboară podul la mecanismul său numai cu farul aprins. Q cheamă o navă doar de pe chei după ambele reparații. Sus câștigă pe chei după sosirea navei. Arată întregul port.',
    'REDLSDQU','LSDREQU','LSDREDU','LSDREDQU'],
  ['Pana de curent',200,
    'Restabilește electricitatea într-un oraș. Începi cu trei siguranțe și două cartiere stinse. Stânga alege nordul, Dreapta sudul, inițial nimic ales. Spațiu montează câte o siguranță în cartierul ales. E conectează nordul cu exact două siguranțe sau sudul cu exact una. Sus și Q apăsate simultan repornesc rețeaua și aduc victoria doar cu ambele cartiere conectate. Arată cablurile și clădirile iluminate.',
    'LSERSE up+c','LSSRSE up+c','LSSE RSE U Q','RSEL SSE up+c']
]
export const complex76=Object.fromEntries(stories.map(([title,score,description,...paths],i)=>{
  const format=i%2?'3d':'2d'
  const language=i<25?'en':'ro'
  const dim=format.toUpperCase()
  const prompt=language==='en'
    ?'Build a '+dim+' game called '+title+'. '+description+' One press per action, no timer or automatic movement. Show every transition. Ignore unavailable actions unless a penalty is specified. Start at zero. Award exactly '+score+' points and win on the final successful action. No other scoring.'
    :'Creează un joc '+dim+' numit '+title+'. '+description+' O apăsare per acțiune. Fără cronometru sau mișcare automată. Arată progresul. Ignoră acțiunile indisponibile dacă nu au o penalizare explicită. Pornesc de la zero. Câștig exact '+score+' puncte doar la ultima acțiune reușită. Fără alte puncte.'
  const tests=paths.map((path,n)=>{
    const state=n===3||path.startsWith('+')?'won':path.startsWith('!')?'lost':'running'
    return [tape(path.replace(/^[!+]/,'')),state,state==='won'?score:0]
  })
  return ['complex-'+String(i+1).padStart(2,'0'),{title,language,format,prompt,tests}]
}))
