import {isLibraryKind,libraryGroups,type LibraryGroup} from './names'

/** What a creator reads under a model. Single words need no entry here. */
const labels:Record<string,string>={
  skeletonwarrior:'Skeleton warrior',skeletonmage:'Skeleton mage',skeletonrogue:'Skeleton rogue',watermill:'Water mill',lumbermill:'Lumber mill',
  archery:'Archery range',watchtower:'Watch tower',stonefence:'Stone fence',woodfence:'Wood fence',highrise:'High-rise',watertower:'Water tower',
  hydrant:'Fire hydrant',streetlight:'Street light',trafficlight:'Traffic light',feast:'Feast table',coins:'Pile of coins',keyring:'Key ring',
  roast:'Roast meat',bars:'Barred wall',brokenwall:'Broken wall',flag:'Flag',target:'Practice target',tile:'Floor tile',
  policecar:'Police car',lilypad:'Lily pad',landingpad:'Landing pad',solarpanel:'Solar panel',drillrig:'Drill rig',redrock:'Red rock',flats:'Block of flats',
  wagon:'Station wagon',corner:'Corner house',batteringram:'Battering ram',siegetower:'Siege tower',parapet:'Castle wall',archway:'Castle archway',guardhouse:'Guard house',
  gravekeeper:'Grave keeper',gravecross:'Grave cross',jackolantern:'Jack-o’-lantern',haybale:'Hay bale',ironfence:'Iron fence',irongate:'Iron gate',brickwall:'Brick wall',lamppost:'Lamp post',deadtree:'Dead tree',
  camptent:'Camp tent',carton:'Cardboard box',oildrum:'Oil drum',autumnspruce:'Autumn spruce',sandrock:'Sand rock',haycart:'Hay cart',stall:'Market stall',spiralstairs:'Spiral stairs',
  roundtower:'Round tower',squaretower:'Square tower',crystaltower:'Crystal tower',guntower:'Gun tower',cannontower:'Cannon tower',launcher:'Small catapult',bolter:'Bolt thrower',
  gunsaucer:'Armed flying saucer',scoutsaucer:'Flying saucer',raidsaucer:'Raider saucer',spawnpad:'Start pad',snowpine:'Snowy pine',snowrock:'Snowy rocks',
  grasstile:'Grass tile',grassramp:'Grass ramp',pathtile:'Path',pathbend:'Path bend',pathcross:'Path crossing',pathfork:'Path fork',pathend:'Path end',rivertile:'River',riverbend:'River bend',riverbridge:'River bridge',
  snowtile:'Snow tile',snowramp:'Snow ramp',snowpath:'Snow path',snowbend:'Snow path bend',snowcross:'Snow path crossing',grassblock:'Grass block',stoneblock:'Stone block',cave:'Cave entrance',
  stonebridge:'Stone bridge',footbridge:'Foot bridge',autumnoak:'Autumn oak',palmtree:'Palm tree',bentpalm:'Bent palm',tallpine:'Tall pine',toadstools:'Toadstools',tallgrass:'Tall grass',moai:'Stone head',stonering:'Stone ring',redtent:'Tent',
}
export const modelLabel=(kind:string)=>labels[kind]??kind[0].toUpperCase()+kind.slice(1)
export const groupLabels:Record<LibraryGroup,string>={people:'People',monsters:'Monsters',buildings:'Buildings',vehicles:'Vehicles',nature:'Nature',things:'Things',terrain:'Terrain',space:'Space'}
export const groupOrder=Object.keys(groupLabels) as LibraryGroup[]
/** Places of the pictures in the contact sheet, in the order of the library. */
export const sheetColumns=12
export const sheetKinds=Object.values(libraryGroups).flat()
export const sheetPlace=(kind:string)=>{
  if(!isLibraryKind(kind))return
  const at=sheetKinds.indexOf(kind),rows=Math.ceil(sheetKinds.length/sheetColumns)
  return {backgroundPosition:at%sheetColumns/(sheetColumns-1)*100+'% '+Math.floor(at/sheetColumns)/(rows-1)*100+'%',backgroundSize:sheetColumns*100+'% '+rows*100+'%'}
}
