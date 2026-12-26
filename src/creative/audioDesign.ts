import {audioHeader,encodeMixes,maxMixes,mixMap,stageMix,type AudioMap,type Mix} from './audioProfile'
import {projectBytes,sourceBudget,sourceSize} from './free/modules'
import {allowsEffects,allowsMusic,type CreativeProject} from './types'
export {audioToken} from './audioProfile'

export const soundGuide="Audio Studio: keep ambience optional. For spatial effects in update use sound('coin',x,y) in 2D pixels or sound('hit',x,y,z) in 3D world coordinates. For spoken dialogue show the line and emitEvent('npcVoice',line) just once when it changes (plain text, up to 160 chars). For separate world mixes call stage(n) at each transition. Never write audio metadata. Preserve existing sound controls on unrelated edits."

// Place before the draw body, after a palette if present. This keeps existing
// scene hooks, project composition, light trailers and replay hashes intact.
export function setMixes(project:CreativeProject,map:AudioMap):CreativeProject{
  const draw=project.scripts.find(s=>s.id==='draw')
  if(!project.format||!draw)throw Error('Open a programmable 2D or 3D project first.')
  const token=encodeMixes(map)
  const lines=draw.source.split('\n')
  const at=lines[0].startsWith('// @jotcade-palette-v1 ')?1:0
  if(lines[at]?.startsWith(audioHeader))lines.splice(at,1)
  if(token)lines.splice(at,0,audioHeader+token)
  const source=lines.join('\n')
  if(source===draw.source)return project
  const scripts=project.scripts.map(f=>f===draw?{...f,source}:f)
  const next={...project,scripts}
  if(sourceSize(scripts)>sourceBudget||
    new TextEncoder().encode(JSON.stringify({...next,studio:undefined})).length>projectBytes)
    throw Error('Free some space in the draw file to save this mix.')
  return next
}
export function withChannels(project:CreativeProject,music:boolean,effects:boolean):CreativeProject{
  const {audio,...rest}=project
  if(music&&effects)return rest
  return {...rest,audio:music?'no-effects':effects?'no-music':'silent'}
}

export function changeMix(map:AudioMap,stage:number,change:Partial<Mix>):AudioMap{
  if(stage>0&&!map.some(m=>m.stage===stage)&&map.filter(m=>m.stage>0).length>=maxMixes-1)throw Error('Remove an override before adding another stage.')
  return [...map.filter(m=>m.stage!==stage),{stage,mix:{...stageMix(map,stage),...change}}]
}

