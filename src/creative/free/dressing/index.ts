import {library,loadModels,readyModel} from '../../../models3d/library'
import type {CreativeProject} from '../../types'
import type {SceneCommand} from '../api'
import {panoramaLight} from '../panorama'
import {usedModels} from '../usedModels'
import type {Kit} from './kits'
import type {Paints} from './layer'
import {hex,mix,rgb,tone} from './paint'
import {arena,board,finerOf,road,story,type Reader} from './places'
import {aim,hall,platform,run} from './sides'
import {isPlain} from './plain'
import type {Detail} from './plan'
import {chooseKit,hintOf,readNote,type Chunk,type Note} from './stage'

/** What a frame shows once its place is furnished. */
export type Dressed={commands:SceneCommand[];chunks:readonly Chunk[];paints:Paints;move?:number}
export type Level='Low'|'Medium'|'High'|'Ultra'
const details:Record<Level,Detail>={
  Low:{many:.4,cover:false,fine:false},Medium:{many:.7,cover:false,fine:false},
  High:{many:1,cover:true,fine:true},Ultra:{many:1.2,cover:true,fine:true},
}

/** Leaves lean towards the colour of the ground, so a pink meadow does not get plain green trees. */
function paintsFor(kit:Kit,ground:string,air:string):Paints{
  const own=rgb(ground),{hue,rich,light}=tone(own),leaf=rgb(kit.leaf)
  const green=hue>58&&hue<172,share=rich<.16?0:green?.34:hue>190||hue<18?light>.6?.12:.42:.08
  const deep=mix(own,[.05,.12,.08],light>.55?.42:light>.3?.2:0)
  return {leaf:hex(mix(leaf,deep,share)),wood:kit.wood,rock:kit.rock,coat:kit.coat,air}
}
/** What the places themselves add to a kit. */
const extras:Partial<Record<string,readonly string[]>>={story:['boulder','rocks','reeds','lilypad','sandbar','palmtree','window','shelf','emblem','banner','torch','bars','solarpanel','hedge'],race:['boulder','crag','reeds','lilypad','sandbar','palmtree','shrub','oak','planter']}
const readers:Partial<Record<string,(note:Note,kit:Kit,kitOf:(ground:string)=>Kit)=>Reader>>={
  action:(note,kit)=>note.view.startsWith('scroll')?run(note,kit):arena(note,kit),build:board,race:road,platform,aim,
  // Each place of a story has its own ground, so it chooses its own kit.
  story:(note,_kit,kitOf)=>story(note,kitOf),
}

/** Furnishes the 3D places of the bases from the model library. It reads what a frame draws and never touches the game. */
export function dresser(project:Pick<CreativeProject,'format'|'scripts'>|undefined){
  const note=readNote(project)
  if(!note||!readers[note.base]||isPlain(project))return
  const kitOf=(ground:string)=>chooseKit(note.theme,hintOf(note,ground),note.title+(ground===note.ground?'':ground)),kit=kitOf(note.ground)
  const read=readers[note.base]!(note,kit,kitOf),air='#'+panoramaLight[note.theme].mist.toString(16).padStart(6,'0'),paints=new Map<string,Paints>()
  const used=note.base==='story'?[...new Set([kit,...note.places.map(p=>kitOf(p.ground??note.ground))])]:note.base==='aim'?[kit,hall]:[kit]
  const names=used.flatMap(kit=>[...kit.marks,...kit.tall,...kit.mid,...kit.low,...kit.cover,...kit.fence?[kit.fence]:[],...kit.post?[kit.post]:[]].map(p=>p[0] as string)
    .concat(kit.pillar??[],[...note.decor,...note.places.flatMap(p=>p.decor??[])].map(name=>finerOf(name,kit)??'')))
  const models=[...new Set([...names,...extras[note.base]??[]])].filter(name=>library[name])
  const complete=()=>ready||=models.every(readyModel)
  let ready=false,asked:Promise<void>|undefined,key='',chunks:Chunk[]=[]
  return {
    kit,models,
    get ready(){return complete()},
    /** Brings the models in behind the running game. */
    load(){return asked??=loadModels(models,20_000).then(()=>{ready=true})},
    frame(commands:SceneCommand[],level:Level):Dressed|undefined{
      if(!complete())return
      const seen=read(commands,details[level])
      if(!seen)return
      const now=level+'/'+seen.key
      if(now!==key){key=now;const mark=seen.steady?level:now;chunks=seen.build().map(c=>({...c,key:c.key+'/'+mark}))}
      const ground=seen.ground??note.ground
      if(!paints.has(ground))paints.set(ground,paintsFor(seen.kit??kit,ground,air))
      return {commands:commands.flatMap(c=>seen.filter(c)??[]),chunks,paints:paints.get(ground)!,move:seen.move}
    },
  }
}
/** Every library model that a game shows, those of its scenery included. */
export const sceneModels=(project?:CreativeProject)=>[...new Set([...usedModels(project),...dresser(project)?.models??[]])]
export type Dresser=NonNullable<ReturnType<typeof dresser>>
