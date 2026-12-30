import {modelKinds,spriteKinds} from '../../creative/free/api'
import {isLibraryKind,libraryActor,libraryGroups,libraryKinds} from '../../models3d/names'
import {record,rows} from '../common'
import type {Figure} from './types'

// Every figure is drawn in a box from -1 to 1, up is negative y. `turn` marks
// a body seen from above that points where it goes, with its nose at y -1.
// Part: shape numbers color motion. Colors: body, trim, dark, light or #hex.
const f=(id:string,turn:boolean,...parts:string[]):Figure=>({id,turn,parts})
export const figureCatalog:Figure[]=[
  f('blob',false,'circle 0 .18 .8 body pulse','circle -.3 -.2 .42 body pulse','circle .3 .05 .2 light','circle .34 .05 .1 dark','circle -.1 .05 .2 light','circle -.06 .05 .1 dark','line -.05 .45 .3 .45 .1 dark'),
  f('beetle',true,'line -.5 -.3 -.95 -.6 .12 dark step','line .5 -.3 .95 -.6 .12 dark step','line -.55 .3 -.95 .6 .12 dark step','line .55 .3 .95 .6 .12 dark step','circle 0 .15 .7 body','line 0 -.4 0 .8 .07 dark','circle 0 -.55 .36 trim','circle -.15 -.7 .09 light','circle .15 -.7 .09 light'),
  f('drone',true,'line -.7 -.6 .7 .6 .16 dark','line .7 -.6 -.7 .6 .16 dark','circle -.7 -.6 .28 trim spin','circle .7 -.6 .28 trim spin','circle -.7 .6 .28 trim spin','circle .7 .6 .28 trim spin','circle 0 0 .46 body','circle 0 -.15 .18 light pulse'),
  f('ghost',false,'circle 0 -.25 .62 body bob','rect 0 .2 1.24 .8 .1 body bob','circle -.42 .6 .2 body flap','circle 0 .6 .2 body flap','circle .42 .6 .2 body flap','circle -.2 -.25 .16 dark bob','circle .26 -.25 .16 dark bob'),
  f('crystal',false,'triangle -.55 0 .55 0 0 -1 body','triangle -.55 0 .55 0 0 1 trim','triangle -.2 0 .12 0 0 -.8 light','circle 0 0 .16 light pulse'),
  f('spider',false,'line -.3 0 -.95 -.5 .1 dark step','line .3 0 .95 -.5 .1 dark step','line -.3 .1 -1 .5 .1 dark step','line .3 .1 1 .5 .1 dark step','line -.3 .1 -.7 .9 .1 dark step','line .3 .1 .7 .9 .1 dark step','circle 0 .1 .55 body','circle -.16 -.05 .12 trim','circle .16 -.05 .12 trim'),
  f('jelly',false,'line -.4 .1 -.45 .95 .1 trim flap','line 0 .1 0 1 .1 trim flap','line .4 .1 .45 .95 .1 trim flap','circle 0 -.25 .68 body pulse','rect 0 .1 1.3 .3 .1 body pulse','circle -.2 -.45 .18 light'),
  f('golem',false,'rect -.35 .75 .34 .5 .1 dark step','rect .35 .75 .34 .5 .1 dark step','rect 0 .1 1.3 1 .22 body','rect -.8 .1 .34 .9 .15 trim flap','rect .8 .1 .34 .9 .15 trim flap','rect 0 -.65 .7 .5 .12 body','rect .1 -.65 .4 .12 .05 light pulse'),
  f('flame',false,'triangle -.6 .6 .6 .6 0 -1 body flap','circle 0 .35 .62 body pulse','triangle -.35 .6 .35 .6 .05 -.45 trim flap','circle 0 .45 .36 trim','circle -.16 .3 .1 dark','circle .2 .3 .1 dark'),
  f('eye',false,'circle 0 0 .9 light pulse','circle .1 0 .5 body','circle .16 0 .24 dark','circle .26 -.12 .09 light','line -.75 -.5 .75 -.5 .14 trim'),
  f('serpent',true,'circle 0 .95 .2 body flap','circle 0 .6 .32 trim flap','circle 0 .2 .4 body flap','circle 0 -.25 .46 trim','circle 0 -.65 .4 body','circle -.18 -.8 .1 light','circle .18 -.8 .1 light'),
  f('wasp',false,'circle -.35 -.45 .4 light flap','circle .3 -.5 .4 light flap','circle -.35 .15 .42 body','line -.45 -.2 -.45 .5 .12 dark','circle .1 .05 .38 body','circle .55 -.05 .32 trim','circle .68 -.1 .1 dark','triangle -.75 .05 -.75 .3 -1.1 .2 dark'),
  f('mask',false,'triangle -.75 -.6 .75 -.6 0 1 body bob','triangle -.75 -.6 -.35 -.6 -.8 -1.05 trim bob','triangle .75 -.6 .35 -.6 .8 -1.05 trim bob','triangle -.45 -.25 -.1 -.15 -.35 .05 light bob','triangle .45 -.25 .1 -.15 .35 .05 light bob'),
  f('fighter',true,'triangle -.32 .6 .32 .6 0 1.15 #ffb347 flap','triangle -.95 .55 .95 .55 0 -.35 trim','rect 0 0 .5 1.5 .24 body','triangle -.25 -.6 .25 -.6 0 -1.05 body','circle 0 -.25 .19 light'),
  f('saucer',true,'circle 0 0 .95 body','circle 0 0 .62 trim spin','circle 0 -.05 .36 light pulse','circle -.68 0 .1 light','circle .68 0 .1 light','circle 0 .7 .1 light'),
  f('tank',true,'rect -.65 0 .3 1.6 .1 dark','rect .65 0 .3 1.6 .1 dark','rect 0 .05 1 1.3 .14 body','line 0 -.1 0 -1 .2 trim','circle 0 .05 .4 trim'),
  f('knight',false,'rect -.22 .75 .26 .5 .08 dark step','rect .22 .75 .26 .5 .08 dark step','rect 0 .2 .86 .8 .16 body','circle 0 -.5 .42 light','rect .08 -.5 .6 .13 .04 dark','triangle -.12 -.85 .12 -.85 -.2 -1.2 trim','line .6 .35 .95 -.55 .11 light flap','circle -.5 .25 .3 trim'),
  f('mage',false,'triangle -.62 1 .62 1 0 -.35 body','circle 0 -.3 .36 #f2c9a5','triangle -.52 -.45 .52 -.45 .05 -1.25 trim','line .6 .9 .6 -.4 .09 dark','circle .6 -.55 .17 light pulse'),
  f('fox',false,'line -.5 .35 -1 0 .26 trim flap','line -.25 .4 -.3 .9 .15 dark step','line .3 .4 .3 .9 .15 dark step','circle -.1 .25 .46 body','circle .4 -.2 .4 body','triangle .15 -.45 .4 -.55 .15 -.95 body','triangle .45 -.55 .72 -.4 .72 -.9 body','circle .66 -.08 .2 light','circle .8 -.1 .08 dark','circle .45 -.28 .07 dark'),
  f('witch',false,'line -.9 .55 .9 .3 .12 dark bob','triangle -.85 .4 -.85 .75 -1.2 .6 trim bob','triangle -.4 .5 .35 .5 0 -.4 body bob','circle .05 -.35 .28 #f2c9a5 bob','triangle -.35 -.45 .5 -.45 0 -1.1 dark bob'),
  f('cook',false,'rect -.2 .8 .24 .4 .08 dark step','rect .2 .8 .24 .4 .08 dark step','rect 0 .25 .8 .8 .2 light','circle 0 -.35 .36 #f2c9a5','circle -.22 -.85 .24 light','circle .2 -.88 .26 light','rect 0 -.65 .62 .22 .05 light','line .5 .2 .9 -.35 .13 dark flap','circle -.12 -.38 .06 dark','circle .16 -.38 .06 dark'),
  f('submarine',false,'triangle -.75 -.1 -.75 .5 -1.1 .2 trim flap','circle -.35 .2 .45 body','circle .4 .2 .45 body','rect 0 .2 .9 .9 .1 body','rect 0 -.35 .36 .4 .1 trim','line .05 -.5 .05 -.9 .09 dark','circle .45 .15 .2 light','circle -.05 .15 .15 light'),
  f('reactor',false,'circle 0 0 1 dark','circle 0 0 .82 body pulse','line -.7 0 .7 0 .14 trim','line 0 -.7 0 .7 .14 trim','circle 0 0 .4 light pulse'),
  f('shrine',false,'rect 0 .8 1.7 .35 .08 dark','rect -.55 .1 .25 1.2 .05 trim','rect .55 .1 .25 1.2 .05 trim','triangle -1 -.45 1 -.45 0 -1.1 body','circle 0 .15 .3 light pulse'),
  f('house',false,'rect 0 .35 1.4 1.1 .06 light','triangle -.95 -.15 .95 -.15 0 -1 body','rect 0 .55 .36 .7 .05 dark','rect .45 .25 .26 .26 .04 trim pulse'),
]
export const figureNames=figureCatalog.map(item=>item.id)
export const spriteFigures=spriteKinds.filter(kind=>modelKinds.includes(kind))
/** Things that may stand in the background. A character or a pickup there would look like part of the fight. */
export const sceneryFigures=spriteFigures.filter(kind=>['tree','rock','flower','cloud','lantern','mushroom','coral','sprout','lighthouse','boat'].includes(kind))