const clean=(s:string)=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[\s-]+/g,' ').trim().replace(ambientBed,'$1 ambience')
// "Ambient waves" is an audio request on its own. Preserve "ambient forest
// lighting" and other visual descriptions for the scene editor.
const ambientBed=/\bambient (waves|wind|rain|forest|birds|sea|breeze|ocean|machinery|space)(?=\s*(?:(?:in |on )?(?:world|stage|level) \d+)?\s*(?:[.,;!]|$))/g
const reference=/\b(?:muzic\w*|music|audio|soundtrack|bgm|ambience|ambiance|ambianta|sfx|sunet\w*|sound\w*|efecte sonore|efecte spatiale|spatial effects|directional effects|voce|vocea|vocile|voci|voice\w*|naratiune|narration|spoken)\b/
const preserve=/\b(?:keep|retain|preserve|do not change|don't change|pastreaza|mentine|nu schimba|nu modifica)\b.{0,24}\b(?:music|audio|muzica|soundtrack|sound|sunet\w*)\b/
const off=/\b(?:off|none|no|without|mute|stop|remove|disable|fara|opreste|scoate|elimina|dezactiveaza|nu vreau)\b/
const places:[Mix['bed'],RegExp][]=[
  ['rain',/\b(?:rain(?:y|fall)?|ploaie|ploi|ploua|furtuna|storm)\b/],
  ['forest',/\b(?:forest|woods|birds|padure|pasari|codru)\b/],
  ['waves',/\b(?:ocean|waves|surf|sea|valuri|marii)\b/],
  ['machine',/\b(?:machine\w*|industrial\w*|motoare|machinery|masinarii)\b/],
  ['space',/\b(?:space|cosmic\w*|starship|spatiu|orbital\w*)\b/],
  ['wind',/\b(?:wind|breeze|vant|vantului|briza)\b/],
]
const styles:[Mix['style'],RegExp][]=[
  ['adaptive',/\b(?:adapt\w*|dynamic|dinamic\w*|reactive|reactiv\w*)\b/],
  ['calm',/\b(?:calm\w*|ambient\w*|relax\w*|soft|gentle|quiet|linistit\w*|lina)\b/],
  ['battle',/\b(?:battle|combat|fight|tense|intense|dramatic\w*|lupta|tensiune|tensionat\w*|intens\w*)\b/],
  ['drive',/\b(?:drive|driving|race|racing|curse|energetic\w*|rapid\w*|ritmat\w*|fast|upbeat)\b/],
]
const stageRx=/\b(?:stage|world|level|nivel(?:ul)?|stagi(?:u|ul)|lumea|lume)\s*#?\s*(\d+)\b/
const music=/\b(?:music|muzic\w*|bgm|soundtrack)\b/
const ambience=/\b(?:ambience|ambiance|ambianta|ambient sounds?|sunete ambientale)\b/
const speech=/\b(?:voce|vocile|voci|vocea|voice\w*|naratiune|narration|spoken)\b/
const spatial=/\b(?:spatial\w*|directional\w*|stereo)\b/
const languages:[Mix['voice'],RegExp][]=[
  ['ro',/\b(?:roman\w*|ro)\b/],['en',/\b(?:english|englez\w*|en)\b/],
  ['fr',/\b(?:french|francez\w*|fr)\b/],['es',/\b(?:spanish|spaniol\w*|es)\b/],
  ['de',/\b(?:german\w*)\b/],
]
function resolve(text:string){
  const out:Partial<Mix>={}
  const disabled=off.test(text)
  const bed=places.find(([,re])=>re.test(text))?.[0]
  const style=styles.find(([,re])=>re.test(text))?.[0]
  if(music.test(text))out.style=disabled?'off':style??'adaptive'
  if((ambience.test(text)||bed)&&(!music.test(text)||bed&&ambience.test(text)))
    out.bed=disabled?'none':bed??'wind'
  if(spatial.test(text))out.spatial=!disabled
  if(speech.test(text)&&!/\b(?:voice chat|voice control|voice commands?|chat vocal)\b/.test(text))out.voice=disabled?'off':languages.find(([,re])=>re.test(text))?.[0]??'auto'
  const number=text.match(/\b(100|[1-9]?\d)\s*%/)
  if(number){
    if(music.test(text)){out.music=+number[1];if(!style&&!disabled)delete out.style}
    else if(ambience.test(text)||bed){out.air=+number[1];if(!bed&&!disabled)delete out.bed}
    else if(/\b(?:effects|sfx|efecte|sunete)\b/.test(text))out.effects=+number[1]
  }
  return out
}
const clauses=/[,;\n.!]+|\b(?:and|si|plus|dar|but)\b/
function* sections(s:string,start:number){
  for(const sentence of s.split(/[;.!]+/)){
    const references=sentence.match(new RegExp(stageRx.source,'g'))
    const single=references?.length===1
    let stage=single?Number(sentence.match(stageRx)![1]):start
    for(const clause of sentence.split(clauses)){
      if(!clause.trim())continue
      const hit=clause.match(stageRx)
      if(hit)stage=Number(hit[1])
      if(stage>256||stage===0&&(single||hit))throw Error('Choose a stage between 1 and 256.')
      yield {clause,stage}
    }
  }
}
export function parseAudio(text:string,map:AudioMap,stage=0){
  for(const {clause,stage:at} of sections(clean(text),stage)){
    const patch=resolve(clause)
    if(Object.keys(patch).length)map=changeMix(map,at,patch)
  }
  return map
}

// Only fully recognised audio-only commands bypass the normal Studio request.
// Unrecognised wording, gameplay changes, questions and mixed edits stay in AI.
const words=new Set(('adauga pune vreau schimba modifica activeaza seteaza fa o un doar numai in la pentru pe de din si cu sunete sunet sunetul audio ambianta fundal efecte sonore muzica voce voci npc dialog uri 3d ambientala ambiental ambient ambiant spatial spatiale spatializate stereo naratiune ritmata lumii creste volum volumul '+
  'add change make enable set only just the a for in to at on of with and background music sound sounds effects soundtrack ambience atmosphere ambient volume voices voice dialogue npc narration spatial directional stereo sfx bgm '+
  'no off mute disable remove stop without fara opreste scoate elimina dezactiveaza plus').split(' '))
export function hasDialogue(project:CreativeProject){
  return project.scripts.some(f=>/\bemitEvent\s*\(\s*['"]npcVoice['"]/.test(f.source))
}
export function audioEdit(project:CreativeProject,text:string){
  const s=clean(text)
  if(!project.format||!s||s.length>225||s.includes('?')||preserve.test(s)||!reference.test(s))return
  if(speech.test(s)&&!hasDialogue(project)&&s.split(clauses).some(c=>speech.test(c)&&!off.test(c)))return
  if(spatial.test(s)&&!off.test(s)&&!hasPositions(project))return
  for(const clause of s.split(clauses).filter(v=>v.trim())){
    const fragment=clause.replace(stageRx,'').replace(/\b(100|[1-9]?\d)\s*%/,'').trim()
    if(!Object.keys(resolve(clause)).length||fragment.split(/\s+/).some(w=>!words.has(w)&&
      ![...styles,...places,...languages].some(([,re])=>re.test(w))))return
  }
  try{
    const before=mixMap(project),map=parseAudio(s,before)
    if(before===map)return
    const patches=s.split(clauses).map(resolve)
    const track=patches.some(p=>p.style&&p.style!=='off')
    const effects=patches.some(p=>p.bed&&p.bed!=='none'||p.voice&&p.voice!=='off'||p.spatial)
    const allOff=!stageRx.test(s)&&patches.some(p=>p.style==='off')
    const next=withChannels(setMixes(project,map),!allOff&&(allowsMusic(project.audio)||track),allowsEffects(project.audio)||effects)
    if(next.scripts===project.scripts&&next.audio===project.audio)return
    return next
  }catch{return}
}

export function hasPositions(project:CreativeProject){
  return project.scripts.some(f=>/\bsound\s*\(\s*[^,\n)]{1,100},/.test(f.source))
}

export function directAudio(project:CreativeProject,request:string,current?:CreativeProject):CreativeProject{
  if(!project.format)return project
  const prior=mixMap(current)
  const s=clean(request)
  // User-authored preferences survive a regenerated draw file. A normal game
  // mentioning weather or an NPC alone never enables speech or a sound bed.
  let map=prior
  try{
    if(reference.test(s)&&!preserve.test(s)&&!/\b(?:silent|silentios|silence|liniste totala)\b/.test(s)){
      for(const {clause,stage} of sections(s,0)){
        if(!reference.test(clause)||/\b(?:nu|don't|do not|never)\b/.test(clause))continue
        const patch=resolve(clause)
        if(!ambience.test(clause)&&!/\b(?:sounds?|sunet\w*)\b/.test(clause)){delete patch.bed;delete patch.air}
        if(!allowsMusic(project.audio)){delete patch.style;delete patch.music}
        if(!allowsEffects(project.audio)){delete patch.bed;delete patch.air;delete patch.voice;delete patch.spatial;delete patch.effects}
        if(!stage&&music.test(clause)&&!styles.some(([,re])=>re.test(clause)))delete patch.style
        if(Object.keys(patch).length)map=changeMix(map,stage,patch)
      }
    }
    return setMixes(project,map)
  }catch{
    // Do not insert partial metadata when the model has filled the draw file.
    try{return setMixes(project,prior)}catch{return project}
  }
}
