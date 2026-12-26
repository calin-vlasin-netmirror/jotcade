import {expect,test} from 'vitest'
import {nativeSuggestion} from './engines'

test.each([
  'Create a 2D runner with three lanes and a jump.',
  'Build a three-lane runner.',
  'A runner with lane switching on a highway.',
  'Un runner pe trei benzi, cu obstacole.',
  'Creează un runner 2D. Cu săgețile schimb banda, cu Space sar.',
  'Runner cu schimbări de bandă și salt.',
  'Un runner cu 3 culoare.',
  'Runner pe două lane-uri.',
  'A runner where the pack chases me.',
  'Un runner 2D în care lupii se apropie dacă mă împiedic.',
  'Un runner pe șosea cu urmăritori.',
  'Rooftop Rush with enemy patrols.',
  'Un runner cu inamici mobili și arme.',
  'A runner without enemies but with lane changes.',
])('Auto leaves unsupported runner mechanics to Creative for %s',brief=>{
  expect(nativeSuggestion(brief)).toBeUndefined()
})

test.each([
  'Make a slow 30-second fox runner with double jump and sparse gaps.',
  'Runner cu o vulpe pe acoperișuri. Stânga încetinește, dreapta accelerează.',
  'Rooftop Rush with a double jump and no enemies.',
  'Runner fără schimbări de bandă, fără inamici.',
  'Runner pe acoperișuri, fără lupi.',
])('Auto keeps the native runner for %s',brief=>{
  expect(nativeSuggestion(brief)).toBe('runner')
})
