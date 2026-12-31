import {libraryKinds} from '../../models3d/names'

export type Format = '2d'|'3d'
export type DrawArg=number|string
export type DrawCommand={op:string;args:DrawArg[];material?:SurfaceKind}
export type ScoreTrack={style:'calm'|'drive'|'battle';intensity:number}
export type FreeFrame={tick:number;score:number;status:'running'|'won'|'lost';commands:DrawCommand[];track?:ScoreTrack}
// Virtual display 960 x 540, FOV degrees, angles radians, +Y up, space centered meshes.
export const backdropKinds=['aurora','grove','reef','dunes','orbit','skyline','meadow','tundra','castle','stadium'] as const
export const surfaceKinds=['water','ice','lava','metal','neon','glass','wood','stone','moss','sand'] as const
export type SurfaceKind=typeof surfaceKinds[number]
/** Wide grounds that only the engine draws, where a place was furnished. */
export const groundKinds=['turf','drift','earth'] as const
export type SceneCommand=Omit<DrawCommand,'material'>&{material?:SurfaceKind|typeof groundKinds[number]}
export const drawApi={
  backdrop:'theme',
  surface:'material,x,y,z,width,height,depth,color[,yaw,pitch,roll]',
  clear:'color',gradient:'topColor,bottomColor',
  rect:'x,y,width,height,color[,cornerRadius]',circle:'x,y,radius,color',
  line:'x1,y1,x2,y2,color[,width]',text:'text,x,y,size,color[,align]',triangle:'x1,y1,x2,y2,x3,y3,color',
  sprite:'kind,x,y,size,color[,rotation]',
  camera:'x,y,z,targetX,targetY,targetZ[,fov]',
  worldLabel:'text,x,y,z,size,color',
  streamWorld:'seed,amplitude,biome',
  box:'x,y,z,width,height,depth,color[,yaw,pitch,roll]',
  sphere:'x,y,z,radius,color',cylinder:'x,y,z,radius,height,color[,yaw,pitch,roll]',
  cone:'x,y,z,radius,height,color[,yaw,pitch,roll]',
  model:'kind,x,y,z,size,color[,yaw,pose]',sky:'skyColor,groundColor',
} as const
// Shared by the sprite and model renderers so a design can change dimension.
export const expeditionKinds=['boat','lighthouse','lantern','chest','fish','mushroom','key','door','diver','coral','sprout','potion'] as const
const faunaKinds=['rabbit','wolf'] as const
export const spriteKinds=['star','ship','car','hero','robot','tree','gem','heart','coin','enemy','rock','flower','cloud','ball',...expeditionKinds,...faunaKinds]
export const modelKinds=['tree','car','ship','hero','robot','gem','coin','rock','crate','tower','cloud','enemy','flower','ball',...expeditionKinds,...faunaKinds,...libraryKinds]
export const maxDrawCommands=600
const assetAliases:Record<string,string>={
  crystal:'gem',diamond:'gem',jewel:'gem',ruby:'gem',emerald:'gem',player:'hero',character:'hero',
  bot:'robot',spaceship:'ship',pine:'tree',stone:'rock',orb:'ball',blossom:'flower',bloom:'flower',
  token:'coin',vehicle:'car',monster:'enemy',
  bunny:'rabbit',hare:'rabbit',iepure:'rabbit',lup:'wolf',wolves:'wolf',lupi:'wolf',
  sailboat:'boat',sailingboat:'boat',yacht:'boat',lamp:'lantern',treasurechest:'chest',keycard:'key',
  clownfish:'fish',toadstool:'mushroom',scuba:'diver',seedling:'sprout',sapling:'sprout',flask:'potion',
}
export function assetKind(name:string){
  const id=name.toLowerCase()
  return Object.hasOwn(assetAliases,id)?assetAliases[id]:id
}
export const width=960,height=540
