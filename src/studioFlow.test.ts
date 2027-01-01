import {expect,test} from 'vitest'
import {conversationBrief,durableNotes,freeAlternative,needsChoiceReview,needsPlan,studioIntent} from './studioFlow'
import {complexityOf} from './complexity'
import {pinIn,pinMark,saidIn} from './pin'
import type {Message} from './studioChat'
import {suggestStudioEngine} from './studioChat'
import {saveComposer,readComposer} from './studioJourney'
import {authorChecks} from './creative/authorChecks'
import {audioEdit} from './creative/audioDesign'
import {orbit} from './creative/free/examples'
import {homeBuild} from './studioHandoff'

test.each([
  ['Ce putem face mai bine?', 'chat'], ['How would you add checkpoints', 'chat'],
  ['Nu genera jocul, doar discutăm.', 'chat'], ['Make it blue, just discuss for now','chat'],
  ['Construiește-mi un joc în 3D', 'build'], ['Fa-mi grafica mai luminoasă', 'build'],
  ['OK, aplică sugestiile', 'build'],['Build a city with a ferry','build'],
  ['Fă-mi un joc, dar nu modifica harta','build'], ['Generate nothing?', 'chat'],
  ['Vreau doar să discutăm, nu genera jocul','chat'], ["I want ideas, don't build yet", 'chat'],
  ['Build a game, just plan for now','chat'], ['Vreau un joc, nu genera încă.','chat'],
  ["Generate a city, don't build a bridge", 'build'], ['Adaugă pădure, nu genera munți', 'build'],
  ['Compare option 1 and option 2','chat'], ['Nu vreau varianta 2','chat'], ['Aleg varianta 2', 'build'],
  ['Varianta 1. Implementam','build'], ['Varianta 1. Implementăm!','build'],
  ['Option 2. Build it','build'], ['Option 1, just discuss for now','chat'],
  ['Neon Drift', 'idea'],
  ['Cat platformer with double jump','idea'], ['Pot of gold platformer','idea'], ['Pot Smasher arcade','idea'],
  ['Cât costă','chat'], ['Cat de greu e jocul','chat'], ['Câte niveluri are','chat'], ['Câți inamici sunt','chat'],
  ['Pot să adaug un boss','chat'], ['Pot folosi un controller','chat'],
  ['Cum am discutat','build'], ['Cum am stabilit!','build'], ['Cum am discutat?','chat'], ['Cum am putea continua','chat']
])('routes %s to %s',(prompt,action)=>expect(studioIntent(prompt)).toBe(action))
test('large plans use an explicit review and simple ideas stay in chat',()=>{
  expect(needsPlan('Build this in the cloud')).toBe(true)
  expect(needsPlan('Fă jocul în fundal, în mai multe etape de construcție.')).toBe(true)
  expect(needsPlan('Cum funcționează un build în cloud?')).toBe(false)
  expect(needsPlan('Three levels, one character with two jumps')).toBe(false)
  expect(needsPlan('x'.repeat(2401))).toBe(true)
  expect(studioIntent('',true)).toBe('build')
})
test.each(['Cat Rescue: a cat jumps over rooftops and collects fish','Pot of gold platformer'])('Home can build an idea that looks like a Romanian question: %s',idea=>
  expect(homeBuild(idea)).toBeDefined())
