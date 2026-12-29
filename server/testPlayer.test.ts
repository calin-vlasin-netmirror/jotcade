import {describe,expect,it,vi} from 'vitest'
import type {CreativeProject} from '../src/creative/types'
import {freePlayCheck,playFree} from './freePlayer'
import {PreviewError} from './providerErrors'
import {drive,improvedBy,playToTheEnd,testPlayerRequest,type Answer} from './testPlayer'

const game=(init:string,update:string,draw="clear('#112233');circle(s.x,270,20,'#ffcc00');"):CreativeProject=>({
  version:1,title:'Test',objective:'Reach the stars in order',memory:'',scenes:[],format:'2d',
  scripts:[{id:'init',source:init},{id:'update',source:update},{id:'draw',source:draw}]})
// Four targets in turn, each with a press in a narrow place. Too long for luck.
const stars=game('s.x=300;s.n=0;s.goal=[840,60,700,130];s.wrong=0;',
  'if(i.right)s.x+=4;if(i.left)s.x-=4;s.x=clamp(s.x,20,900);if(i.pressA){if(abs(s.x-s.goal[s.n])<5){s.n+=1;if(s.n===4)win();}else{s.n=0;s.wrong+=1;if(s.wrong>400)lose();}}')
const winner=['const g=s.goal[s.n];','if(s.x<g-3)botHold("right");','if(s.x>g+3)botHold("left");','if(abs(s.x-g)<=3)botTap("a")']
const loser=['if(s.x<880)botHold("right");else botTap("a")']
const reply=(answer:Answer)=>({win:[],lose:[],cannotWin:'',cannotLose:'',...answer})

