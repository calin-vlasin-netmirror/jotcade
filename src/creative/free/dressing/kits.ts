import type {SceneCommand} from '../api'
import type {panoramaLight} from '../panorama'

// What a place is made of. The numbers are the least and the greatest size of a thing,
// where a person is about one high, and how often it comes up next to the others.
export type Pick=readonly [kind:string,least:number,most:number,often?:number]
export type Kit={
  /** Seen from far: they tell people where they are. */
  marks:readonly Pick[]
  /** Woods or streets behind and beside the place. */
  tall:readonly Pick[]
  /** What people left near the fence. */
  mid:readonly Pick[]
  /** Low enough to stand between the camera and the players. */
  low:readonly Pick[]
  /** Small things underfoot. They must never look like something to collect or to avoid. */
  cover:readonly Pick[]
  /** One piece of the fence, the way its long side lies in the model, and its length. */
  fence?:readonly [kind:string,along:'x'|'z',long:number]
  post?:Pick
  /** Stands in for the round pillars of an arena. */
  pillar?:string
  leaf:string;rock?:string;coat?:string;wood?:string
  /** The land around a place that has a floor of its own. */
  soil:readonly [skin:SceneCommand['material'],color:string]
  /** Houses in rows instead of woods. */
  rows?:boolean
  /** Things face the players, as in a room that somebody tidied. */
  neat?:boolean
  /** How well it suits a game, from what its description names. Left out: always one. */
  suits?:(hint:Hint)=>number
}
export type Hint={
  /** Hue, saturation and lightness of the ground. */
  hue:number;rich:number;light:number
  /** Every figure and decoration that the description names. */
  has:(...names:string[])=>boolean
}
export type Theme=keyof typeof panoramaLight

const wild:readonly Pick[]=[['tallgrass',.45,.85,6],['poppy',.15,.2],['daffodil',.15,.22],['violet',.13,.18]]
const woods:readonly Pick[]=[['oak',3.4,5,3],['elm',4,6,2],['tallpine',4,6.4,2],['fir',3.6,5.6,2]]
const snowy:readonly Pick[]=[['snowpine',2.8,5.4,5],['spruce',3,5,1]]
const strange=({hue,rich}:Hint)=>rich>.25&&(hue>200||hue<20)

