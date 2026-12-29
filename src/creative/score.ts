import type {CreativeProject} from './types'
import type {ScoreTrack} from './free/api'

/**
 * Music for a game, written from its own words. The genre picks the scale, the
 * chords and the instruments. The title picks the melody, so two games of the
 * same genre do not share a tune. No AI, no audio files and nothing saved.
 */
export type Voice='pad'|'bass'|'lead'|'arp'|'kick'|'snare'|'hat'
export type Timbre='soft'|'pluck'|'chip'|'brass'|'bell'|'string'
/** `at` and `length` are in steps. A step is an eighth note. */
export type Note={voice:Voice;frequency:number;length:number;gain:number;at:number}
type Style=ScoreTrack['style']
type Genre={
  scale:number[];roots:number[][];base:number;lead:Timbre;pad:Timbre
  /** Ticks for a step, for each level of energy. */
  pace:Record<Style,number>
  drums:number;swing?:number
}
const major=[0,2,4,5,7,9,11],minor=[0,2,3,5,7,8,10],dorian=[0,2,3,5,7,9,10],lydian=[0,2,4,6,7,9,11]
const phrygian=[0,1,3,5,7,8,10],harmonic=[0,2,3,5,7,8,11]
const pace=(calm:number,drive:number,battle:number)=>({calm,drive,battle})
export const genres={
  arcade:{scale:major,roots:[[0,4,5,3],[0,3,4,4]],base:57,lead:'chip',pad:'soft',pace:pace(9,7,6),drums:1},
  adventure:{scale:major,roots:[[0,5,3,4],[0,3,1,4]],base:55,lead:'pluck',pad:'string',pace:pace(10,8,6),drums:.7},
  fantasy:{scale:dorian,roots:[[0,6,3,0],[0,3,6,4]],base:50,lead:'pluck',pad:'string',pace:pace(11,8,7),drums:.6},
  battle:{scale:harmonic,roots:[[0,5,3,4],[0,0,5,4]],base:50,lead:'brass',pad:'string',pace:pace(9,7,6),drums:1},
  space:{scale:lydian,roots:[[0,1,5,4],[0,4,1,1]],base:48,lead:'bell',pad:'soft',pace:pace(12,8,6),drums:.7},
  horror:{scale:phrygian,roots:[[0,1,0,5],[0,0,1,4]],base:45,lead:'bell',pad:'string',pace:pace(14,10,7),drums:.35},
  puzzle:{scale:major,roots:[[0,5,1,4],[0,2,3,4]],base:60,lead:'bell',pad:'soft',pace:pace(11,9,7),drums:.3,swing:.16},
  village:{scale:major,roots:[[0,3,0,4],[0,5,3,4]],base:55,lead:'pluck',pad:'soft',pace:pace(11,9,7),drums:.35,swing:.2},
  race:{scale:minor,roots:[[0,5,2,6],[0,3,5,6]],base:52,lead:'chip',pad:'soft',pace:pace(7,6,5),drums:1},
  sea:{scale:dorian,roots:[[0,3,0,6],[0,6,5,6]],base:52,lead:'pluck',pad:'soft',pace:pace(12,9,7),drums:.45,swing:.2},
  mystery:{scale:minor,roots:[[0,3,5,4],[0,5,1,4]],base:50,lead:'pluck',pad:'soft',pace:pace(12,9,7),drums:.35,swing:.22},
} as const satisfies Record<string,Genre>
export type GenreId=keyof typeof genres

// The first match wins, so the more telling words come first.
const words:[GenreId,RegExp][]=[
  ['horror',/\b(?:horror|haunted|ghosts?|zombi\w*|nightmare|undead|crypt|vampir\w*|bantuit\w*|fantom\w*|strigoi\w*|cosmar\w*|groaz\w*)\b/],
  ['race',/\b(?:race|racing|racer|kart\w*|drift\w*|rally|speedway|curse|cursa|raliu|masini|circuit)\b/],
  ['space',/\b(?:space\w*|galax\w*|star(?:ship|fighter|base)|asteroid\w*|orbit\w*|mars|martian\w*|moon|planet\w*|cosmic|cosmos|alien\w*|rocket\w*|spatial\w*|nava spatiala|extrateres\w*|racheta|luna|neon|cyber\w*|robot\w*)\b/],
  ['mystery',/\b(?:detectiv\w*|myster\w*|murder|clues?|crime|noir|spy|heist|mister\w*|indicii|spion\w*|ancheta)\b/],
  ['puzzle',/\b(?:puzzle\w*|words?|letters?|sudoku|match|tiles?|logic|riddles?|sokoban|mirrors?|cuvinte\w*|cuvant\w*|litere\w*|ghicito\w*|oglin\w*|logica)\b/],
  ['sea',/\b(?:sea|ocean|pirat\w*|sail\w*|ships?|island\w*|underwater|reef|fish\w*|harbou?r|lighthouse|mare|marea|corabi\w*|insul\w*|peste|pesti|far|farul\w*|port)\b/],
  ['village',/\b(?:farm\w*|village|town|city|garden\w*|bakery|cook\w*|kitchen|cozy|shop|cafe|orchard|ferma|sat|satul\w*|oras\w*|gradin\w*|brutar\w*|livad\w*|bucatar\w*)\b/],
  ['fantasy',/\b(?:fantasy|magic\w*|wizard\w*|dragon\w*|knight\w*|castle\w*|kingdom|elf|elves|dungeon\w*|quest|forest|medieval|magi\w*|vrajito\w*|cavaler\w*|castel\w*|regat\w*|padur\w*|temnit\w*)\b/],
  ['battle',/\b(?:battle\w*|war|wars|warrior\w*|soldier\w*|army|siege|arena|defen[cs]e|defend|fight\w*|gladiator\w*|ninja|samurai|boss\w*|razboi\w*|lupt\w*|armat\w*|aparar\w*|apara|turnuri)\b/],
  ['adventure',/\b(?:adventure\w*|explor\w*|jungle|treasure|temple|desert|journey|hero|aventur\w*|comoar\w*|templu\w*|jungla|erou\w*)\b/],
]
const scenes:Record<string,GenreId>={aurora:'fantasy',grove:'fantasy',reef:'sea',dunes:'adventure',orbit:'space',skyline:'race',
  meadow:'village',tundra:'adventure',castle:'fantasy',stadium:'race'}
