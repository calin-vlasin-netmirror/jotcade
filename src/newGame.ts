import {tr} from './i18n/translate'

// The three screens for a new game: what to play, where, and the finished
// request as one sentence whose words can be changed. Everything else a request
// needs comes from here, so nobody has to know what to write. Each kind leads to
// one of the tested games, which newGame.test.ts checks for every choice.
export type Slot='hero'|'foe'|'goal'|'who'|'look'
/** The words in the sentence and the picture from the model library, if there is one. */
export type Option={text:string;picture?:string}
export type Kind={
  id:string;name:string;picture:string;sky:[string,string]
  /** The first sentence of the request, and what the player does. */
  order:string;line:string
  heroes:Option[];foes:Option[];goals:Option[]
  /** The question above the choices of a word. */
  ask:{hero:string;foe?:string}
  rules:string
  friends?:true;flat?:true;solid?:true
}
export type Place={id:string;name:string;picture:string;text:string;look:string;foe:Option;sky:[string,string]}
export type Choice={kind:string;place:string;extra:string}&Record<Slot,string>

const o=(picture:string,text:string):Option=>({picture,text})
const orcs=o('orc','orcs'),goblins=o('goblin','goblins'),aliens=o('alien','aliens'),
  zombies=o('zombie','zombies'),skeletons=o('skeleton','skeletons'),yetis=o('yeti','yetis')