/** Detailed models for games in 3D. In a flat game the nearest drawing takes their place. */
export const libraryFigures=[...libraryKinds]
const flatGroup:Record<string,string>={people:'knight',monsters:'mask',animals:'fox',buildings:'house',vehicles:'car',nature:'rock',things:'chest',space:'saucer',terrain:'rock'}
const flatTwin:Record<string,string>={skeletonmage:'witch',spruce:'tree',cypress:'tree',forest:'tree',grove:'tree',reeds:'sprout',lilypad:'flower',planter:'flower',
  crops:'sprout',torch:'lantern',candle:'lantern',candles:'lantern',streetlight:'lantern',treasure:'chest',trunk:'chest',coins:'coin',keyring:'key',bottle:'potion',
  trophy:'star',catapult:'tank',ballista:'tank',mangonel:'tank',trebuchet:'tank',batteringram:'tank',siegetower:'tank',keep:'lighthouse',spire:'lighthouse',bastion:'lighthouse',outpost:'lighthouse',beacon:'crystal',redrock:'rock',rubble:'rock',watchtower:'lighthouse',castle:'shrine',roast:'mushroom',
  crypt:'shrine',mausoleum:'shrine',cannon:'tank',turret:'tank',launcher:'tank',bolter:'tank',roundtower:'lighthouse',squaretower:'lighthouse',crystaltower:'lighthouse',guntower:'lighthouse',cannontower:'lighthouse',
  gunsaucer:'saucer',scoutsaucer:'saucer',raidsaucer:'saucer',crystals:'crystal',lamppost:'lantern',campfire:'flame',salmon:'fish',goldfish:'fish',chalice:'potion',canoe:'boat',
  oak:'tree',autumnoak:'tree',poplar:'tree',palmtree:'tree',bentpalm:'tree',acacia:'tree',tallpine:'tree',autumnspruce:'tree',snowpine:'tree',deadtree:'tree',cactus:'tree',bamboo:'sprout',shrub:'sprout',fern:'sprout',
  corn:'sprout',wheat:'sprout',carrot:'sprout',turnip:'sprout',tallgrass:'sprout',hedge:'sprout',tulip:'flower',poppy:'flower',violet:'flower',daffodil:'flower',toadstools:'mushroom',
  wizard:'mage',cleric:'mage',graywolf:'wolf',husky:'wolf',warbunny:'rabbit',fishman:'fish',piranha:'fish',mushroomking:'mushroom',mushling:'mushroom',mushbrute:'mushroom',
  slime:'blob',spikyslime:'blob',pinkslime:'blob',goblin:'blob',snowling:'blob',alienling:'blob',ogre:'golem',orc:'golem',orcchief:'golem',yeti:'golem',witchling:'witch',shade:'ghost',reaper:'ghost',djinn:'ghost',
  bee:'wasp',hornet:'wasp',pigeon:'wasp',squidwing:'jelly',guardtower:'lighthouse',bannertower:'lighthouse',woodtower:'lighthouse',lookout:'lighthouse',citadel:'shrine',cathedral:'shrine',chapel:'shrine',woodtemple:'shrine',stagshrine:'shrine',
  goldvein:'rock',goldnuggets:'rock',rockpile:'rock',fir:'tree',pinewood:'tree',elm:'tree',woodland:'tree',furrows:'sprout'}
