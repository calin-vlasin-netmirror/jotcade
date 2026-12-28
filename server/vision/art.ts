import type {ArtEvidence,ArtRole} from '../../src/director/jobs'

const roles:Record<ArtRole,RegExp>={
  enemy:/\b(?:enemy|enemies|wolf|wolves|coyotes?|monster\w*|inamic\w*|lup\w*|coiot\w*|dusman\w*)\b/,
  player:/\b(?:hero|character|avatar|diver|rabbit|player|iepure\w*|jucator\w*|erou\w*|personaj\w*)\b/,
  obstacle:/\b(?:obstacle\w*|hazards?|rocks?|crates?|obstacol\w*|stanc\w*|pietr\w*|cuti\w*)\b/,
  item:/\b(?:coins?|gems?|potion\w*|chests?|pickup\w*|items?|moned\w*|comoar\w*|chei\w*|obiect\w*)\b/,
  goal:/\b(?:doors?|exit|goal|lighthouse|iesir\w*|us[ai]\w*|farul)\b/,
}
const bounded=(n:number,limit:number)=>Number.isSafeInteger(n)&&n>=0&&n<=limit
export function validArt(art:ArtEvidence){
  if(!art||!bounded(art.contrast,255)||!Array.isArray(art.ticks)||!art.ticks.length||art.ticks.length>4||
    !art.ticks.every((tick,i)=>tick===[1,12,40,84][i])||!Array.isArray(art.subjects)||art.subjects.length>5||
    Object.keys(art).length!==3)return false
  const seen=new Set<string>()
  for(const row of art.subjects){
    if(!row||Object.keys(row).length!==5||typeof row.role!=='string'||!Object.hasOwn(roles,row.role)||seen.has(row.role)||
      !bounded(row.drawn,art.ticks.length)||!row.drawn||!bounded(row.visible,row.drawn)||
      !bounded(row.peakPixels,480*222)||(row.peakPixels>=8)!==!!row.visible||
      !Array.isArray(row.seenAt)||row.seenAt.length!==row.visible||
      !row.seenAt.every((tick,i)=>art.ticks.includes(tick)&&(!i||tick>row.seenAt[i-1])))return false
    seen.add(row.role)
  }
  return true
}

export const artGuidance=[
  'As art director, assess composition, lighting, readable silhouettes and relative proportions from the live frames. Keep the original style. Only flag a reproducible defect affecting play or a direct contradiction of explicit art direction, never taste or a stylistic choice.',
  'art is a separate opening replay without input, at the stated ticks. contrast is mean P95 minus P05 luminance (0–255). Each subject row is a group of recognized assets. drawn counts sampled frames containing those draw commands, seenAt lists ticks where removing them changed at least eight stable playfield pixels, peakPixels is their largest contribution at 480x222.',
  'Use it to investigate hidden enemies, obstacles, objects or player. Group visibility cannot confirm every instance, identity or purpose, nor does an absent row imply a missing object. Primitives may lack a category. Intentional late entrances, limited vision, scenery and low contrast alone are not defects. Ground issues in live images, never claim the separate sample is the same instant.',
].join(' ')

// Only a direct opening visibility requirement can fail on the no-input
// replay alone. Otherwise let vision judge the live scene and intended style.
export function openingDefect(art:ArtEvidence,intent:string){
  const sentences=intent.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').split(/[.!?;\n]/)
  for(const row of art.subjects){
    if(row.visible||row.drawn<3)continue
    const explicit=sentences.some(line=>
      roles[row.role].test(line)&&/\b(?:visible|in view|on screen|vizibil\w*|in cadru|pe ecran|sa se vada)\b/.test(line)&&
      /\b(?:from (?:the )?start|at (?:spawn|startup)|always|first frame|de la inceput|la pornire|primul cadru|mereu|permanent)\b/.test(line)&&
      !/\b(?:not|offscreen|outside|hidden|invisible|after|later|nu|ascuns\w*|invizibil\w*|dupa)\b/.test(line))
    if(explicit)return 'Opening '+row.role+' visibility: '+row.visible+'/'+row.drawn+' frames, at most '+row.peakPixels+
      ' stable pixels. Check camera framing, scale, foreground occlusion and silhouette contrast at ticks '+art.ticks.join(', ')+'. Keep the controls and rules.'
  }
}