export const kinds:Kind[]=[
  {id:'fight',name:'Fight',picture:'knight',sky:['#f0a58a','#6d5488'],friends:true,
    order:'Make a {look} action game.',line:'I am {hero} and I fight {foe} {place}. I win if I {goal}.',
    ask:{hero:'Who are you?',foe:'Who do you fight?'},
    heroes:[o('bowman','an archer'),o('knight','a knight'),o('mage','a wizard'),o('ninjafighter','a ninja')],
    foes:[orcs,skeletons,aliens,zombies],
    goals:[{text:'survive 10 waves'},{text:'beat the giant at the end'},{text:'stay alive for 5 minutes'}],
    rules:'They come in waves and get stronger. After each wave I pick one of three rewards.'},
  {id:'defend',name:'Defend',picture:'watchtower',sky:['#a5cff0','#4a74a6'],
    order:'Make a {look} tower defense game.',line:'I build {hero} {place} and stop {foe}. I win if I {goal}.',
    ask:{hero:'What do you build?',foe:'Who attacks?'},
    heroes:[o('watchtower','archer towers'),o('cannon','cannons'),o('spire','magic towers'),o('mangonel','catapults')],
    foes:[orcs,skeletons,aliens,zombies],
    goals:[{text:'hold out for 12 waves'},{text:'keep the gate standing until morning'},{text:'stop the giant at the end'}],
    rules:'Each one I stop gives me gold for more towers or stronger ones.'},
  {id:'jump',name:'Jump',picture:'redfox',sky:['#b4e3b0','#38836a'],friends:true,
    order:'Make a {look} platform game.',line:'I am {hero} and I run and jump {place}. I stay away from {foe}. I win if I {goal}.',
    ask:{hero:'Who are you?',foe:'What gets in your way?'},
    heroes:[o('redfox','a fox'),o('ninjafighter','a ninja'),o('husky','a dog'),o('frogman','a frog')],
    foes:[o('spikes','spikes'),o('bee','angry bees'),o('slime','slimes'),o('ghost','ghosts')],
    goals:[{text:'reach the flag in 5 levels'},{text:'collect every crystal'},{text:'find the way home'}],
    rules:'There are coins to collect and moving platforms. Falling puts me back at the last safe point.'},
  {id:'race',name:'Race',picture:'taxi',sky:['#f4b0b8','#8f476d'],friends:true,
    order:'Make a {look} racing game.',line:'I drive {hero} {place} against {foe}. I win if I {goal}.',
    ask:{hero:'What do you drive?',foe:'Who do you race?'},
    heroes:[o('hatchback','a small red car'),o('taxi','a taxi'),o('policecar','a police car'),o('rover','a space rover')],
    foes:[o('sedan','three rivals'),o('wagon','five rivals'),{text:'the clock'}],
    goals:[{text:'finish first after 3 laps'},{text:'set the best time'},{text:'win 3 races in a row'}],
    rules:'The road has sharp turns, speed boosts and shortcuts.'},
  {id:'story',name:'Story',picture:'wizard',sky:['#c9b0f0','#574a98'],friends:true,
    order:'Make a {look} adventure game.',line:'I am {hero} and I explore {place}. I meet {foe}. I win if I {goal}.',
    ask:{hero:'Who are you?',foe:'Who do you meet?'},
    heroes:[o('wizard','a young wizard'),o('assassin','a detective'),o('knight','a brave knight'),o('redfox','a curious fox')],
    foes:[o('monk','villagers with secrets'),o('ghost','a ghost who needs help'),o('alpaca','talking animals'),o('dragon','a grumpy dragon')],
    goals:[{text:'solve the mystery'},{text:'find the lost crown'},{text:'save the village'}],
    rules:'I talk to people, find clues and carry objects. What I decide changes the ending.'},
  {id:'puzzle',name:'Puzzle',picture:'crates',sky:['#97e0d8','#2f7188'],flat:true,
    order:'Make a 2D puzzle game.',line:'I {hero}. The puzzles take place {place}. I win if I {goal}.',
    ask:{hero:'What do you do?'},
    heroes:[o('crates','push crates onto their marks'),o('crystals','match three gems of a kind'),o('bottle','merge potions into bigger ones'),o('signpost','guess hidden words')],
    foes:[],goals:[{text:'solve 10 levels'},{text:'beat my best score'},{text:'finish with moves to spare'}],
    rules:'The first levels are easy and teach me the rules.'},
  {id:'shoot',name:'Shoot',picture:'target',sky:['#f6d083','#b36b4c'],
    order:'Make a {look} aiming game.',line:'I shoot {hero} at {foe} {place}. I win if I {goal}.',
    ask:{hero:'What do you shoot?',foe:'What do you hit?'},
    heroes:[o('quiver','arrows'),o('cannon','cannonballs'),o('pumpkin','pumpkins'),o('snowrock','snowballs')],
    foes:[o('target','wooden targets'),o('crates','stacks of crates'),o('wall','castle walls'),o('barrels','barrels')],
    goals:[{text:'clear 10 levels'},{text:'score 1,000 points'},{text:'hit everything with 20 shots'}],
    rules:'I pull back, aim and let go. Obstacles make every level harder.'},
  {id:'team',name:'Team battle',picture:'orcchief',sky:['#c3d57c','#55703c'],solid:true,
    order:'Make a 3D MOBA.',line:'I am {hero} in a 5v5 team battle {place}. We win if we {goal}.',
    ask:{hero:'Who are you?'},
    heroes:[o('mage','a wizard'),o('knight','a knight'),o('bowman','an archer'),o('assassin','an assassin')],
    foes:[],goals:[{text:'destroy the enemy base'}],
    rules:'There are three lanes with towers, and every hero has four abilities. I can play alone with bots or online with friends.'},
]
/** Two more wait behind a button, so the first screen has six pictures. */
export const firstKinds=6
export const places:Place[]=[
  {id:'castle',name:'Castle',picture:'castle',text:'around a castle',foe:orcs,sky:['#f0b98d','#6f6f95'],look:'It looks like a warm evening, with blue flags on stone walls.'},
  {id:'forest',name:'Forest',picture:'woodland',text:'in a forest',foe:goblins,sky:['#a9d8b8','#3f7a63'],look:'It looks green and bright, with sunlight between tall trees.'},
  {id:'space',name:'Space',picture:'lander',text:'on a distant planet',foe:aliens,sky:['#6c5cc4','#1d1d45'],look:'It looks like a red planet under a dark sky full of stars.'},
  {id:'city',name:'City',picture:'townhouse',text:'in a city',foe:zombies,sky:['#9cc9ee','#5b7da4'],look:'It looks like a busy city full of colorful houses.'},
  {id:'night',name:'Spooky night',picture:'ghost',text:'in a graveyard at night',foe:skeletons,sky:['#4d5a98','#191b38'],look:'It looks dark and foggy, with pumpkins that glow in the moonlight.'},
  {id:'snow',name:'Snow',picture:'snowpine',text:'in the snowy mountains',foe:yetis,sky:['#d5ebfa','#7ba3c6'],look:'It looks cold and bright, with blue ice under the snow.'},
]
const alone='alone',together='with friends'
export const kindOf=(id:string)=>kinds.find(k=>k.id===id)??kinds[0]
export const placeOf=(id:string)=>places.find(p=>p.id===id)??places[0]
/** Enemies fit the place. Everyone else stays as listed. */
const crowd=(kind:Kind,{foe}:Place)=>kind.foes[0]===orcs?[foe,...kind.foes.filter(f=>f!==foe)].slice(0,4):kind.foes

