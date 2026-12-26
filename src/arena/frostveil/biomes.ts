import type {ArenaSpec} from '../types'
export {crossings} from '../bridges'

type Pair=[string,string]
type Trio=[string,string,string]
export type Biome={
  name:string
  weather:Exclude<ArenaSpec['weather'],'dynamic'|undefined>
  soil:Trio
  patches:[...Pair,...Pair]
  water:[...Trio,...Trio]
  bank:Trio
  spray:string
  abyss:string
  rock:Pair
  trees:Trio
  plants:Trio
  road:Trio
  crystals:Trio
  sun:Pair
  sky:Pair
  haze:Pair
}
export const biomes:Record<ArenaSpec['theme'],Biome>={
  ice:{
    name:'Shattered Crossing',weather:'snow',
    soil:['#1e4859','#25354d','#443449'],patches:['#0c183c89','#071e30a8','#6ea9c347','#9cb4dc80'],
    water:['#79e9fb','#429cbd','#14497b','#153c69','#296fa0','#6edde7'],bank:['#1a304b','#7194ad','#bad7e3'],
    spray:'#95ddff',abyss:'#09142a',rock:['#344766','#90bbd6'],trees:['#dfedff','#d0fffb','#84e9e3'],
    plants:['#376073','#2f7083','#184962'],road:['#394b67','#637994','#7c91a7'],crystals:['#66ddff','#5be9fd','#ae96ff'],
    sun:['#85a0ff','#fff2d3'],sky:['#a1baff','#f2faff'],haze:['#253264','#97c4df'],
  },
  forest:{
    name:'Wildwood Reach',weather:'rain',
    soil:['#1b5144','#28442c','#595329'],patches:['#0f261987','#071e29ae','#7ea44657','#95c45170'],
    water:['#80fba5','#1da397','#176b70','#0d4768','#168671','#99fac6'],bank:['#172f27','#558444','#a2c85e'],
    spray:'#89f4d4',abyss:'#071e20',rock:['#42494c','#8f9f6a'],trees:['#ffe08a','#adffbf','#deff7f'],
    plants:['#91c645','#499a54','#237966'],road:['#414b39','#817657','#a69968'],crystals:['#ffe369','#bdf058','#9df6e8'],
    sun:['#7997ec','#fff2cb'],sky:['#9abdf4','#e9ffec'],haze:['#132d49','#a1c5a3'],
  },
  desert:{
    name:'Copper Oasis',weather:'sand',
    soil:['#9e6847','#ca925a','#934b39'],patches:['#85472470','#58282b79','#edb66057','#ffd28e6a'],
    water:['#ffd693','#56d2b3','#138297','#14687b','#36bfa4','#f4cd80'],bank:['#854529','#d88645','#ffd995'],
    spray:'#a3f2cd',abyss:'#342338',rock:['#8d4431','#e9904d'],trees:['#dfff84','#f2e074','#adffce'],
    plants:['#a98444','#5b8851','#4c8073'],road:['#763d2f','#a75233','#c16a3f'],crystals:['#56ead7','#ffce4e','#6fc1f9'],
    sun:['#9e96fd','#fff1cf'],sky:['#a9b3ff','#fbfaff'],haze:['#44334d','#ffda8b'],
  },
  volcanic:{
    name:'Ember Rift',weather:'ash',
    soil:['#30283a','#30212b','#50242c'],patches:['#140f2187','#0b0e25a0','#67272e78','#c3432160'],
    water:['#ff551c','#ffa621','#dd3918','#982518','#ff8117','#ff5c19'],bank:['#150e20','#462a31','#bd4829'],
    spray:'#ff962d',abyss:'#1b1026',rock:['#261f33','#784146'],trees:['#ffc88a','#ffab80','#fff99e'],
    plants:['#943237','#d67a28','#73354b'],road:['#4b2c36','#5c4952','#84646c'],crystals:['#ff7e24','#fd4826','#ffce64'],
    sun:['#c07dd7','#ffbe85'],sky:['#bbaaf6','#ffd9bd'],haze:['#421530','#c35e43'],
  },
  neon:{
    name:'Signal Divide',weather:'sparks',
    soil:['#122956','#171337','#3c114d'],patches:['#0a08319c','#1a0c4680','#3048a451','#8046c63e'],
    water:['#ff55ef','#9d28fc','#4139c9','#181178','#701ddb','#43ffff'],bank:['#05112f','#451086','#57dedb'],
    spray:'#6fffff',abyss:'#090620',rock:['#151446','#493792'],trees:['#79feff','#ff88fe','#a78cff'],
    plants:['#8e38cc','#218fd1','#7041b4'],road:['#142443','#203666','#343d84'],crystals:['#ff53de','#48f9ff','#ae67ff'],
    sun:['#b38aff','#ffd4fa'],sky:['#8cbcff','#c1f4ff'],haze:['#2e165c','#806add'],
  },
}

