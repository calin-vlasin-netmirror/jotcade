import {afterEach,describe,expect,test} from 'vitest'
import {useWords,tr} from './i18n/translate'
import play from './i18n/ro.json'
import studio from './i18n/ro-studio.json'
import {complexityOf} from './complexity'
import {basesFor} from './director/baseWords'
import {nativeSuggestion} from './director/engines'
import {planningHints} from './director/architecture'
import {authorChecks} from './creative/authorChecks'
import {asksForReview,needsChoiceReview,needsPlan,studioIntent} from './studioFlow'
import {requestsResearch} from './studioIdeas'
import {isLibraryKind} from './models3d/names'
import {begin,cardPictures,kinds,optionsFor,places,requestOf,sentence,wordPictures,type Choice,type Slot} from './newGame'

const base:Record<string,string>={fight:'waveAction',defend:'buildDefend',jump:'platformWorld',race:'raceTrack',story:'storyWorld',puzzle:'puzzleBoard',shoot:'aimShot'}
const plain=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
const slots:Slot[]=['hero','foe','goal','who','look']
/** Every place with every kind, and each word changed on its own. */
function* every(){
  for(const kind of kinds)for(const place of places){
    const first=begin(kind.id,place.id)
    yield first
    for(const slot of slots)if(kind.line.includes('{'+slot+'}')||kind.order.includes('{'+slot+'}')||slot==='who'&&kind.friends)
      for(const option of optionsFor(first,slot))yield {...first,[slot]:option.text} as Choice
  }
}
afterEach(()=>useWords(undefined))
describe.each(['English','Romanian'])('a new game in %s',language=>{
  test('every choice leads to its tested game, starts at once and is never the largest size',()=>{
    if(language==='Romanian')useWords({...play,...studio})
    const wrong:string[]=[]
    for(const choice of every()){
      const text=requestOf(choice),note=(problem:string)=>wrong.push(choice.kind+': '+problem+' | '+text.replaceAll('\n',' '))
      if(/[{}]|undefined/.test(text))note('a gap')
      if(choice.kind==='team'){if(nativeSuggestion(text)!=='arena')note('not an arena')}
      else{
        if(nativeSuggestion(text))note('goes to '+nativeSuggestion(text))
        const fits=basesFor(plain(text),choice.look==='3D'?'3d':'2d')
        if(!fits.includes(base[choice.kind] as typeof fits[number]))note('offers '+fits.join())
        if(complexityOf(text)==='complex')note('too large')
      }
      if(studioIntent(text)==='chat'||needsPlan(text)||asksForReview(text)||needsChoiceReview([],text,undefined)||requestsResearch(text)||
        planningHints(text).length||authorChecks(text).format||authorChecks(text).error)note('needs a review first')
      if(text.length>900)note('long')
    }
    expect([...new Set(wrong)].slice(0,12)).toEqual([])
  })
})
test('every text has Romanian words',()=>{
  useWords({...play,...studio})
  const texts=[...kinds.flatMap(k=>[k.name,k.order,k.line,k.rules,k.ask.hero,k.ask.foe,...[...k.heroes,...k.foes,...k.goals].map(x=>x.text)]),
    ...places.flatMap(p=>[p.name,p.text,p.look,p.foe.text])].filter((x):x is string=>!!x)
  expect([...new Set(texts)].filter(text=>text!=='Puzzle'&&tr(text)===text)).toEqual([])
})
test('the sentence can be changed word by word',()=>{
  const parts=sentence(begin('fight','castle'))
  expect(parts.map(p=>typeof p==='string'?p:'['+p.text+']').join('')).toBe('I am [an archer] and I fight [orcs] around a castle. I win if I [survive 10 waves]. I play [alone] in [3D].')
  expect(requestOf({...begin('fight','castle'),hero:'a robot chef',extra:' The arrows are on fire. '})).toMatch(/I am a robot chef[^]*\n\nThe arrows are on fire\.$/)
})
test('enemies fit the place and every picture exists',()=>{
  expect(begin('fight','space').foe).toBe('aliens')
  expect(begin('defend','snow').foe).toBe('yetis')
  expect(begin('race','snow').foe).toBe('three rivals')
  expect([...cardPictures,...wordPictures].filter(id=>!isLibraryKind(id))).toEqual([])
  for(const kind of kinds)for(const place of places)for(const slot of slots){
    const all=optionsFor(begin(kind.id,place.id),slot)
    expect(new Set(all.map(x=>x.text)).size).toBe(all.length)
    expect(all.length).toBeLessThanOrEqual(4)
  }
})