const plain=(s:string)=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
export function genreOf(project:Pick<CreativeProject,'title'|'objective'|'scripts'|'format'>):GenreId{
  for(const text of [project.title,project.objective]){
    const s=plain(text)
    const hit=words.find(([,re])=>re.test(s))
    if(hit)return hit[0]
  }
  const draw=project.scripts.find(f=>f.id==='draw')?.source??''
  const scene=/\bbackdrop\s*\(\s*['"](\w+)['"]/.exec(draw)?.[1]
  return scene&&scenes[scene]||(project.format==='3d'?'adventure':'arcade')
}

function dice(seed:number){
  return ()=>{
    seed=(seed+0x6d2b79f5)|0
    let t=Math.imul(seed^seed>>>15,1|seed)
    t=t+Math.imul(t^t>>>7,61|t)^t
    return ((t^t>>>14)>>>0)/4294967296
  }
}
function hash(s:string){
  let h=2166136261
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)
  return h>>>0
}
const pitch=(midi:number)=>440*2**((midi-69)/12)

/** A phrase of two bars: mostly small steps, a rest here and there, home at the end. */
function phrase(random:()=>number,closing:boolean){
  const line:(number|undefined)[]=[]
  let at=[0,2,4][Math.floor(random()*3)]
  for(let i=0;i<16;i++){
    const strong=i%4===0
    if(i===15||!strong&&random()<(i%2?.62:.27)){line.push(undefined);continue}
    at+=strong&&random()<.3?(random()<.5?-3:3):Math.floor(random()*3)-1
    if(at>8)at-=3
    if(at<-3)at+=3
    line.push(at)
  }
  if(closing)line[12]=0
  return line
}

export type Score=ReturnType<typeof composer>
export function composer(id:GenreId,title:string){
  const genre:Genre=genres[id]
  const random=dice(hash(title.trim().toLowerCase()||id))
  const roots=genre.roots[Math.floor(random()*genre.roots.length)]
  const shift=Math.floor(random()*5)-2
  // A A B A, two bars each. The tune returns before the player tires of it.
  const a=phrase(random,false),end=phrase(random,true),b=phrase(random,true)
  const tune=[...a,...end,...b,...end]
  const bassline=[[0,4],[0,3,6],[0,2,4,6],[0,3,4,7]][Math.floor(random()*4)]
  const arp=[[0,2,4,2],[4,2,0,2],[0,4,2,7]][Math.floor(random()*3)]
  function note(degree:number,octave:number,stage:number){
    const {scale}=genre,size=scale.length
    const key=[0,3,-2,5,2,-4,7][Math.max(0,stage-1)%7]
    return pitch(genre.base+shift+key+scale[((degree%size)+size)%size]+12*(Math.floor(degree/size)+octave))
  }
  return {
    id,lead:genre.lead,pad:genre.pad,
    /** Ticks of one step at this level of energy. */
    period:(style:Style)=>genre.pace[style],
    notes(step:number,{style,intensity}:ScoreTrack,stage=0):Note[]{
      const out:Note[]=[],beat=step%8,bar=Math.floor(step/8)
      const root=roots[bar%roots.length],calm=style==='calm',battle=style==='battle'
      const add=(voice:Voice,frequency:number,length:number,gain:number,at=0)=>out.push({voice,frequency,length,gain,at})
      const late=beat%2?genre.swing??0:0
      if(beat===0)for(const third of [0,2,4])add('pad',note(root+third,0,stage),8,calm?.03:.021)
      const bass=calm?beat===0||beat===4&&intensity>.3:battle&&intensity>.55?beat%2===0||beat===7:bassline.includes(beat)
      if(bass)add('bass',note(root+(battle&&beat===6?4:0),-1,stage),calm?3:1.4,.075,late)
      const tone=tune[step%tune.length]
      // Quiet moments keep only the strong notes of the same tune.
      if(tone!==undefined&&(!calm||beat%2===0||intensity>.45))
        add('lead',note(root+tone,1,stage),tune[(step+1)%tune.length]===undefined?1.9:1,.03+intensity*.018,late)
      if(!calm&&intensity>.5||calm&&genre.drums<.5&&beat%2)add('arp',note(root+arp[beat%4],1,stage),.8,.013+intensity*.007,late)
      const drums=genre.drums*(calm?intensity>.45?.5:0:1)
      if(drums>0){
        if(beat===0||beat===4&&!battle||battle&&beat%4===0||battle&&beat===3&&intensity>.7)add('kick',52,.8,.13*drums)
        if(beat%4===2)add('snare',190,.7,.07*drums)
        if(intensity>.35)add('hat',7000,.25,(beat%2?.026:.016)*drums,late)
        // A short fill leads into the next phrase.
        if(bar%4===3&&beat===7&&!calm){add('snare',210,.4,.055*drums);add('snare',230,.4,.06*drums,.5)}
      }
      return out
    },
  }
}
export const scoreFor=(project:Pick<CreativeProject,'title'|'objective'|'scripts'|'format'>)=>composer(genreOf(project),project.title)
