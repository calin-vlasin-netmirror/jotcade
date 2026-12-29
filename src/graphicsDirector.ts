import type {CreativeProject} from './creative/types'
import {projectBytes,sourceBudget,sourceSize} from './creative/free/modules'

// The five swatches are functional roles. The simulator never reads the grade,
// and a manual palette keeps its exact colors before lighting.
type ArtStyle={
  id:string;name:string;mood:string;sky:string
  base:string;shadow:string;light:string;goal:string;danger:string
}
export const artStyles=[
  {id:'neon',name:'Electric dusk',mood:'Violet shadows, cyan rim light and luminous signs',sky:'skyline',
    base:'#251842',shadow:'#561286',light:'#efbaff',goal:'#4dfff3',danger:'#ff567d'},
  {id:'polar',name:'Polar night',mood:'Blue snow, cool moonlight and amber beacons',sky:'aurora',
    base:'#132844',shadow:'#213980',light:'#b7e7ff',goal:'#ffca68',danger:'#ff6375'},
  {id:'sunset',name:'Copper sunset',mood:'Carved sandstone, indigo shade and grazing sunlight',sky:'dunes',
    base:'#422536',shadow:'#5f2947',light:'#ffd490',goal:'#55e9de',danger:'#ff6b57'},
  {id:'reef',name:'Blue lagoon',mood:'Deep water, turquoise caustics and pearl highlights',sky:'reef',
    base:'#082a4a',shadow:'#024377',light:'#77efed',goal:'#ffe493',danger:'#fc7095'},
  {id:'grove',name:'Lantern woods',mood:'Moss green, warm lanterns and soft forest shade',sky:'grove',
    base:'#0b302a',shadow:'#07433c',light:'#ffe8a1',goal:'#acf97f',danger:'#ff7f75'},
  {id:'void',name:'Solar eclipse',mood:'Dark orbital metals, red dust and lilac highlights',sky:'orbit',
    base:'#161731',shadow:'#342567',light:'#ddaaff',goal:'#66e4ff',danger:'#ff765c'},
  {id:'day',name:'Sunny day',mood:'Clear sky, warm sunlight, fresh greens and candy-bright props',sky:'meadow',
    base:'#1f4a3a',shadow:'#2a6f9e',light:'#fff3c4',goal:'#ffd23f',danger:'#ff4f64'},
  {id:'keep',name:'Torchlit hall',mood:'Old stone, warm torches and cold moonlight through tall windows',sky:'castle',
    base:'#2a1b2c',shadow:'#33264f',light:'#ffc98a',goal:'#ffd76a',danger:'#ff5148'},
  {id:'stands',name:'Match night',mood:'Floodlights, full stands and a fresh green field',sky:'stadium',
    base:'#12294d',shadow:'#1c4a7d',light:'#f3f9ff',goal:'#ffd23f',danger:'#ff4d5e'},
  {id:'alpine',name:'Snow peaks',mood:'Bright snow, long blue shadows and crisp mountain air',sky:'tundra',
    base:'#20406b',shadow:'#2f5c9c',light:'#fff1df',goal:'#ffc94d',danger:'#f0475b'},
] as const satisfies readonly ArtStyle[]
export type DirectionId=typeof artStyles[number]['id']
export type ArtDirection=ArtStyle&{id:DirectionId;sky:typeof artStyles[number]['sky']}

