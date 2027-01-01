import {expect,it} from 'vitest'
import {complexityOf} from './complexity'
import {higher,lower,modelName,nextTier,planComplexity,requestText} from './modelTiers'
import {pinMark} from './pin'

it.each([
  'Pong','Make a snake game','fa-mi un joc simplu cu un șarpe','A basic quiz about planets',
  'A cat jumps over puddles and collects fish','Un joc în care prind mere cu un coș',
  'Flappy bird but with a bee',
])('sends one clear mechanic to the small model: %s',prompt=>expect(complexityOf(prompt)).toBe('simple'))
it.each([
  'A platformer with enemies, three levels and a boss',
  'Un joc de curse 3D cu inamici și upgrade-uri',
  'Tower defense with turrets, waves and a shop',
  'A first-person maze with keys',
])('sends connected mechanics to the middle model: %s',prompt=>expect(complexityOf(prompt)).toBe('medium'))
it.each([
  'A 3D open world RPG with quests, inventory and boss fights',
  'Un RPG cu misiuni, inventar, magazin, niveluri și un boss final',
  'Multiplayer first person shooter with waves of enemies, weapon upgrades and loot',
])('sends many systems to the strongest model: %s',prompt=>expect(complexityOf(prompt)).toBe('complex'))
it('does not count friends who share a tested base',()=>{
  expect(complexityOf('Multiplayer shooter with waves of enemies, weapon upgrades and loot')).toBe('medium')
  expect(complexityOf('Kart racing for two players')).toBe(complexityOf('Kart racing'))
})
it('reads an edit together with the size of the game',()=>{
  expect(complexityOf('Make the player faster',60_000)).toBe('simple')
  expect(complexityOf('schimbă culoarea fundalului',60_000)).toBe('simple')
  expect(complexityOf('Add enemies that patrol',3_000)).toBe('simple')
  expect(complexityOf('Add enemies that patrol',20_000)).toBe('medium')
  expect(complexityOf('Add a shop with upgrades and a boss with its own level',50_000)).toBe('complex')
})
it('lets the plan raise the choice',()=>{
  const step={title:'a',prompt:'b',acceptance:'c',roles:[]}
  expect(planComplexity({steps:[step]})).toBe('simple')
  expect(planComplexity({steps:Array(5).fill(step)})).toBe('medium')
  expect(planComplexity({steps:Array(6).fill(step),mechanics:Array(12).fill({}) as never})).toBe('complex')
  expect(higher('simple','medium')).toBe('medium')
  expect(lower('complex','medium')).toBe('medium')
  expect(nextTier('complex')).toBe('complex')
})
it('measures the whole conversation, also after a question about one thing',()=>{
  const large='Add an inventory, a shop with upgrades and a boss with three phases',said=[{role:'user',text:'What does this do?'+pinMark+'Pointed at “Crate”'},{role:'assistant',text:'It blocks the way.'},{role:'user',text:large}]
  expect(complexityOf(requestText('Apply the changes we just discussed.',said))).toBe(complexityOf(large))
  expect(complexityOf(large)).not.toBe('simple')
})
it('names models for people',()=>{
  expect(modelName('claude-opus-5-6')).toBe('Claude Opus 5.6')
  expect(modelName('claude-haiku-5-5+gpt-5.4-mini')).toBe('Claude Haiku 5.5 + GPT-5.4 mini')
})

it('a short request that a tested base covers does not need a bigger model',()=>{
  for(const prompt of ['Zombie waves in a shopping mall.','Joc cu platforme, cu niveluri și inamici','A 3D race with driving in the snow'])expect([prompt,complexityOf(prompt)]).toEqual([prompt,'simple'])
  for(const prompt of ['A quest with waves of ghosts, a boss and an inventory.','Un joc de simulare cu magazin și misiuni','An RPG with zombie waves'])expect([prompt,complexityOf(prompt)]).not.toEqual([prompt,'simple'])
  expect(complexityOf('Joc cu platforme, cu niveluri și inamici',20_000)).not.toBe('simple')
})
