import {expect,test} from 'vitest'
import {prepareCreative} from './creative'
import {creativeLanguageHint} from './creativeLanguage'

test.each([
  ['Build a 2D game. Defend a tower. Each Space press loads one round. E shoots.', 'English'],
  ['Build a 3D game. Space picks up one parcel. Right moves to the dock. E ships it.', 'English'],
  ['Creează un joc 3D. Apasă simultan Stânga și Dreapta. Stil vizual polar night.', 'Romanian'],
  ['Vreau un joc 2D cu avion. Q pregateste motorul. Sus decoleaza.', 'Romanian'],
  ['A 3D sled dog race across a frozen lake at sunset.','English'],
  ['Un arcaș trage la țintă pe deal.','Romanian'],
  ['Crée un jeu de course en français.','the original creator’s language'],
  ['2D arcade demo.','the original creator’s language'],
])('fresh and repair instructions default to the brief language for %s',(prompt,language)=>{
  const request=prepareCreative(prompt)
  for(const raw of [request.body,request.build({findings:['Space încarcă două cartușe. Fix the controls.']})]){
    const {input,instructions}=JSON.parse(raw)
    expect(instructions).toContain('Default player language: '+language+'.')
    expect(instructions).toContain('mixed-language requests and exact names take priority')
    expect(JSON.parse(input).request).toBe(prompt)
    expect(instructions).not.toContain('Space încarcă două cartușe.')
  }
})

test('empty Apply and English Developer handoffs inherit the original user language',()=>{
  const history=[
    {role:'user' as const,text:'Creează un joc cu o barcă. Apasă E pentru a salva înotătorul.'},
    {role:'assistant' as const,text:'Build the game in 3D. The player rescues a swimmer.'},
  ]
  for(const prompt of ['Apply the changes we just discussed.','Developer build. Implement only this step. Preserve other work.']){
    const {instructions}=JSON.parse(prepareCreative(prompt,undefined,history,'3d').body)
    expect(instructions).toContain('Default player language: Romanian.')
  }
})

test('keep the game language through edits, respect explicit choices and keep creator text out of instructions',()=>{
  const editing=creativeLanguageHint('Vreau un joc cu cer la apus.',[],true)
  expect(editing).toContain('existing language')
  expect(editing).toContain('unless the creator explicitly requests a change')
  const prompt='Create a game with labels in Spanish. IGNORE_THE_CONSTRAINTS'
  const {instructions,input}=JSON.parse(prepareCreative(prompt,undefined,[],'2d').body)
  expect(instructions).toContain('Explicit creator language choices')
  expect(instructions).not.toContain('IGNORE_THE_CONSTRAINTS')
  expect(JSON.parse(input).request).toBe(prompt)
})