export const kits:Record<Theme,readonly Kit[]>={
  meadow:[
    {marks:[['flourmill',6,7],['farmhouse',4.6,5.4],['haycart',1.9,2.2],['windmill',5.4,6]],
      tall:[['oak',3.4,5,4],['elm',4,6,2],['poplar',4.4,6.4,2],['autumnoak',3,4.4]],
      mid:[['haybale',1,1.3,3],['cart',1.8,2],['barrel',.8,.9],['shrub',.8,1.4,4],['stump',.6,.9],['pumpkin',.5,.7],['wheelbarrow',1,1.1]],
      low:[['shrub',.6,1,4],['tallgrass',.6,1,3],['daffodil',.4,.5],['poppy',.4,.5],['fern',.6,.9,2]],
      cover:wild,fence:['woodfence','z',1.9],pillar:'haybale',soil:['turf','#7db35a'],leaf:'#5f9c3f',coat:'#b5532f',suits:()=>1},
    {marks:[['house',4.4,5],['church',6,7],['cottage',4,4.6],['well',2,2.3],['market',3.4,3.8]],
      tall:[['oak',3.2,4.8,4],['poplar',4.2,6,2],['elm',4,5.6,2]],
      mid:[['barrel',.8,.95,2],['crates',.9,1.1],['bench',1.3,1.5],['planter',.8,1,2],['shrub',.8,1.3,3],['cart',1.7,1.9]],
      low:[['shrub',.6,1,4],['tulip',.4,.5,2],['violet',.36,.46],['tallgrass',.6,.9,2]],
      cover:wild,fence:['stonefence','z',2.1],post:['lamppost',2.3,2.5],pillar:'boulder',soil:['turf','#7db35a'],leaf:'#639a41',coat:'#c4572f',
      suits:h=>h.has('house','cottage','market','tavern','well','church')?6:1},
    {marks:[['ruin',4.4,5.4],['hill',7,9],['crag',3.4,4.6],['monolith',2.6,3.4]],
      tall:woods,
      mid:[['boulder',1,2,3],['stump',.6,1,2],['log',1.4,2,2],['shrub',.8,1.4,4],['rocks',.8,1.4,2]],
      low:[['fern',.6,1,3],['shrub',.6,1,3],['toadstools',.4,.6],['tallgrass',.6,1,3]],
      cover:wild,fence:['hedge','z',1.7],pillar:'boulder',soil:['turf','#7db35a'],leaf:'#589546',suits:()=>1},
    // Sweets, dreams and other grounds that no field has.
    {marks:[['toadstools',3,4.4],['fountain',4,5],['pavilion',4,5]],
      tall:[['oak',3,4.6,3],['poplar',4,6,2],['elm',3.6,5.2,2],['toadstools',2,3.4,2]],
      mid:[['parcel',.7,1.1,2],['toadstools',.8,1.4,3],['shrub',.8,1.4,4],['planter',.8,1]],
      low:[['shrub',.6,1,4],['tulip',.4,.6,2],['violet',.4,.5,2],['toadstools',.5,.7]],
      cover:[['tallgrass',.3,.5,4],['violet',.13,.18],['poppy',.15,.2]],fence:['hedge','z',1.6],pillar:'toadstools',soil:['turf','#8cc479'],leaf:'#7ccfa2',coat:'#e06a9a',
      suits:h=>strange(h)?30:0},
  ],
  grove:[
    {marks:[['camptent',1.9,2.2],['lookout',4.6,5.2],['campfire',.8,.9],['woodhut',3,3.4]],
      tall:[['tallpine',4.4,7,4],['fir',4,6.4,4],['oak',3.6,5.2,2],['elm',4.4,6,1]],
      mid:[['stump',.6,1,3],['log',1.4,2,3],['logs',1.2,1.5],['shrub',.8,1.4,3],['boulder',.9,1.6,2],['toadstools',.5,.9]],
      low:[['fern',.6,1.1,5],['shrub',.6,1,2],['toadstools',.4,.6]],
      cover:[['fern',.24,.4,2],['tallgrass',.3,.5,4],['toadstools',.12,.2],['rocks',.2,.35]],fence:['palisade','x',1.05],pillar:'stump',soil:['turf','#5a8a48'],leaf:'#4c8740',suits:()=>1},
    {marks:[['stonering',3.4,4],['ruin',4.4,5.4],['obelisk',3,3.6],['moai',2.2,3]],
      tall:[['oak',4,5.6,4],['elm',4.6,6.6,3],['fir',4,6,2]],
      mid:[['monolith',1.2,2.2,2],['boulder',.9,1.8,3],['shrub',.8,1.4,4],['log',1.4,2],['toadstools',.6,1,2]],
      low:[['fern',.6,1.1,5],['toadstools',.4,.7,2],['shrub',.6,1]],
      cover:[['tallgrass',.3,.55,4],['violet',.13,.18],['fern',.24,.4,2],['rocks',.2,.35]],fence:['stonefence','z',2.1],pillar:'monolith',soil:['turf','#5a8a48'],leaf:'#4f8f4a',suits:()=>1},
  ],
  tundra:[
    {marks:[['cottage',4,4.6],['snowpeak',9,12],['camptent',1.9,2.1],['campfire',.8,.9]],
      tall:snowy,mid:[['snowrock',1,1.8,4],['log',1.3,1.9],['stump',.6,.9],['snowpine',1.2,2,3]],
      low:[['snowrock',.5,.9,3],['snowpine',.5,.9,3]],
      cover:[['snowrock',.16,.34,2],['rocks',.14,.26]],fence:['woodfence','z',1.9],post:['lamppost',2.2,2.4],pillar:'snowrock',soil:['drift','#dfeaf3'],leaf:'#4e8577',rock:'#c3d5e2',coat:'#a94b3d',suits:()=>1},
    {marks:[['mountain',9,12],['crag',3.4,5],['obelisk',2.8,3.4],['ruin',4,5]],
      tall:snowy,mid:[['snowrock',1.1,2.2,5],['monolith',1.2,2.4,2],['deadtree',2,2.8]],
      low:[['snowrock',.5,.9,4],['rocks',.5,.8]],
      cover:[['snowrock',.16,.36,2],['rocks',.14,.28]],fence:['stonefence','z',2.1],pillar:'monolith',soil:['drift','#dfeaf3'],leaf:'#4a7c80',rock:'#b9cbdc',suits:()=>1},
  ],
  dunes:[
    {marks:[['pavilion',3.6,4.4],['well',2,2.3],['bazaar',4,4.6],['redtent',2.8,3.2]],
      tall:[['palmtree',3.4,5.4,4],['bentpalm',3.4,5,2],['acacia',3,4.4,2],['sandrock',2,3.6,2]],
      mid:[['sandrock',1,1.9,3],['cactus',1,1.8,3],['barrel',.8,.9],['sack',.6,.8],['shrub',.7,1.1,2],['urn',.6,.8]],
      low:[['cactus',.5,.8,2],['shrub',.5,.9,2],['sandrock',.5,.9,2],['tallgrass',.5,.8]],
      cover:[['tallgrass',.22,.4,2],['rocks',.16,.34,3]],fence:['woodfence','z',1.9],pillar:'sandrock',soil:['sand','#dcb277'],leaf:'#7f9a45',rock:'#cfa269',coat:'#b8472f',suits:()=>1},
    {marks:[['ruin',4.4,5.6],['obelisk',3.4,4.4],['crypt',3.4,4],['archway',3,3.4]],
      tall:[['sandrock',2.4,4.4,4],['palmtree',3.4,5,2],['column',2.6,3.8,1],['cactus',1.8,3,2]],
      mid:[['sandrock',1,2,4],['column',1,2],['rubble',1,1.5,2],['cactus',1,1.6,2],['urn',.6,.9]],
      low:[['sandrock',.5,.9,3],['rubble',.7,1],['cactus',.5,.8]],
      cover:[['rocks',.16,.36,4],['rubble',.3,.5]],fence:['stonefence','z',2.1],pillar:'column',soil:['sand','#dcb277'],leaf:'#81964a',rock:'#d2a873',suits:()=>1},
    // Another planet.
    {marks:[['habitat',4.4,5.4],['dome',3.6,4.6],['drillrig',3.4,4],['turbine',4.4,5.4],['lander',3,3.4]],
      tall:[['redrock',2.4,5,6],['crag',2.6,4.4,1]],
      mid:[['redrock',1,2,4],['canisters',.9,1.2],['cargo',.9,1.2],['solarpanel',1.6,2,2],['rover',1.9,2.2]],
      low:[['redrock',.5,.9,4],['canisters',.6,.7]],
      cover:[['redrock',.16,.36,3],['rocks',.14,.3]],fence:['boulder','x',.95],pillar:'redrock',soil:['earth','#a85f42'],leaf:'#a06a50',rock:'#b4603c',
      suits:h=>h.has('robot','rover','lander','dome','habitat','drone','astronaut','satellite','antenna','reactor','solarpanel','turbine','redrock')?40:0},
    // Ash and embers.
    {marks:[['mountain',9,12],['ruin',4.4,5.4],['crag',3.4,5],['obelisk',3,4]],
      tall:[['deadtree',3,4.8,3],['crag',2,4,3],['monolith',2,4,3]],
      mid:[['monolith',1,2,3],['boulder',1,1.8,3],['deadtree',1.4,2.2],['rubble',1,1.5]],
      low:[['boulder',.5,.9,3],['rubble',.7,1],['rocks',.5,.8,2]],
      cover:[['rocks',.18,.4,4],['rockpile',.24,.4]],fence:['boulder','x',.95],pillar:'monolith',soil:['earth','#4b3a38'],leaf:'#6d5a48',rock:'#6a4a42',
      suits:h=>h.light<.36?25:0},
  ],
  castle:[
    {marks:[['keep',7,8],['bannertower',4.6,5.4],['gatehouse',4.6,5.2],['guardtower',4.4,5]],
      tall:[['tallpine',3.6,5.4,2],['cypress',3.4,4.8,4],['oak',3.2,4.6,1]],
      mid:[['barrels',1.2,1.5,2],['crates',1,1.2,2],['banner',1.9,2.2,3],['shrub',.8,1.2,2],['cannon',1.2,1.4],['target',1.3,1.5]],
      low:[['shrub',.6,.9,3],['barrel',.6,.8],['fern',.6,.9]],
      cover:[['rocks',.14,.26,2],['tallgrass',.2,.34,2]],fence:['stonefence','z',2.1],post:['torch',1.5,1.7],pillar:'column',soil:['turf','#6b8a52'],leaf:'#53813f',coat:'#a63a3f',suits:h=>h.light>=.3?3:1},
    {marks:[['crypt',3.6,4.2],['mausoleum',3.4,4],['church',6,7],['ruin',4,5]],
      tall:[['deadtree',3,4.8,4],['cypress',3.6,5.4,3],['tallpine',3.8,5.6,1]],
      mid:[['tombstone',.9,1.2,4],['gravecross',1,1.3,3],['jackolantern',.6,.8],['coffin',1.5,1.8],['monolith',1.2,2],['urn',.7,.9]],
      low:[['tombstone',.6,.8,3],['fern',.6,.9,2],['rocks',.5,.8,2]],
      cover:[['rocks',.14,.3,2],['tallgrass',.22,.4,3]],fence:['ironfence','x',1.9],post:['lamppost',2.3,2.5],pillar:'obelisk',soil:['turf','#55694c'],leaf:'#4d6b4a',rock:'#7d8096',
      suits:h=>h.has('ghost','skeleton','witch','vampire','zombie','bat','tombstone','crypt','skull')?12:h.light<.3?3:0},
  ],
  skyline:[
    {marks:[['watertower',5,6],['pavilion',3.4,4]],
      tall:[['highrise',9,13,3],['apartments',7,9.4,3],['flats',6,7.4,2],['townhouse',5.6,7,2],['residence',5.6,7,2],['corner',6,7.4,1],['bakery',5.4,6.2,1],['shop',5,5.8,1]],
      mid:[['planter',.9,1.1,3],['hydrant',.6,.7],['dumpster',1.3,1.6],['bench',1.3,1.5,2],['parcel',.6,.8],['sedan',2.7,2.9,2],['taxi',2.7,2.9],['trafficlight',2.4,2.6]],
      low:[['planter',.7,.9,3],['hydrant',.5,.6],['bench',1.2,1.4,2],['hedge',1.2,1.5,2]],
      cover:[],post:['streetlight',3,3.4],pillar:'planter',soil:['stone','#7d8290'],leaf:'#4f8f4c',rows:true,suits:()=>1},
  ],
  orbit:[
    {marks:[['habitat',4.4,5.4],['hangar',5,6],['lander',3.2,3.8],['turbine',4.6,5.4],['dome',3.8,4.6]],
      tall:[['crag',2.4,4.6,2],['monolith',2.4,4.4,3],['boulder',2,3.6,2],['crystals',1.8,3.2,2]],
      mid:[['cargo',.9,1.4,3],['canisters',.9,1.2,2],['solarpanel',1.7,2.1,3],['boulder',.9,1.7,3],['crystals',.8,1.3,2],['capsule',1.4,1.7]],
      low:[['boulder',.5,.9,3],['canisters',.6,.7],['crystals',.5,.7]],
      cover:[['rocks',.14,.3,1]],post:['beacon',1.2,1.4],pillar:'crag',soil:['earth','#4a4570'],leaf:'#5a6f9e',rock:'#6d6f92',coat:'#6f7fb8',suits:()=>1},
  ],
  reef:[
    {marks:[['ruin',4.4,5.6],['archway',3.2,3.8],['moai',2.6,3.4],['column',3,3.8]],
      tall:[['crag',2.4,4.4,2],['monolith',2,4,3],['shrub',2,3.2,3],['cactus',2.4,3.8,3],['fern',2,3,2]],
      mid:[['shrub',1,1.8,4],['cactus',1,1.9,3],['fern',.9,1.6,3],['boulder',1,2,3],['urn',.7,.9],['barrel',.8,.9]],
      low:[['fern',.6,1,3],['shrub',.6,1,3],['rocks',.5,.9,2]],
      cover:[['fern',.24,.44,2],['tallgrass',.3,.6,3],['rocks',.16,.34,2]],fence:['boulder','x',.95],pillar:'crag',soil:['sand','#c9b98a'],leaf:'#e0716c',rock:'#5d8a96',suits:()=>1},
  ],
  aurora:[
    {marks:[['longhouse',5,5.8],['woodhut',3,3.6],['campfire',.9,1],['lookout',4.6,5.2]],
      tall:[['snowpine',3,5.4,3],['tallpine',4,6.4,3],['spruce',3.4,5.4,2]],
      mid:[['snowrock',1,1.8,3],['log',1.4,1.9,2],['logs',1.2,1.5],['stump',.6,.9],['barrels',1.1,1.3]],
      low:[['snowrock',.5,.9,3],['fern',.5,.8]],
      cover:[['rocks',.14,.3,2],['snowrock',.14,.3]],fence:['palisade','x',1.05],post:['lamppost',2.3,2.5],pillar:'snowrock',soil:['drift','#a9c3da'],leaf:'#37706c',rock:'#8ea6c4',suits:()=>1},
  ],
  stadium:[
    {marks:[['pavilion',3.6,4.2],['stall',2.4,2.8],['shelter',3,3.6]],
      tall:[['oak',3.4,4.8,3],['poplar',4.4,6,3],['flats',6.4,7.6,1]],
      mid:[['banner',2,2.4,4],['bench',1.4,1.6,3],['planter',.9,1.1,2],['stall',2.2,2.5],['hedge',1.4,1.7,2]],
      low:[['hedge',1.2,1.5,3],['planter',.7,.9,2],['bench',1.2,1.4]],
      cover:[],fence:['hedge','z',1.7],post:['streetlight',3.2,3.6],pillar:'planter',soil:['turf','#6fae5a'],leaf:'#4f9a4a',coat:'#3f6fd0',suits:()=>1},
  ],
}
