// Written by scripts/models/build.mjs. The names alone stay small enough for the game worker.
export const libraryGroups={
  people:'knight barbarian mage rogue ranger'.split(' '),
  monsters:'skeleton skeletonwarrior skeletonmage skeletonrogue'.split(' '),
  buildings:'castle house cottage church barracks blacksmith tavern market windmill watermill lumbermill mine well archery watchtower fort catapult ruin bridge scaffold rampart gatehouse stonefence woodfence crops pavilion shop flats townhouse residence bakery apartments corner highrise watertower keep spire bastion outpost guardhouse drawbridge portcullis parapet archway'.split(' '),
  things:'bench parcel planter hydrant streetlight trafficlight dumpster banner emblem barrel barrels bed bottle candle candles chair table feast stool treasure trunk coins crates spikes grate tile planks keg keyring pillar column roast rubble stairs steps trophy torch wall arch window doorway bars brokenwall shelf flag logs bricks sack target wheelbarrow ladder quiver'.split(' '),
  vehicles:'hatchback policecar sedan wagon taxi rover ballista mangonel batteringram siegetower trebuchet'.split(' '),
  nature:'spruce cypress forest grove mountain cliff hill boulder rocks lilypad reeds'.split(' '),
  space:'lander capsule habitat dome hangar cargo canisters landingpad solarpanel drillrig redrock tunnel turbine beacon'.split(' '),
}
export type LibraryGroup=keyof typeof libraryGroups
export const libraryKinds=Object.values(libraryGroups).flat()
const known=new Set(libraryKinds)
export const isLibraryKind=(kind:string)=>known.has(kind)
const moving=new Set<string>([...libraryGroups.people,...libraryGroups.monsters,...libraryGroups.vehicles])
/** People, monsters and vehicles. */
export const libraryActor=(kind:string)=>moving.has(kind)
/** Moves that a script can ask of a library model. */
export const libraryPoses=['idle','walk','run','jump','attack','cast','block','hit','die','cheer','open']
