import {expect,test} from 'vitest'
import {homeBuild} from './studioHandoff'
import {requestsResearch} from './studioIdeas'

test.each([
  'Make a spider game. Use silk to climb the web and catch flies','Look up at the sky and dodge meteors',
  'Look up and dodge meteors','Make a strategy game where players research the wheel, then bronze',
  'Gather wood, research the wheel and build a mill','Gather wood and research the wheel','Use an online leaderboard',
  'Build a lab game where you research the virus','Research lab escape with three doors',
  'Scientists research a virus, then play online with friends','A spider must find flies stuck on the web','Use the web to catch flies',
  'Check the mailbox, then play online with a friend','Find online rivals and race them','Vezi harta și joacă online cu prietenii',
  'Caută comori și joacă online cu prietenii',
])('a game description never turns on the billable search: %s',text=>{
  expect(requestsResearch(text)).toBe(false)
  expect(homeBuild(text)).toBeDefined()
})
test.each([
  'Caută pe internet mecanici de platformer','search the web for ideas','Look up game loops','browse the web','research platform games',
  'Check online for ideas','Find platformer ideas online','Uită-te pe net după idei','Vezi pe net cum se fac nivelurile',
  'Use the web to find examples of level design','Folosește Google pentru idei','Find examples of boss fights on the web',
  'Look for inspiration on the internet','Use Google to find references','Research how wall jumps work',
  'Please research the history of pinball','Make a pinball game. Research the history of pinball first','Make a pinball game and research how tilt works',
])('an explicit request still searches: %s',text=>expect(requestsResearch(text)).toBe(true))