const marker='// @jotcade-light-v1 '
const suffix=/\n\/\/ @jotcade-light-v1 ([a-z]{1,12}(?:-[0-9a-f]{18})?)[ \t\r\n]*$/
export function artStyle(token:unknown):ArtDirection|undefined{
  if(typeof token!=='string'||!/^[a-z]{1,12}(?:-[0-9a-f]{18})?$/.test(token))return
  const [id,colors]=token.split('-')
  const style=artStyles.find(s=>s.id===id)
  if(!style||!colors)return style
  return {...style,shadow:'#'+colors.slice(0,6),light:'#'+colors.slice(6,12),goal:'#'+colors.slice(12)}
}
export function directionToken(look?:ArtDirection){
  if(!look)return
  const style=artStyle(look.id)
  const roles=['shadow','light','goal'] as const
  if(!style||roles.some(role=>!/^#[0-9a-f]{6}$/i.test(look[role])))throw Error('Choose three solid light colors.')
  if(roles.every(role=>look[role]===style[role]))return look.id
  return look.id+'-'+roles.map(role=>look[role].slice(1).toLowerCase()).join('')
}
export function projectDirection(project?:CreativeProject){
  if(!project?.format)return
  const file=project.scripts.find(f=>f.id==='draw')
  return artStyle(file?.source.match(suffix)?.[1])
}

// Use an inert trailer, preserving the first-line palette, composition and
// other file metadata. Keep the old program playable without this renderer.
export function setDirection(project:CreativeProject,look:ArtDirection|undefined):CreativeProject{
  if(!project.format)return project
  const draw=project.scripts.find(f=>f.id==='draw')
  if(!draw)throw Error('Select an available draw file.')
  const token=directionToken(look)
  const source=draw.source.replace(suffix,'')+(token?'\n'+marker+token:'')
  if(source===draw.source)return project
  const scripts=project.scripts.map(f=>f===draw?{...f,source}:f)
  const result={...project,scripts}
  if(source.length>8000||sourceSize(scripts)>sourceBudget||
    new TextEncoder().encode(JSON.stringify({...result,studio:undefined})).length>projectBytes)
    throw Error('Free a little space in the draw file before adding lighting.')
  return result
}

const cues:Record<DirectionId,RegExp>={
  neon:/\b(neon|cyberpunk|synthwave|electric dusk|retrowave)\b/,
  alpine:/\b(ski|skier|skiing|schi|schiuri|schior\w*|schiaz\w*|snowboard\w*|alpin\w*|(?:snowy|snow) (?:mountains?|peaks?)|munti\w* (?:inzapezit\w*|cu zapada))\b/,
  polar:/\b(polar night|aurora|northern lights|arctic|winter|wintry|iarna|iernatic\w*|snow\w*|inzapezit\w*|zapada|inghetat\w*|moonlit|moonlight|lumina lunii)\b/,
  sunset:/\b(desert|dunes?|dunele|sandstone|sunset|copper sunset|apus\w*|golden hour|canio\w*|canyon)\b/,
  reef:/\b(blue lagoon|lagun\w*|subacvatic\w*|submarin\w*|underwater|coral|ocean\w*|reef|aquatic|acvatic\w*)\b/,
  grove:/\b(lantern woods|forest\w*|padur\w*|enchanted woods|grove|jungl\w*|woodland\w*)\b/,
  day:/\b(meadow\w*|farm\w*|ferma|fermier\w*|garden\w*|gradin\w*|countryside|picnic|pajist\w*|sunny|insorit\w*|spring|primavar\w*)\b/,
  keep:/\b(castles?|castel\w*|dungeons?|temnit\w*|knights?|cavaler\w*|medieval\w*)\b/,
  stands:/\b(stadiums?|stadion\w*|football|fotbal\w*|soccer|tennis|tenis|basketball|baschet|hockey|hochei\w*|handball|handbal|volleyball|volei|rugby|squash)\b/,
  void:/\b(solar eclipse|orbital|galaxy|galaxi\w*|outer space|cosmic\w*|spati[au]\w*|outerspace)\b/,
}
// The hour changes the light of any place: a castle at dusk stays a castle.
const hours:[RegExp,{shadow:string;light:string}][]=[
  [/\b(dusk|twilight|nightfall|evening|sunset|amurg\w*|inserar\w*|asfintit\w*|apus\w*|seara)\b/,{shadow:'#34246a',light:'#e07f45'}],
  [/\b(dawn|sunrise|daybreak|zori\w*|rasarit\w*)\b/,{shadow:'#3d4a86',light:'#ffc6a0'}],
  [/\b(night|midnight|moonlit|moonlight|noapte\w*|noptii|miezul noptii|lumina lunii)\b/,{shadow:'#16204a',light:'#9fb8ff'}],
]
// These already are a time of day.
const timed:DirectionId[]=['neon','polar','sunset','void','stands']
const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const explicit=/\b(?:art direction|visual\w*|art style|style|theme|themed|lights?|lighting|atmosphere|palette|mood|grade|look|stil\w*|lumina\w*|ilumin\w*|vizual\w*|tem[ae]|atmosfer\w*|palet\w*|grafi[ck]\w*|aspect\w*)\b/
const preserve=/\b(?:preserve|keep|unchanged|pastreaza|mentine|nu modifica|nu schimba|fara sa schimbi)\b.{0,55}\b(?:visual\w*|lighting|palette|style|art|graphics|grafi\w*|palet\w*|stil\w*|ilumina\w*|aspect\w*|vizual\w*)\b/
const reset=/\b(?:reset|remove|disable|no|fara|dezactiveaza|elimina|sterge|renunta la|reseteaza)\s+(?:the |to |la )?(?:art direction|lighting style|color grade|color grading|graphics director|filtrul de culoare|stilul de iluminare|iluminarea stilizata)\b/

// Lock the simulation for explicit presentation-only requests. In cloud builds
// inspect only the current step, never the historical acceptance criteria.
export function visualEditOnly(brief:string){
  const text=normalize(brief).replace(/^developer build\.[^\n]*\n/,'').split('\nacceptance:')[0]
  if(text.length>700||/\b(?:don't|do not|nu|never)\s+(?:change|alter|touch|schimba|modifica)\s+(?:only|doar|numai)\b/.test(text))return false
  if(/\b(?:and|si|then|apoi|also)\s+(?:add|increase|decrease|implement|remove|adauga|introdu|creste|redu|elimina)\b/.test(text))return false
  const role='(?:lighting|art direction|visuals?|graphics?|palette|camera|colou?rs?|sky|background|backdrop|textures?|weather|ilumina\\w*|lumina|grafic\\w*|aspect\\w*|palet\\w*|culori\\w*|culoare\\w*|camera|cerul|fundal\\w*|textur\\w*|vremea)'
  return new RegExp('\\b(?:(?:only|just|doar|numai) (?:(?:change|edit|update|adjust|schimba|modifica|the) )?(?:the )?'+role+'|'+role+' only)\\b').test(text)
}
const tones:Record<string,string>={
  amber:'#ffbd55',chihlimbar:'#ffbd55',violet:'#b480ff',violeta:'#b480ff',mov:'#b480ff',purple:'#b480ff',lila:'#c09cff',
  red:'#ff5960',rosie:'#ff5960',rosii:'#ff5960',rosu:'#ff5960',blue:'#709aff',albastru:'#709aff',albastre:'#709aff',albastra:'#709aff',
  cyan:'#5ff1ff',turcoaz:'#5af4de',green:'#68ea97',verde:'#68ea97',verzi:'#68ea97',gold:'#ffcd71',golden:'#ffcd71',
  aurie:'#ffcd71',aurii:'#ffcd71',pink:'#ff83c5',roz:'#ff83c5',white:'#ffffff',alba:'#ffffff',black:'#000000',negre:'#000000',
}
function lightColors(text:string){
  const colors:Partial<Pick<ArtDirection,'shadow'|'light'|'goal'>>={}
  for(const hit of text.matchAll(/\b(key light|light|lighting|lumina|iluminare|shadows?|umbre?|umbra|rim light|accent|contur)\s*[:=]?\s*(#[0-9a-f]{6}|[a-z]+)\b/g)){
    const [,role,tone]=hit
    const color=tone.startsWith('#')?tone:Object.hasOwn(tones,tone)?tones[tone]:undefined
    if(color&&!/\b(?:no|nu|fara|without|avoid|evita)\s+$/.test(text.slice(0,hit.index)))
      colors[/^(?:umb|shadow)/.test(role)?'shadow':/^(?:rim|accent|contur)/.test(role)?'goal':'light']=color
  }
  return colors
}
// A prompt is data, never code. Preserve an existing art choice on movement,
// economy and mechanics edits. Mixed per-stage themes belong in draw logic.
export function suggestDirection(brief:string,project?:CreativeProject){
  const prior=projectDirection(project)
  const text=normalize(brief)
  if(reset.test(text))return
  if(preserve.test(text)||/\b(?:flat (?:colors?|lighting)|exact colors?|culori exacte|lumina plata)\b/.test(text))return prior
  const custom=lightColors(text)
  const painted=Object.keys(custom).length>0
  if(project&&!explicit.test(text)&&!painted)return prior
  const wanted=(cue:RegExp)=>{
    const hit=cue.exec(text)
    return hit&&!/\b(?:not|avoid|fara|evita|nu|no|without|remove|elimina)\s+(?:(?:any|more|the|at|in|during|la|pe|un|o|stil|style|efect|efecte|lighting)\s+){0,3}$/.test(text.slice(0,hit.index))
  }
  const found=artStyles.filter(style=>wanted(cues[style.id]))
  if(found.length>1&&/\b(?:stages?|levels?|worlds?|first|second|then|nivel\w*|lumi|prima|doua|apoi)\b/.test(text))return prior
  // Snowy mountains by day also match the polar night. The place decides.
  const hour=hours.find(([cue])=>wanted(cue))?.[1]
  const place=hour&&found[0]?.id==='sunset'?found.find(style=>!timed.includes(style.id)):undefined
  const picked=found.find(style=>style.id==='alpine')??place??found[0]??prior
  if(!painted)return picked&&hour&&!timed.includes(picked.id)?{...picked,...hour}:picked
  return {...(picked??artStyles[1]),...custom}
}

export function directGraphics(next:CreativeProject,brief:string,prior?:CreativeProject){
  if(!next.format)return next
  const chosen=suggestDirection(brief,prior)
  try{return setDirection(next,chosen)}
  catch{
    // Never sacrifice a working build for a decoration near the file limit.
    return next
  }
}

export function graphicsBrief(intent:string,project?:CreativeProject){
  const look=suggestDirection(intent,project)
  if(!look)return ''
  return '\nArt direction across stages: '+look.mood+'. Base '+look.base+', shade '+look.shadow+', key '+look.light+', objective '+look.goal+', hazard '+look.danger+
    '. Suggested backdrop '+look.sky+' only if appropriate. Keep explicit colors, character silhouettes and all exclusions. Repeat the visual language on HUD, props and moving actors. Frame the whole interaction and use shape as well as color for hazards. Keep existing camera and touch projection on edits. The engine supplies lighting and a score cue. Do not add style comments.'
}

// Intentionally small grammar. A request about multiple systems or a scene
// lamp must still reach the normal planner, never be swallowed by a shortcut.
export function lightingEdit(project:CreativeProject,text:string):CreativeProject|undefined{
  if(!project.format||project.studio||text.length>140)return
  const input=normalize(text).trim().replace(/[.!]+$/,'').replace(/\s+/g,' ')
  const hit=/^(?:te rog,? |please )?(?:schimba|modifica|seteaza|fa|change|set|make|adjust) (?:only |doar |numai |just )?(?:the )?(?:iluminarea|lumina|lighting)(?: only)?(?: (?:to |in |cu |sa fie )?([a-z0-9# ]+))?$/.exec(input)
  if(!hit)return
  const name=hit[1],prior=projectDirection(project)
  let style:ArtDirection|undefined
  if(!name){
    // An open request to try different lighting gets a distinct preview.
    style=artStyle(prior?.id==='sunset'?'polar':'sunset')
  }else if(/^#[a-f0-9]{6}$/.test(name)||Object.hasOwn(tones,name)){
    style={...(prior??artStyles[1]),light:tones[name]??name}
  }else{
    const named:Record<string,DirectionId>={
      'apus':'sunset','sunset':'sunset','calda':'sunset','warm':'sunset','cald':'sunset','mai calda':'sunset',
      'neon':'neon','cyberpunk':'neon','polar':'polar','rece':'polar','cool':'polar','mai rece':'polar','moonlit':'polar',
      'subacvatica':'reef','underwater':'reef','forest':'grove','cosmica':'void','cosmic':'void',
    }
    style=Object.hasOwn(named,name)?artStyle(named[name]):artStyles.find(s=>s.name.toLowerCase()===name)
    if(!style)return
  }
  if(directionToken(style)===directionToken(prior))return
  try{return setDirection(project,style)}catch{return}
}

export function artworkBrief(look:ArtDirection){
  return look.name+'. '+look.mood+'. Base '+look.base+', shadow '+look.shadow+', light '+look.light+', accent '+look.goal+', danger '+look.danger+'. Keep characters and pickups distinct.'
}