const groupOf=new Map(Object.entries(libraryGroups).flatMap(([group,kinds])=>kinds.map(kind=>[kind,group] as const)))
export const flatName=(name:string)=>isLibraryKind(name)&&!figureNames.includes(name)?flatTwin[name]??flatGroup[groupOf.get(name)!]:name
/** Scenery of a flat game is made of sprites. */
export const flatDecor=(name:string)=>spriteKinds.includes(flatName(name))?flatName(name):groupOf.get(name)==='buildings'?'tree':'rock'
/** 1 turns with its own direction, 2 shows its front to the player. */
export const libraryBody=(name:string)=>!isLibraryKind(name)?0:libraryActor(name)?1:2
/** Tells the AI about the models in one paragraph. */
export const libraryAdvice='In a 3D view these detailed, animated models are figure names too. Prefer them to a figure built from parts whenever one fits the subject: '+
  Object.entries(libraryGroups).filter(([group])=>group!=='terrain').map(([group,kinds])=>group+': '+kinds.join(', ')).join('; ')+'. Their color dyes clothes, the skin of many monsters, roofs, banners or car paint. People, monsters and animals walk, run and flinch by themselves. In a flat view use the other names.'
/** Houses beside a place look at the player. Everything else may turn freely. */
export const hasFront=(name:string)=>libraryGroups.buildings.includes(name)
/** Things of the library that may stand around a place without looking like a part of the game. */
export const libraryScenery=['spruce','cypress','grove','forest','mountain','cliff','hill','boulder','rocks','reeds','redrock','logs','rubble','column','pillar','torch','streetlight',
  'planter','house','cottage','church','windmill','watermill','watchtower','spire','outpost','guardhouse','ruin','tent','pavilion','flats','townhouse','residence','bakery','highrise','watertower','shop',
  'habitat','dome','solarpanel','turbine','beacon','cargo','oak','autumnoak','poplar','tallpine','autumnspruce','snowpine','palmtree','bentpalm','acacia','deadtree','cactus','bamboo','shrub','fern','hedge','tallgrass','stump',
  'crag','monolith','slab','sandrock','snowrock','pumpkin','tulip','poppy','violet','daffodil','toadstools','obelisk','moai','stonering','tombstone','lamppost','haybale','signpost','crystals','crypt','mausoleum','stall','fountain','roundtower','squaretower',
  'timberhouse','stonehouse','villa','manor','farmhouse','woodhut','shack','longhouse','chapel','cathedral','flourmill','oldwindmill','guardtower','bannertower','woodtower','lookout','stagfountain','stagshrine',
  'fir','pinewood','elm','woodland','snowpeak','peak','mountains','rockpile','timber'].filter(isLibraryKind)
