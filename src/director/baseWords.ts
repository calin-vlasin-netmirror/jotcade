import {flatOnly,type TestedBase} from './types'

// Which tested bases the planner may choose from for a new game. The words of
// a request decide what is offered, for free. The planner decides by meaning.
// The Studio reads this too, for the size of a request, so keep it free of
// server-only code. Every text has no diacritics and no capitals.
// A complex order may name more than its base does, because a second step adds
// the rest. Only another kind of player or screen rules a base out then.
const elsewhere=/\b(?:first.person|persoana (?:intai|1)|fps|moba|dota|league of legends|multi.?player|multijucator|two players?|2 players?|doi jucatori|co-?op)\b/
/** Offer the building base only when the words name such a game, and nothing asks for another kind. */
export function buildingFits(t:string,rich=false){
  return /\b(?:tower.?defen[cs]e\w*|td game|towers?|turn(?:uri|urile|ul|uletele?)?|turrets?|turel\w*|(?:city|town|village|colony|base|settlement|factory|kingdom|empire|park).?(?:build\w*|manag\w*|sim\w*|tycoon)|build(?:ing)? (?:a|an|my|your|up|and defend)? ?(?:\w+ ){0,2}(?:city|town|village|colony|settlement|factory|farm|base|outpost|kingdom|station)|(?:constru\w*|cladit\w*|cladi\w*|ridic\w*) (?:\w+ ){0,3}(?:oras\w*|sat(?:ul|e)?|colon\w*|asezar\w*|fabric\w*|ferm\w*|baz[ae]|targ\w*|cetat\w*|regat\w*|statie|statia)|tycoon|factory|fabric[aii]\w*|colony|colonie\w*|settlers?|population|populati[ae]\w*|production chain\w*|lant\w* de productie|resource management|gestion\w* (?:de )?resurse\w*|stadtebau\w*|aufbauspiel\w*|turmverteidigung\w*|tour de defense|defensa de torres|constructor de ciudades)\b/.test(t)&&
    !(rich?elsewhere:/\b(?:first.person|persoana (?:intai|1)|third.person|fps|moba|dota|league of legends|multi.?player|multijucator|two players?|2 players?|doi jucatori|co-?op|platform\w*|puzzle\w*|sudoku|quiz|trivia|chess|sah|card game|joc de carti|deck|turn.based|pe ture|racing|race|curse|cursa|visual novel|dialog\w*|metroidvania|dungeon\w*|rogue\w*|football|fotbal|soccer|minecraft|voxel\w*|blocks? world|sandbox|physics|fizica|rts|real.time strategy|command (?:an? )?(?:army|units|troops)|armata|idle game|clicker|falling|stack\w*|jenga|tower of hanoi|turnul din hanoi|jumps?|sar(?:e|i|itur\w*)?|climb\w*|catar\w*|open.world|survival craft\w*|pilot\w*|helicopter\w*)\b/).test(t)
}
/** Offer the puzzle base only when the words name such a puzzle, and nothing asks for another kind of game. */
export function puzzleFits(t:string,rich=false){
  return /\b(?:puzzle\w*|brain.?teaser\w*|logic\w*|wordle|word.?(?:game|search|hunt|puzzle|guess|wheel|connect)\w*|words?|cuvant\w*|cuvinte\w*|liter[ae]\w*|letters?|silab\w*|anagram\w*|crosswords?|rebus\w*|integram\w*|sudoku|quiz\w*|trivia|intrebar\w*|questions?|ghicit\w*|ghiceste|riddles?|connections|memory|perechi\w*|(?:matching )?pairs|2048|merge|match.?(?:3|three|tiles)|candy|bejeweled|sokoban|push(?:ing)? (?:boxes|crates)|(?:water|colou?r|ball|tube|bottle).?sort\w*|sort\w*|eprubet\w*|block.?(?:puzzle|blast)\w*|lights?.?out|pipes?|tevi\w*|conduct[ae]\w*|mirrors?|oglin\w*|kreuzwort\w*|ratsel\w*|worter|mots?|crucigrama\w*|palabras?|sopa de letras|adivina\w*|devin\w*|enigm\w*)\b/.test(t)&&
    !(rich?/\b3[ -]?d\b/:/\b(?:3[ -]?d|first.person|third.person|fps|moba|multi.?player|multijucator|two players?|2 players?|doi jucatori|co-?op|platform\w*|shoot\w*|impusc\w*|enem(?:y|ies)|inamic\w*|dusman\w*|zombi\w*|monst\w*|boss\w*|val(?:uri|urile)|waves?|tower.defen[cs]e|turnuri|racing|race|curse|cursa|tetris|falling|cad(?:e|ere|erea)?|jigsaw|chess|sah|solitaire|minesweeper|poker|deck|hidden.object\w*|obiecte ascunse|escape.room\w*|physics|fizica|inventar\w*|inventory|craft\w*|npc\w*|dialog\w*|visual novel|detectiv\w*|farm\w*|ferma|tycoon|simulator|sandbox|metroidvania|dungeon\w*|rogue\w*|football|fotbal|soccer|endless runner|labirint\w*|maze|open.world|explor\w*|jumps?|sar(?:e|i|itur\w*)?)\b/).test(t)
}
/** Offer the action base only when the words suggest a fight, and nothing asks for another kind of game. */
export function actionFits(t:string,rich=false){
  return /\b(?:waves?|val(?:uri|ul|urile)?|enem(?:y|ies)|inamic\w*|dusman\w*|monst\w*|zombi\w*|horde?\w*|hoard\w*|swarm\w*|roi(?:ul|uri)?|boss\w*|sef(?:i|ul|ii)?|shoot\w*|shmup|bullet\w*|impusc\w*|trag(?:e|i|em)? (?:in|cu)|gloant\w*|laser\w*|fight\w*|battle\w*|lupt\w*|bat(?:alie|alia|alii|aie)|surviv\w*|supraviet\w*|rogue\w*|arena|defend\w*|apar(?:a|i|am|are)?|invad\w*|alien\w*|extraterest\w*|robot\w*|vampir\w*|slash\w*|attack\w*|atac\w*|dodge|ferest\w*|enemig\w*|oleadas?|ennemi\w*|vagues?|gegner\w*|wellen|schiess\w*)\b/.test(t)&&
    !(rich?elsewhere:/\b(?:first.person|persoana (?:intai|1)|fps|moba|multi.?player|multijucator|two players?|2 players?|doi jucatori|co-?op|puzzle\w*|sudoku|quiz|trivia|chess|sah|cards? game|joc de carti|deck|turn.based|pe ture|tower.defen[cs]e|turnuri|towers?|dota|league of legends|match.3|racing|race|curse|cursa|farm\w*|ferma|tycoon|simulator|sandbox|visual novel|dialog\w*|inventar\w*|inventory|craft\w*|labirint\w*|maze|metroidvania|dungeon rooms|football|fotbal|soccer|basket\w*|tennis|tenis|wasd|weapons? switch\w*|schimb\w* arma|no enemies|fara inamici)\b/).test(t)
}
/** Offer the racing base only when the words name driving or a race, and nothing asks for another kind. */
export function racingFits(t:string,rich=false){
  return /\b(?:rac(?:e|es|er|ers|ing)|curs(?:a|e|ele|elor)|intrece\w*|(?:go.?)?karts?|karturi\w*|karting\w*|drift\w*|derap\w*|rally\w*|raliu\w*|formula ?(?:1|one|unu)|grand prix|circuit\w*|laps?|tur[ae] de pista|masin(?:a|i|ii|ile|ilor|uta|ute|utele)|cars|(?:a|the|my|your|race|racing|sports?|police|toy) car|car game|driv(?:e|er|ing) (?:a|an|the|my|your|through|on|along|around|fast)|driving|joc de condus|condu(?:c|ci|ce|cem) (?:o |un |prin |pe |repede)?(?:barc|autobuz|tractor|tren|tanc|sanie|carut|trasur|strad|sosea|autostrad|oras)\w*|sofer\w*|motociclet\w*|motorbikes?|motocross|biciclet\w*|bikes?|camion\w*|trucks?|(?:speed|motor|power) ?boats?|barc\w* cu motor|salup\w*|jet ?skis?|tractor\w*|bus(?:es)?|autobuz\w*|skateboard\w*|scooters?|trotinet\w*|quads?|snowmobil\w*|snowboard\w*|ski|skis|skiing|schi|schiuri\w*|schior\w*|schiez\w*|schiaz\w*|sleds?|sleigh|sani(?:e|i|a|uta|ute)|chariots?|hover\w*|trafic\w*|traffic|taxi\w*|coches?|carreras?|voitures?|(?:jeu|jeux) de course|autorennen|rennen|rennspiel\w*)\b/.test(t)&&
    !(rich?elsewhere:/\b(?:first.person|persoana (?:intai|1)|fps|moba|dota|league of legends|multi.?player|multijucator|two players?|2 players?|doi jucatori|co-?op|split.?screen|platform\w*|puzzle\w*|sudoku|quiz|trivia|chess|sah|cards? game|joc de carti|deck|turn.based|pe ture|tower.defen[cs]e|tycoon|manager|visual novel|dialog\w*|dungeon\w*|rogue\w*|football|fotbal|soccer|open.world|park(?:ing)?|parchez|parcare\w*|tow(?:ing)?|remorc\w*|farm\w*|ferma|zombi\w*|minecraft|voxel\w*|sandbox|stack\w*|jigsaw)\b/).test(t)
}
/** Offer the platform base only when the words suggest running and jumping, and nothing asks for another kind. */
export function jumpingFits(t:string,rich=false){
  return /\b(?:platform\w*|jump\w*|leap\w*|hop(?:s|ping)?|sar(?:e|i|itur\w*)?|sarind|salt(?:a|ar|os|uri)?|mario|run(?:s|ner|ners)? (?:by itself|to the right|through|across|along|away|over)|runners?|endless run\w*|side.?scroll\w*|parkour|climb\w*|catar\w*|urc(?:a|i|am)?|alearga|alerg\w*|saut\w*|springt|springen|hupf\w*|corre|correr)\b/.test(t)&&
    !(rich?elsewhere:/\b(?:first.person|persoana (?:intai|1)|fps|moba|dota|league of legends|multi.?player|multijucator|two players?|2 players?|doi jucatori|co-?op|top.down|vazut\w* de sus|puzzle\w*|sudoku|quiz|trivia|chess|sah|cards? game|joc de carti|deck|turn.based|pe ture|tower.defen[cs]e|tycoon|visual novel|dialog\w*|metroidvania|dungeon\w*|rogue\w*|football|fotbal|soccer|racing|race|cars?|masin(?:a|i|ile)|karts?|open.world|grapple|grappling|swing\w* (?:from|on)|rope|franghi\w*|minecraft|voxel\w*|sandbox|craft\w*|inventar\w*|inventory|farm\w*|ferma|stack\w*|rhythm|ritm\w*|trampoline?\w*|trambulin\w*)\b/).test(t)
}
/** Offer the aiming base only when the words name throwing or aiming, and nothing asks for another kind. */
export function aimingFits(t:string,rich=false){
  return /\b(?:angry birds|sling|slingshots?|prasti\w*|catapult\w*|trebuchet\w*|cannons?|tun(?:ul|uri|urile)?|archer\w*|arcas\w*|arc|arcul|arcuri\w*|crossbow\w*|arbalet\w*|bow|arrows?|sage(?:ata|ti|tile|tilor)|darts?|golf|mini.?golf|putt(?:s|ing)?|basket(?:ball)?|baschet\w*|hoops?|free throws?|bowling|popic\w*|billiards?|biliard\w*|snooker|pool|curling|shuffleboard|skee.?ball|(?:shooting|target) (?:gallery|range|practice)|targets|target (?:practice|board)|(?:at|hit|hits|hitting) (?:a|the) target|tint(?:a|e|ele|esc|esti|este|it|ire)|aim(?:s|ing)?|throw\w*|arunc\w*|toss\w*|trajector\w*|traiector\w*|knock(?:ing)? (?:down|over)|topple|daram\w*|tiro con arco|fleches?|bogenschie\w*|kegeln|canastas?)\b/.test(t)&&
    !(rich?elsewhere:/\b(?:first.person|persoana (?:intai|1)|fps|moba|dota|league of legends|multi.?player|multijucator|two players?|2 players?|doi jucatori|co-?op|platform\w*|waves?|val(?:uri|urile)|horde?\w*|swarm\w*|zombi\w*|tower.defen[cs]e|sudoku|quiz|trivia|chess|sah|cards? game|joc de carti|deck|turn.based|pe ture|tycoon|visual novel|dialog\w*|dungeon\w*|rogue\w*|football|fotbal|soccer|tennis|tenis|hockey|hochei|volley\w*|volei|baseball|racing|race|open.world|minecraft|voxel\w*|sandbox|craft\w*|inventar\w*|inventory|farm\w*|ferma)\b/).test(t)
}
/** Offer the adventure base when the words suggest people to talk to, quests or clues, and nothing asks for another kind. */
export function storyFits(t:string,rich=false){
  return /\b(?:adventur\w*|aventur\w*|abenteuer\w*|quests?|side.?quests?|misiun\w*|mission(?:s|es)?|rpg|j?rpgs?|role.?play\w*|detecti?v\w*|myster\w*|mister\w*|clues?|indici\w*|suspects?|suspect\w*|investig\w*|interog\w*|interrogat\w*|thief|hot(?:ul|ului|ii|i)|criminal\w*|dialog\w*|conversa\w*|npcs?|talk(?:s|ing)? (?:to|with)|speak(?:s|ing)? (?:to|with)|vorb(?:esc|este|esti|im|este)|discut\w*|villagers?|sateni\w*|explor\w*|inventar\w*|inventory|backpack|rucsac\w*|craft\w*|zelda|pokemon|point.and.click|(?:interactive|short|little|sad|funny|love) story|story (?:game|about|of|with|where|in)|story.?driven|narrativ\w*|povest(?:e|ea|i|ile|ii|ioara)|histoire|geschichte|historia|legend(?:a|ary)? of|lost (?:temple|city|island|village|treasure)|treasure hunt|vanato(?:a|r)\w* de comori|comoar\w*|rescue (?:the|my|a) (?:princess|friend|brother|sister|king|dragon)|help(?:s|ing)? (?:the|a|his|her|their)? ?(?:people|villagers|neighbou?rs|townsfolk)|ajut\w* (?:oamen|saten|vecin|locuitor)\w*)\b/.test(t)&&
    !(rich?elsewhere:/\b(?:first.person|persoana (?:intai|1)|fps|moba|dota|league of legends|multi.?player|multijucator|two players?|2 players?|doi jucatori|co-?op|platform\w*|side.?scroll\w*|metroidvania|rogue\w*|visual novel|sudoku|quiz|trivia|chess|sah|cards? game|joc de carti|deck|turn.based|pe ture|tower.defen[cs]e|tycoon|simulator|farm\w*|ferma|racing|race|karts?|football|fotbal|soccer|minecraft|voxel\w*|sandbox|waves?|horde?\w*|swarm\w*|endless|runner|match.?3|physics|fizica|flying|zbor\w*)\b/).test(t)
}