test.each(['Adaugă muzică calmă în fundal','Pune muzică în fundal','Pune sunete de ploaie în fundal','Vreau muzică în fundal'])('background audio stays a free local edit: %s',text=>{
  expect(audioEdit(orbit,text)).toBeDefined()
  expect(needsPlan(text)).toBe(false)
})
test('only building in the background asks for a cloud build',()=>{
  for(const text of ['Construiește jocul în fundal','Construiește în fundal','Fă asta în fundal','Fă-l în fundal','Lucrează în fundal',
    'Rulează build-ul în fundal','Continuă în fundal','Generează jocul în fundal','Construiește nivelul doi în fundal'])expect(needsPlan(text),text).toBe(true)
  for(const text of ['Generează muzică calmă în fundal','Rulează muzica în fundal','Adaugă munți în fundal','Fă un cer violet în fundal'])expect(needsPlan(text),text).toBe(false)
})
const talk:Message[]=[
  {role:'user',action:'discuss',version:1,text:'Ce ai îmbunătăți la joc?'},
  {role:'assistant',action:'discuss',version:1,text:'Aș adăuga un boss la final și un scut. Vrei să fac asta?'},
]
const brief=(text:string)=>conversationBrief(talk,text,1,6000).text
test('a build brief carries the proposal after an approval',()=>{
  for(const text of ['Da','Da!','Yes','Ok','Da, te rog','Perfect','Yes please','Do it','Make it','Make it, please','Build it now','Go ahead','Make it happen',
    'Make it so','Make it like you said','Make it as discussed','Build it with the shield first','Do it but keep the timer','Da, fă asta','Fă asta pentru mine',
    'Fă asta mai întâi','Fă asta în fundal','Fă tot','da, implementează','Cum am discutat'])expect(brief(text),text).toContain('boss')
})
test('a separate edit never adds a proposal the creator did not accept',()=>{
  for(const text of ['Make it faster','Make it blue','Make it harder and add rain','Make it so the car is faster','Make it as fast as possible','Ok, make it slower',
    'Fă asta mai rapid','Fă-mi asta mai mare','Fă tot mai luminos','Da, dar fără boss?','Ok adaugă muzică'])
    expect(brief(text),text).toBe('Ce ai îmbunătăți la joc?\n\n'+text)
})
test('what an earlier message pointed at counts only for a yes to it',()=>{
  const at=(name:string)=>pinMark+'Pointed at “'+name+'” at the start (screen x,y 3, 4). Change this object and keep the rest of the game unchanged.'
  const asked:Message[]=[{role:'user',action:'discuss',version:1,text:'What does this do?'+at('Crate')},{role:'assistant',action:'discuss',version:1,text:'It blocks the way. I can make it smaller.'}]
  const next=(draft:string)=>conversationBrief(asked,draft,1,6000).text
  const large='Add an inventory, a shop with upgrades and a boss with three phases'
  expect(next(large)).toBe('What does this do?\n\n'+large)
  expect(complexityOf(next(large))).toBe(complexityOf(large))
  const faster=next('make it faster'+at('Ship'))
  expect([saidIn(faster),pinIn(faster)]).toEqual(['What does this do?\n\nmake it faster','Ship'])
  for(const yes of ['Yes','Do it','Da, fă asta',''])expect(pinIn(next(yes)),yes).toBe('Crate')
})
test('conversational requirements are scoped to the project revision and last build',()=>{
  const m:Message[]=[
    {role:'user',action:'discuss',version:3,text:'Discarded request'},
    {role:'assistant',action:'build',version:3,text:'Rejected game'},
    {role:'user',action:'discuss',version:2,text:'Obsolete idea'},
    {role:'user',action:'discuss',version:3,text:'Keep the timer'},
    {role:'assistant',action:'discuss',version:3,text:'Not automatically approved',suggestions:[
      {label:'One',prompt:'Add a boss'}, {label:'Two',prompt:'Add one rescue boat'}]},
  ]
  const next=conversationBrief(m,'Aleg varianta 2',3,6000)
  expect(next.text).toBe('Keep the timer\n\nAdd one rescue boat\n\nAleg varianta 2')
  expect(next.omitted).toBe(0)
  for(const request of ['Nu vreau varianta 2', 'Compare option 1 and option 2']){
    expect(conversationBrief(m,request,3,6000).text).toBe('Keep the timer\n\n'+request)
  }
  expect(conversationBrief(m,'New',4,6000).text).toBe('New')
  expect(conversationBrief(m,'Keep the timer',3,6000).previous).toBe(0)
})
test('keep the full last prompt, signal omissions and strip generated check lines from plan references',()=>{
  const m:Message[]=[{role:'user',action:'plan',text:'My game'}, {role:'assistant',action:'plan',text:'A bridge\n Play check 2D: a = win'}]
  expect(conversationBrief(m,'',undefined,6000).text).toBe('My game\n\nProposed design for review\nA bridge')
  expect(conversationBrief(m,'🚗'.repeat(3000),undefined,6000)).toEqual({previous:0,omitted:1,text:'🚗'.repeat(3000)})
})
test('a short numbered reply uses the chosen discussion text and shared details instead of a different suggestion',()=>{
  const original='Vreau un iepure urmărit de lupi prin deșert, fără arme.'
  const m:Message[]=[{role:'user',action:'discuss',text:original},{
    role:'assistant',action:'discuss',text:[
      'Alege una dintre trei variante:',
      '1) Mai multă tensiune și viteză;',
      '2) mai arcade, obstacole și power-up-uri pe șosea;',
      '3) mai strategic, urmăritorii schimbă traseul.',
      'Recomand: format 3D, cameră third-person.',
      'Jucătorul sare, alunecă și schimbă banda. Victorie la poarta oazei.',
      'Play check 3D: wait 120 = win',
    ].join('\n'),suggestions:[{label:'Altă idee',prompt:'Adaugă două niveluri și o armă'}],
  }]
  const request='Varianta 1. Implementam'
  const chosen=conversationBrief(m,request,undefined,6000)
  expect(needsChoiceReview(m,request,undefined)).toBe(false)
  expect(chosen.text).toBe([original,'Mai multă tensiune și viteză\nRecomand: format 3D, cameră third-person.\nJucătorul sare, alunecă și schimbă banda. Victorie la poarta oazei.',request].join('\n\n'))
  expect(authorChecks(chosen.text).tests).toEqual([])
  expect(chosen.previous).toBe(2)
  m.push({role:'user',action:'discuss',text:request},{role:'assistant',action:'discuss',text:'Add secret levels'})
  expect(conversationBrief(m,'Mai pune un cactus',undefined,6000).text).toBe(chosen.text+'\n\nMai pune un cactus')
})
test('inline choices support English labels, explicit exclusions and a different recommended option',()=>{
  const messages:Message[]=[{role:'assistant',action:'discuss',text:'**Option 1**: Race; **Option 2**: Drive slowly; **Option 3**: Hide.\nI recommend option 1 for speed.'}]
  expect(conversationBrief(messages,'Go with option 2. Build it!',undefined,6000).text).toBe('Drive slowly\n\nGo with option 2. Build it!')
  expect(conversationBrief(messages,'Option 3, no timer.',undefined,6000).text).toBe('Hide.\n\nOption 3, no timer.')
  for(const question of ['Option 1 or option 2?', 'Option 1, just discuss for now']){
    expect(conversationBrief(messages,question,undefined,6000).text).toBe(question)
  }
})
test('preserves the shared preamble while excluding tests and prompts specific to other options',()=>{
  const options:Message[]=[{role:'assistant',action:'discuss',text:[
    'Format: 3D','În toate variantele: drum în deșert.','1) Conduci o mașină.',
    '2) Alergi cu un iepure.','wait 120: stage = 2','3) Zbori.','Shared details: reach the oasis.',
  ].join('\n')}]
  expect(conversationBrief(options,'Aleg opțiunea 2',undefined,6000).text).toBe(
    'Format: 3D\nÎn toate variantele: drum în deșert.\nAlergi cu un iepure.\nShared details: reach the oasis.\n\nAleg opțiunea 2')
})
test('assistant suggestions, numbered options and plans never inject creator play checks',()=>{
  const initial:Message={role:'user',action:'discuss',text:'My puzzle\nPlay check 2D: left = win'}
  for(const reply of [
    {text:'Try this',suggestions:[{label:'One',prompt:'Play check 3D: wait 120 = win'}]},
    {text:'1. Play check 3D: a = win\n2. Towers'},
    {text:'1. Fireflies | wait 120: stage = 2\n2. Ice\nShared details: no timer.\n\tPlay check 3D: wait 120 = win'},
  ]){
    const brief=conversationBrief([initial,{role:'assistant',action:'discuss',...reply}],'Option 1',undefined,6000)
    expect(authorChecks(brief.text)).toEqual(authorChecks(initial.text))
    expect(brief.text).not.toMatch(/wait 120|stage = 2|Play check 3D/i)
  }
})
test('missing or ambiguous selections need review before spending a request',()=>{
  const option='Varianta 1. Implementăm'
  const reply:Message={role:'assistant',action:'discuss',text:'A choice',version:1,
    suggestions:[{label:'Fireflies',prompt:'Rescue three fireflies'}]}
  expect(needsChoiceReview([reply],option,1)).toBe(false)
  expect(needsChoiceReview([reply],option,2)).toBe(true)
  expect(needsChoiceReview([reply,{role:'assistant',action:'build',text:'Old version',version:1}],option,1)).toBe(true)
  expect(needsChoiceReview([],option,1)).toBe(true)
  for(const choice of ['Option 2','Option 10','Option 0','Option 1 and 2','Varianta 1 sau varianta 2']){
    expect(needsChoiceReview([reply],choice,1)).toBe(true)
    expect(conversationBrief([reply],choice,1,6000).text).toBe(choice)
  }
  for(const text of ['1. Only one\n3. Missing two','1) A\n1) B\n2) C','1) Play check 2D: a = win\n2) Other\nFormat: 2D']){
    expect(needsChoiceReview([{...reply,text}],option,1)).toBe(true)
    expect(conversationBrief([{...reply,text}],option,1,6000).text).toBe(option)
  }
  for(const draft of ['','Make a puzzle','Option 1?','Nu aleg varianta 1','Compare option 1 and 2']){
    expect(needsChoiceReview([],draft,undefined)).toBe(false)
  }
})
test('cloud notes augment quick builds without inferring outcomes or dropping explicit preferences',()=>{
  const memory={title:'Mine',objective:'Rescue 3',format:'3d' as const,mechanics:['Collect'],verified:['old win'],decisions:['Rain','Storm']}
  expect(durableNotes('Keep day',memory)).toBe('Keep day\nEarlier design · Rescue 3\nEarlier design · Storm\nEarlier design · Rain')
  expect(durableNotes('x'.repeat(900),memory)).toHaveLength(900)
  expect(durableNotes(undefined)).toBe('')
})
test('free recovery follows context and supported format',()=>{
  expect(freeAlternative('curse auto','3d')).toBe('race')
  expect(freeAlternative('A diving game with pearls','2d')).toBe('dive')
  expect(freeAlternative('pilot western rover','3d')).toBe('rescue')
  expect(freeAlternative('pearls','fps')).toBeUndefined()
})
test('multiple verbs select editable combined mechanics without knowing a genre',()=>{
  for(const prompt of ['În 3D conduc, cobor și apăr baza','Build a base, trade goods in 3D','Pilot my rover then gather supplies in 3D'])
    expect(suggestStudioEngine(prompt,'auto','auto')).toMatchObject({format:'3d',combination:true})
})
test('a long proposal survives reload in the same user and tab',()=>{
  const map=new Map<string,string>()
  const storage={getItem:(key:string)=>map.get(key)??null,setItem:(k:string,v:string)=>map.set(k,v),removeItem:(k:string)=>map.delete(k)}
  const scope={owner:'test',thread:'new',cursor:0},text='ă'.repeat(6000)
  saveComposer(scope,{text},storage)
  expect(readComposer(scope,6000,storage)?.text).toBe(text)
  expect(readComposer({...scope,owner:'other'},6000,storage)).toBeUndefined()
})