export function begin(kind:string,place:string,pick=(list:Option[])=>list[0]):Choice{
  const k=kindOf(kind),foes=crowd(k,placeOf(place))
  return {kind:k.id,place:placeOf(place).id,hero:pick(k.heroes).text,foe:foes.length?pick(foes).text:'',goal:pick(k.goals).text,
    who:alone,look:k.flat?'2D':'3D',extra:''}
}
export function optionsFor(choice:Choice,slot:Slot):Option[]{
  const kind=kindOf(choice.kind)
  return slot==='hero'?kind.heroes:slot==='foe'?crowd(kind,placeOf(choice.place)):slot==='goal'?kind.goals:
    slot==='who'?[{text:alone},{text:together}]:[{text:'3D'},{text:'2D'}]
}
export const question=(choice:Choice,slot:Slot)=>slot==='hero'?kindOf(choice.kind).ask.hero:slot==='foe'?kindOf(choice.kind).ask.foe??'':
  {goal:'How do you win?',who:'Who plays?',look:'3D or 2D?'}[slot]
/** Words of one's own fit wherever there is more than a fixed set. */
export const ownWords=(slot:Slot)=>slot!=='who'&&slot!=='look'
export const pictureOf=(choice:Choice,slot:Slot)=>optionsFor(choice,slot).find(option=>option.text===choice[slot])?.picture
const word=(choice:Choice,name:string)=>tr(name==='place'?placeOf(choice.place).text:choice[name as Slot])

/** The sentence on the last screen, cut at the words that can be changed. */
export function sentence(choice:Choice):(string|{slot:Slot;text:string})[]{
  const kind=kindOf(choice.kind)
  return [kind.line,kind.flat||kind.solid?'':kind.friends?'I play {who} in {look}.':'I play in {look}.'].filter(Boolean).map(tr).join(' ')
    .replace('{place}',word(choice,'place'))
    .split(/\{(\w+)\}/).map((part,i)=>i%2?{slot:part as Slot,text:word(choice,part)}:part).filter(part=>part!=='')
}
/** The whole request, in the language of the page. */
export function requestOf(choice:Choice){
  const kind=kindOf(choice.kind)
  const say=(text:string)=>tr(text).replace(/\{(\w+)\}/g,(_,name:string)=>word(choice,name))
  return [say(kind.order)+' '+say(kind.line),tr(kind.rules),
    kind.friends&&choice.who===together?tr('Friends can join, each with their own hero.'):'',
    tr(placeOf(choice.place).look),choice.extra.trim()].filter(Boolean).join('\n\n')
}
const names=(list:(string|undefined)[])=>[...new Set(list.filter((name):name is string=>!!name))]
/** The large pictures of the first two screens and the small ones of the third,
 *  in the order of new-game-cards.webp and new-game-words.webp. */
export const cardPictures=names([...kinds,...places].map(x=>x.picture))
export const wordPictures=names([...places.flatMap(p=>[p.picture,p.foe.picture]),...kinds.flatMap(k=>[...k.heroes,...k.foes].map(x=>x.picture))])
export const pictureColumns=7