/** What stands around a field in 3D: a place shows one windmill, buildings behind the action and only low things in front of it. */
const landmarks=['castle','church','windmill','watermill','watchtower','keep','spire','outpost','watertower','highrise','lighthouse','dome','turbine','beacon','ruin','pavilion','mountain','ship','crypt','mausoleum','fountain','roundtower','squaretower','moai','stonering',
  'chapel','cathedral','flourmill','oldwindmill','guardtower','bannertower','woodtower','lookout','stagfountain','stagshrine','citadel','fortress','stronghold','woodfortress','castleyard','woodtemple','harbor','snowpeak','peak','mountains']
const greens=['tree','bush','grass','sprout','palm','pine']
export const sceneryRole=(kind:string)=>({once:landmarks.includes(kind),building:hasFront(kind)||landmarks.includes(kind),
  bulky:hasFront(kind)||landmarks.includes(kind)||['forest','grove','cliff','hill','boat','cloud','flats','habitat','cargo','crag','pinewood','woodland'].includes(kind),green:greens.includes(kind),own:libraryGroups.nature.includes(kind)})
/** Around a town nothing may look like a building of the player. */
export const libraryNature=libraryScenery.filter(kind=>libraryGroups.nature.includes(kind))

const shapes={circle:3,rect:5,triangle:6,line:5} as const
const motions=['still','bob','flap','spin','pulse','step']
const inks=['body','trim','dark','light']
export type Row=(number|string)[]
/** [shape, motion, colour, numbers…]. Throws with the line that is wrong. */
export function readPart(line:unknown):Row{
  if(typeof line!=='string'||line.length>90)throw Error('Write each figure part as one short line')
  const words=line.trim().split(/\s+/),shape=words[0] as keyof typeof shapes
  if(!Object.hasOwn(shapes,shape))throw Error('Start figure parts with circle, rect, triangle or line: '+line)
  const count=shapes[shape],numbers=words.slice(1,1+count).map(Number)
  if(numbers.length<count||numbers.some(n=>!Number.isFinite(n)||Math.abs(n)>1.8))
    throw Error(shape+' needs '+count+' numbers between -1.8 and 1.8: '+line)
  const ink=words[1+count],motion=words[2+count]??'still'
  const color=inks.indexOf(ink)
  if(color<0&&!/^#[0-9a-f]{6}$/i.test(ink??''))throw Error('Use body, trim, dark, light or #rrggbb: '+line)
  if(!motions.includes(motion)||words.length>3+count)throw Error('Use the motion bob, flap, spin, pulse or step: '+line)
  if((shape==='circle'&&numbers[2]<=0)||(shape==='rect'&&(numbers[2]<=0||numbers[3]<=0||numbers[4]<0))||(shape==='line'&&numbers[4]<=0))
    throw Error('Use sizes above zero: '+line)
  return [Object.keys(shapes).indexOf(shape),motions.indexOf(motion),color<0?ink.toLowerCase():color,...numbers]
}
/** Reads the figures that a game brings along. */
export function ownFigures(value:unknown):Figure[]{
  const figures=rows(value,0,10,'own figures').map((item,k)=>{
    const raw=record(item,'figure '+(k+1)),id=String(raw.id??'').toLowerCase()
    if(!/^[a-z][a-z0-9]{1,15}$/.test(id)||figureNames.includes(id)||spriteKinds.includes(id))
      throw Error('Name own figures with 2 to 16 letters that no other figure uses')
    const parts=rows(raw.parts,2,14,'parts for '+id).map(String)
    parts.forEach(readPart)
    return {id,turn:raw.turn===true,parts}
  })
  if(new Set(figures.map(item=>item.id)).size<figures.length)throw Error('Use each figure name once')
  return figures
}