/** Friends can play the games of these bases together, each with their own hero, without a rule about it. */
export const sharedBases:readonly TestedBase[]=['waveAction','raceTrack','platformWorld','storyWorld']
const friends=/\b(?:(?:local|online) )?(?:co.?op(?:erativ\w*)?|multi.?player|multijucator|(?:two|2|doi|three|3|trei|four|4|patru|mai multi|more|several) ?(?:players?|jucatori))\b/g
// Different roles, one screen for two or more than four players need rules of their own.
const apart=/\b(?:split.?screen|(?:same|one|shared?) (?:keyboard|screen|device|computer|phone)|aceeasi (?:tastatura|tableta)|acelasi (?:ecran|calculator|telefon)|one (?:player|of them|person)\b.*\bother|players? (?:one|two|1|2)\b|p1\b.*\bp2|unul\b.*\bcelalalt|jucatorul (?:unu|doi|1|2)|asymmetric\w*|asimetric\w*|different roles|roluri diferite|pvp|deathmatch|massive\w*|mmo\w*|battle royale|(?:five|six|eight|ten|cinci|sase|opt|zece|[5-9]|\d{2,}) (?:players?|jucatori))\b/
/** A request for friends who all do the same, without the words about the friends. */
export const forOne=(t:string)=>apart.test(t)?t:t.replace(friends,' ')

const choices:{name:TestedBase;fits:(t:string,rich?:boolean)=>boolean}[]=[
  {name:'waveAction',fits:actionFits},
  {name:'puzzleBoard',fits:(t,rich)=>puzzleFits(t,rich)&&!(rich&&elsewhere.test(t))},
  {name:'buildDefend',fits:buildingFits},
  {name:'raceTrack',fits:racingFits},
  {name:'platformWorld',fits:jumpingFits},
  {name:'aimShot',fits:aimingFits},
  {name:'storyWorld',fits:storyFits},
]
/** The bases that the words of a request could mean. */
export const basesFor=(t:string,format?:'2d'|'3d',rich=false)=>
  choices.filter(({name,fits})=>!(format==='3d'&&flatOnly.includes(name))&&fits(sharedBases.includes(name)?forOne(t):t,rich)).map(({name})=>name)