describe('the written test player',()=>{
  it('wins and loses a game that luck does not, and proves both on the untouched game',async()=>{
    expect(playFree(stars).won).toBeUndefined()
    const before=structuredClone(stars)
    const ask=vi.fn(async()=>reply({win:winner,lose:loser}))
    const report=await playToTheEnd(stars,ask)
    expect(ask).toHaveBeenCalledOnce()
    expect(report).toMatchObject({verdict:'clean',won:{tick:expect.any(Number)},lost:{tick:expect.any(Number)}})
    expect(report.flaw).toBeUndefined()
    expect(freePlayCheck(report)).toMatchObject({status:'matched',evidence:expect.stringMatching(/Won from the start in .* Losing is possible too/)})
    expect(stars).toEqual(before)
  })
  it('shows a failed player what happened and asks once more',async()=>{
    const answers=[reply({win:['botHold("righ'],lose:loser}),reply({win:winner})]
    const bodies:string[]=[]
    const report=await playToTheEnd(stars,async body=>{bodies.push(body);return answers[bodies.length-1]})
    expect(report.won).toBeDefined()
    const second=JSON.parse(JSON.parse(bodies[1]).input)
    expect(second.results[0]).toContain('win: the player does not run.')
    expect(second.yourLastPlayer.win).toEqual(['botHold("righ'])
    // The defeat is proven, so nobody asks for it again.
    expect(JSON.parse(bodies[1]).text.format.schema.required).toEqual(['win','cannotWin'])
  })
  it('cannot change the game or claim a victory it did not play',async()=>{
    const cheats=[['win();'],['s.n=3;botTap("a")'],['s.goal=[300,300,300,300];botTap("a")'],['s.goal.push(1)']]
    for(const win of cheats){
      const report=await playToTheEnd(stars,async()=>reply({win}),{tries:1})
      expect(report.won).toBeUndefined();expect(report.verdict).toBe('unsure')
    }
  })
  it('presses again and again with a tap, and points at a place',()=>{
    const click=game('s.x=300;s.n=0;','if(i.tap&&hypot(i.x-700,i.y-120)<30)s.n+=1;if(s.n>=12)win();s.x+=0;')
    const run=drive(click,['botPoint(700,120);botTap("click")'])
    expect(run).toMatchObject({status:'won'});expect(run.tick).toBeGreaterThan(22)
    // All four directions at once would be a typed letter.
    expect(drive(stars,['botHold("left right up down")']).inputs.every(bits=>(bits&15)!==15)).toBe(true)
  })
  it('proves a crash that only a good player reaches',async()=>{
    const trap={...stars,scripts:stars.scripts.map(f=>f.id==='update'?{...f,source:f.source.replace('s.n+=1;',"s.n+=1;if(s.n===3)score('oops');")}:f)}
    expect(playFree(trap).verdict).toBe('unsure')
    const report=await playToTheEnd(trap,async()=>reply({win:winner,lose:loser}))
    expect(report).toMatchObject({verdict:'defect',issue:expect.stringMatching(/^The game stops after \d+ s of play\. .*score\(number\)/)})
    expect(report.flaw).toBeUndefined()
  })
  it('believes that a game cannot be won only after two players failed',async()=>{
    const wall=game('s.x=300;','if(i.right)s.x+=4;if(i.left)s.x-=4;s.x=clamp(s.x,20,600);if(s.x>700)win();if(i.b&&s.x<30)lose();')
    const why='update clamps s.x to 600, but win needs 700.'
    const ask=vi.fn(async()=>reply({win:['botHold("right")'],lose:['botHold("left b")'],cannotWin:why}))
    const report=await playToTheEnd(wall,ask)
    expect(ask).toHaveBeenCalledTimes(2)
    expect(report).toMatchObject({claim:'win',verdict:'unsure',flaw:expect.stringContaining(why)})
    const once=await playToTheEnd(wall,async()=>reply({cannotWin:why}),{tries:1})
    expect(once.claim).toBe('win')
    const changed=await playToTheEnd(stars,async()=>reply({win:winner,cannotWin:why}))
    expect(changed.flaw).toBeUndefined()
  })
  it('keeps the free result when the model cannot be reached, and passes other errors on',async()=>{
    const free=await playToTheEnd(stars)
    expect(free).toEqual(playFree(stars))
    expect(await playToTheEnd(stars,async()=>{throw new PreviewError(429,'Busy.','rate')})).toEqual(free)
    expect(await playToTheEnd(stars,async()=>undefined)).toEqual(free)
    await expect(playToTheEnd(stars,async()=>{throw Error('bug')})).rejects.toThrow('bug')
  })
  it('asks nothing about a game that luck already won and lost, or that has a proven defect',async()=>{
    const ask=vi.fn(async()=>reply({}))
    await playToTheEnd(game('s.x=300;s.t=0;','if(i.right)s.x+=4;if(s.x>700)win();s.t+=1;if(s.t>400)lose();'),ask)
    await playToTheEnd(game('s.x=300;',"if(i.right)s.x+=4;if(s.x>560)score('oops');if(s.x>890)win();"),ask)
    await playToTheEnd(game('s.x=300;','if(i.right)s.x+=4;if(tick>300)win();'),ask)
    expect(ask).not.toHaveBeenCalled()
  })
  it('respects a wish for a victory with one press, but not a victory without a player',async()=>{
    const quick=game('s.x=300;','if(i.pressA){s.x=500;win();}')
    expect((await playToTheEnd(quick)).flaw).toBeDefined()
    expect((await playToTheEnd(quick,undefined,{quickWin:true})).flaw).toBeUndefined()
    expect((await playToTheEnd(game('s.x=300;','if(i.right)s.x+=4;if(tick>300)win();'),undefined,{quickWin:true})).flaw).toBeDefined()
  })
  it('sends the rules without the drawing, for the smallest model',()=>{
    const body=JSON.parse(testPlayerRequest(stars,['win','lose'],'never won'))
    expect(body).toMatchObject({helper:true,spare:true})
    const input=JSON.parse(body.input)
    expect(input.files.map((f:{id:string})=>f.id)).toEqual(['init','update'])
    expect(input.controls).toBe('left right a')
    expect(body.text.format.schema.required).toEqual(['win','cannotWin','lose','cannotLose'])
  })
  it('accepts a repair only when it plays better',()=>{
    const base={verdict:'unsure' as const,best:0,stages:1,ticks:1,runs:1},won={tick:90,score:1},lost={tick:80}
    const claimed={...base,flaw:'x',claim:'win' as const}
    expect(improvedBy({...base,won},claimed)).toBe(true)
    expect(improvedBy(base,claimed)).toBe(false)
    expect(improvedBy({...base,won,flaw:'y'},claimed)).toBe(false)
    expect(improvedBy(base,{...base,flaw:'x'})).toBe(true)
    // A repair of the defeat must not cost the victory.
    expect(improvedBy({...base,lost},{...base,won,flaw:'x',claim:'lose'})).toBe(false)
    expect(improvedBy({...base,lost,won},{...base,won,flaw:'x',claim:'lose'})).toBe(true)
  })
})
