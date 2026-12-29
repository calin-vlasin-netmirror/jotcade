import {describe,expect,it} from 'vitest'
import type {CreativeProject} from '../src/creative/types'
import {freePlayCheck,playFree} from './freePlayer'

const game=(init:string,update:string,draw="clear('#112233');circle(s.x,270,20,'#ffcc00');"):CreativeProject=>({
  version:1,title:'Test',objective:'Goal',memory:'',scenes:[],format:'2d',
  scripts:[{id:'init',source:init},{id:'update',source:update},{id:'draw',source:draw}]})
const walk='if(i.right)s.x+=4;if(i.left)s.x-=4;s.x=clamp(s.x,20,900);'

describe('the automatic player',()=>{
  it('finds a victory that needs a key and a door, and repeats it from the start',()=>{
    const r=playFree(game('s.x=300;s.key=0;',walk+'if(s.x<60&&!s.key){s.key=1;score(10);}if(s.key&&s.x>860)win();'))
    expect(r).toMatchObject({verdict:'clean',won:{score:10}})
    expect(r.won!.tick).toBeGreaterThan(200)
    expect(freePlayCheck(r)).toMatchObject({status:'matched',requirement:'Automatic player',evidence:expect.stringContaining('Won from the start in')})
  })
  it('gives the same answer every time',()=>{
    const maze=game('s.x=300;s.t=0;',walk+'s.t+=1;if(s.x>700&&i.pressA)win();if(s.t>900)lose();')
    expect(playFree(maze)).toEqual(playFree(maze))
  })
  it('proves a crash that a short check misses',()=>{
    const r=playFree(game('s.x=300;',walk+"if(s.x>560)score('oops');if(s.x>890)win();"))
    expect(r).toMatchObject({verdict:'defect'});expect(r.issue).toContain('The game stops');expect(r.issue).toContain('score(number)')
  })
  it('proves that the controls do nothing',()=>{
    expect(playFree(game('s.x=300;','s.x+=0.5;if(s.x>800)lose();if(i.left&&s.x<0)win();'))).toMatchObject({verdict:'defect',issue:expect.stringContaining('No control changes')})
  })
  it('never calls a hard, a trivial or an unattended game a defect',()=>{
    const hard=playFree(game('s.x=300;s.n=0;',walk+'if(s.x===304&&i.pressA&&i.up&&tick%97===13)s.n+=1;if(s.n>40)win();'))
    expect(hard).toMatchObject({verdict:'unsure'});expect(hard.issue).toBeUndefined()
    expect(freePlayCheck(hard)).toMatchObject({status:'unverified',evidence:expect.stringContaining('did not reach the victory')})
    expect(playFree(game('s.x=300;','if(i.pressA){s.x=500;win();}')).verdict).toBe('unsure')
    expect(playFree(game('s.x=300;',walk+'if(tick>300)win();')).verdict).toBe('unsure')
  })
  it('names what makes a running game pointless',()=>{
    expect(playFree(game('s.x=300;',walk+'if(tick>300)win();'))).toMatchObject({idle:true,flaw:expect.stringContaining('without touching the controls')})
    expect(playFree(game('s.x=300;',walk+'if(s.x>340)win();')).flaw).toMatch(/^Right alone wins the game after 0\.\d s/)
    const doomed=playFree(game('s.x=300;s.y=100;',walk+'s.y+=12;if(s.y>540)lose();if(s.x>800)win();',"clear('#112233');circle(s.x,s.y,20,'#ffcc00');"))
    expect(doomed).toMatchObject({verdict:'unsure',flaw:expect.stringContaining('whatever the player does')})
    expect(doomed.issue).toBeUndefined()
    expect(freePlayCheck(doomed)).toMatchObject({status:'unverified',evidence:expect.stringContaining('found a problem')})
  })
  it('sees nothing wrong with a short game that a player survives',()=>{
    const r=playFree(game('s.x=300;s.t=0;',walk+'s.t+=1;if(i.right)s.t=0;if(s.t>40)lose();if(s.x>880&&i.pressA&&i.up)win();'))
    expect(r.lost).toBeDefined();expect(r.flaw).toBeUndefined()
  })
  it('plays an endless game for the score',()=>{
    const r=playFree(game('s.x=300;s.g=700;',walk+'if(abs(s.x-s.g)<12){score(score()+1);s.g=100+rand()*700;}if(tick>1200)lose();'))
    expect(r).toMatchObject({verdict:'clean',endless:true});expect(r.best).toBeGreaterThan(0)
    expect(freePlayCheck(r).evidence).toContain('Played for the score')
  })
  it('stays inside its budget',()=>{
    const r=playFree(game('s.x=300;s.n=0;',walk+'if(s.x<0)win();'),3000)
    expect(r.ticks+r.runs*40).toBeLessThan(3200)
  })
})
