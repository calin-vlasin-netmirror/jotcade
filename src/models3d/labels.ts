import {isLibraryKind,libraryGroups,type LibraryGroup} from './names'

/** What a creator reads under a model. Single words need no entry here. */
const labels:Record<string,string>={
  skeletonwarrior:'Skeleton warrior',skeletonmage:'Skeleton mage',skeletonrogue:'Skeleton rogue',watermill:'Water mill',lumbermill:'Lumber mill',
  archery:'Archery range',watchtower:'Watch tower',stonefence:'Stone fence',woodfence:'Wood fence',highrise:'High-rise',watertower:'Water tower',
  hydrant:'Fire hydrant',streetlight:'Street light',trafficlight:'Traffic light',feast:'Feast table',coins:'Pile of coins',keyring:'Key ring',
  roast:'Roast meat',bars:'Barred wall',brokenwall:'Broken wall',flag:'Flag',target:'Practice target',tile:'Floor tile',
  policecar:'Police car',lilypad:'Lily pad',landingpad:'Landing pad',solarpanel:'Solar panel',drillrig:'Drill rig',redrock:'Red rock',flats:'Block of flats',
  wagon:'Station wagon',corner:'Corner house',batteringram:'Battering ram',siegetower:'Siege tower',parapet:'Castle wall',archway:'Castle archway',guardhouse:'Guard house',
  keep:'Castle keep',gravekeeper:'Grave keeper',gravecross:'Grave cross',jackolantern:'Jack-o’-lantern',haybale:'Hay bale',ironfence:'Iron fence',irongate:'Iron gate',brickwall:'Brick wall',lamppost:'Lamp post',deadtree:'Dead tree',
  camptent:'Camp tent',carton:'Cardboard box',oildrum:'Oil drum',autumnspruce:'Autumn spruce',sandrock:'Sand rock',haycart:'Hay cart',stall:'Market stall',spiralstairs:'Spiral stairs',
  roundtower:'Round tower',squaretower:'Square tower',crystaltower:'Crystal tower',guntower:'Gun tower',cannontower:'Cannon tower',launcher:'Small catapult',bolter:'Bolt thrower',
  gunsaucer:'Armed flying saucer',scoutsaucer:'Flying saucer',raidsaucer:'Raider saucer',spawnpad:'Start pad',snowpine:'Snowy pine',snowrock:'Snowy rocks',
  grasstile:'Grass tile',grassramp:'Grass ramp',pathtile:'Path',pathbend:'Path bend',pathcross:'Path crossing',pathfork:'Path fork',pathend:'Path end',rivertile:'River',riverbend:'River bend',riverbridge:'River bridge',
  snowtile:'Snow tile',snowramp:'Snow ramp',snowpath:'Snow path',snowbend:'Snow path bend',snowcross:'Snow path crossing',grassblock:'Grass block',stoneblock:'Stone block',cave:'Cave entrance',
  stonebridge:'Stone bridge',footbridge:'Foot bridge',autumnoak:'Autumn oak',palmtree:'Palm tree',bentpalm:'Bent palm',tallpine:'Tall pine',toadstools:'Toadstools',tallgrass:'Tall grass',moai:'Stone head',stonering:'Stone ring',redtent:'Tent',
  bowman:'Archer',birdman:'Bird man',warbunny:'Rabbit with a carrot',cactusman:'Cactus man',fishman:'Fish man',frogman:'Frog man',ninjafighter:'Ninja',mushroomking:'Mushroom king',orcchief:'Orc chief',spikyslime:'Spiky slime',
  pinkslime:'Pink slime',mushling:'Little mushroom',mushbrute:'Spiky mushroom',witchling:'Little witch',snowling:'Little yeti',alienling:'Little alien',birdling:'Little bird monster',
  cactusling:'Little cactus',ninjaling:'Little ninja',roundcat:'Round cat',rounddog:'Round dog',roundhen:'Round hen',dragonling:'Little dragon',gargoyleking:'Gargoyle king',
  shade:'Shadow spirit',reaper:'Skull spirit',squidwing:'Winged squid',totemspirit:'Totem spirit',imp:'Flying devil',whitehorse:'White horse',graywolf:'Gray wolf',redfox:'Red fox',
  shiba:'Shiba dog',archeryhall:'Archery hall',farmstead:'Farm with fields',timberhouse:'Timber house',stonehouse:'Stone house',rowhouses:'Row houses',stagfountain:'Fountain with a stag',
  citywall:'City wall',citygate:'City gate',guardtower:'Guard tower',bannertower:'Tower with banners',flourmill:'Flour mill',castleyard:'Castle yard',woodhut:'Hut',camphall:'Wooden barracks',
  woodrange:'Wooden archery range',fishingport:'Fishing port',woodtemple:'Wooden temple',stronghold:'Wooden stronghold',stagshrine:'Shrine of the stag',woodwall:'Wooden wall',
  woodgate:'Wooden gate',woodtower:'Wooden tower',lookout:'Lookout tower',oldwindmill:'Old windmill',woodfortress:'Wooden fortress',woodcrate:'Wooden crate',goldvein:'Rock with gold',
  goldnuggets:'Gold nuggets',rockpile:'Pile of rocks',snowpeak:'Snowy peak',peak:'Mountain peak',pinewood:'Pine wood',
}
export const modelLabel=(kind:string)=>labels[kind]??kind[0].toUpperCase()+kind.slice(1)
export const groupLabels:Record<LibraryGroup,string>={people:'People',monsters:'Monsters',animals:'Animals',buildings:'Buildings',vehicles:'Vehicles',nature:'Nature',things:'Things',terrain:'Terrain',space:'Space'}
export const groupOrder=Object.keys(groupLabels) as LibraryGroup[]
/** Places of the pictures in the contact sheet, in the order of the library. */
export const sheetColumns=12
export const sheetKinds=Object.values(libraryGroups).flat()
export const sheetPlace=(kind:string)=>{
  if(!isLibraryKind(kind))return
  const at=sheetKinds.indexOf(kind),rows=Math.ceil(sheetKinds.length/sheetColumns)
  return {backgroundPosition:at%sheetColumns/(sheetColumns-1)*100+'% '+Math.floor(at/sheetColumns)/(rows-1)*100+'%',backgroundSize:sheetColumns*100+'% '+rows*100+'%'}
}
