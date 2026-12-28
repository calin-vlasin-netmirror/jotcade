import {expect,test,vi} from 'vitest'
import type {CreativeProject} from '../../src/creative/types'
import type {PlaytestReport} from '../../src/creative/playtest'
import {isGameDesign} from '../../src/director/types'
import {concerns,readReview,reviewRequest} from '../creativeReview'
import {probeCreative} from '../creativeProbe'
import {creatorConstraints,creatorGoal,reviewChecklist} from './acceptance'
import {designGame} from './design'
import {checkProofs} from './proofs'

const design={
  result:'design',format:'2d',hazardGoal:'none',title:'Game',concept:'Play the requested challenge',
  controls:'Right',goal:'Reach the objective',audio:'None',art:'Flat',constraints:['Add music'],
  roles:[{role:'gameplay',brief:'Implement'},{role:'qa',brief:'Test'}],
  steps:[{title:'Start',prompt:'Build the game',acceptance:'The controls work',check:'controls',proofs:[],roles:['gameplay','qa']}],
}
async function plan(prompt:string,outcome:string,inferredPlan=true){
  const mechanics=inferredPlan?[{quote:prompt,rule:'Move right',control:'right',effect:'increase',field:'s.x'}]:undefined
  const send=vi.fn<typeof fetch>().mockResolvedValue(Response.json({
    status:'completed',usage:{input_tokens:110,output_tokens:80},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({...design,outcome,mechanics})}]}],
  }))
  const result=await designGame({prompt,inferredPlan},'test',send,vi.fn())
  expect(isGameDesign(result)).toBe(true)
  expect(result).not.toHaveProperty('outcome')
  return result
}

test.each([
  ['Am cinci încercări să lovesc de două ori ținta.',
    'if(i.right)s.x++; if(s.x>5)s.x=0; if(s.x===7)win();'],
  ['Fit all the pieces into the suitcase without overlapping.',
    'if(i.right)s.x++; if(s.x<0)win();'],
])('a finite objective needs a causal victory, even without a literal win keyword in %s',async(prompt,update)=>{
  const result=await plan(prompt,'finite')
  expect(result.steps[0].check).toBe('win')
  const game:CreativeProject={version:1,title:'Game',objective:prompt,format:'2d',scenes:[],memory:'',scripts:[
    {id:'init',source:'s.x=0;'},{id:'update',source:update},{id:'draw',source:"circle(200+s.x,160,20,'red');"},
  ]}
  const report:PlaytestReport={status:'passed',won:true,repaired:false,checks:[],runs:0,ticks:0}
  expect(checkProofs(game,result,0,report,[],['right 15']).failures.join(' ')).toContain('No route demonstrated won')
})

test.each([
  ['Câștig când adun trei frunze.','openEnded','win'],
  ['Trouve les trois clés pour gagner.','passive','win'],
  ['Endless runner with no win condition.','finite','controls'],
  ['自由に砂遊びができる箱庭。','openEnded','controls'],
  ['A non-interactive show.','finite','play'],
  ['Observe les vagues en silence.','passive','play'],
  ['A game.','presentation','win'],
])('uses creator intent for %s',async(prompt,outcome,expected)=>{
  expect((await plan(prompt,outcome)).steps[0].check).toBe(expected)
})
test('preserves explicit checks, approved steps and their constraints',async()=>{
  expect(creatorGoal('Runner\nPlay check 2D: a;b = win','controls')).toBe('win')
  const approved=await plan('Play a game and reach the exit.','finite',false)
  expect(approved.steps).toEqual(design.steps)
  expect(approved.constraints).toEqual(design.constraints)
})

const verdict=(covers:number[],status='matched',goal='win')=>readReview({
  goal,checks:[{requirement:'Complete the target',evidence:'The counter reached five.',status,covers}],tests:[],problems:[],
})
test('a finite chase can verify a controls edit only with both the actual boost and a winning replay',()=>{
  const scope={prompt:'Boost on Space.',goal:'controls' as const}
  const behavior={boost:{status:'measured' as const,evidence:'Increased gap'},winningRoute:'a;wait 30'}
  expect(concerns(verdict([1]),scope,behavior)).toEqual([])
  expect(concerns(verdict([1]),scope,{boost:behavior.boost})).toHaveLength(1)
  expect(concerns(verdict([1]),scope,{winningRoute:behavior.winningRoute})).toHaveLength(1)
  expect(concerns(verdict([1],'missing'),scope,behavior)).toHaveLength(1)
  expect(concerns(verdict([1],'unverified'),scope,behavior)).toHaveLength(1)
  expect(concerns(verdict([1],'matched','controls'),{...scope,goal:'win'},behavior)).toHaveLength(1)
})
test('requires independent coverage of a deadline even if the planner omitted it',()=>{
  const prompt='Găsește cinci obiecte. Termină înainte de închiderea pieței.'
  const scope={prompt,goal:'win' as const}
  expect(creatorConstraints(prompt,['cinci obiecte','cinci obiecte','no timer'])).toEqual(['cinci obiecte'])
  expect(concerns(verdict([1]),scope)).toContainEqual(expect.stringContaining('every part'))
  expect(concerns(verdict([1,1]),scope)).toHaveLength(1)
  expect(concerns(verdict([1,2],'unverified'),scope)).toContainEqual(expect.stringContaining('Unverified'))
  expect(concerns(verdict([1,2],'matched','controls'),scope)).toContainEqual(expect.stringContaining('goal'))
  expect(concerns(verdict([1,2]),scope)).toEqual([])
  expect(concerns(verdict([1]),{...scope,deferred:['Closing time']})).toEqual([])
  expect(concerns(verdict([1],'unverified'))).toEqual([])
  expect(()=>verdict([0])).toThrow()
})

test('source groups retain every exclusion and exact value even in long prompts',()=>{
  const prompt=Array.from({length:35},(_,n)=>'No more than '+n+'.5 seconds.').join('\n')
  const quotes=reviewChecklist(prompt)
  expect(quotes).toHaveLength(12)
  expect(quotes.join('\n')).toBe(prompt)
  expect(reviewChecklist('走って。飛ぶ！')).toEqual(['走って。','飛ぶ！'])
})

test('review sees the actual fixed vessel and treats cosmetic changes as insufficient',()=>{
  const prompt='Drag the clay to change the profile. Match the full silhouette to win.'
  const scope={prompt,goal:'win' as const}
  const game:CreativeProject={version:1,title:'Pottery',objective:prompt,format:'3d',scenes:[],memory:'',scripts:[
    {id:'init',source:'s.shape=0;'},{id:'update',source:'if(i.tap)s.shape++; if(s.shape===2)win();'},
    {id:'draw',source:"camera(0,5,9,0,0,0);box(0,0,0,1,2,1,'red');"},
  ]}
  const probe=probeCreative(game,prompt)
  const request=reviewRequest({intent:prompt,creatorScope:scope,history:[]},game,probe,[],100000)
  const body=JSON.parse(request.body),input=JSON.parse(body.input)
  expect(input.checklist.map((s:{quote:string})=>s.quote)).toEqual(reviewChecklist(prompt))
  expect(input).not.toHaveProperty('goal')
  expect(body.text.format.schema.required).toContain('goal')
  expect(body.instructions).toContain('cosmetic choices')
  expect(body.instructions).toContain('pre-solved')
  expect(JSON.stringify(input.candidate)).toContain('box(0,0,0,1,2,1')
  const review=readReview({goal:'win',checks:[{covers:[1,2],requirement:'Shape changes',status:'missing',
    evidence:'Taps increment a counter but the vessel stays fixed.'}],problems:[],tests:[]})
  expect(concerns(review,scope)[0]).toContain('vessel stays fixed')
})
