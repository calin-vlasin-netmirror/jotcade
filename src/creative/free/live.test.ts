import {expect,test} from 'vitest'
import alpine from '../../../docs/examples/alpine-drift.json'
import crystal from '../../../docs/examples/crystal-switchboard.json'
import generated from '../../../server/fixtures/generated-slalom.json'
import edited from '../../../server/fixtures/edited-board.json'
import {checkProject} from '../project'
import type {CreativeProject} from '../types'
import {encode} from '../tape'
import {createFree,packFree} from './game'

// These private Studio exports were created with OpenAI on staging.
// All the playthroughs below are offline and use ordinary controls.
test.each([generated,alpine])('Alpine Drift rewards accurate turns and verifies a loss for missed gates',project=>{
  expect(checkProject(project)).toEqual([])
  const play=(steer:(step:number)=>number)=>{
    const game=createFree(project as CreativeProject)
    let tape=''
    for(let k=0;k<300&&game.state.status==='running';k++){
      const bits=packFree(4|steer(k))
      game.step(bits)
      tape+=encode(bits)
      if(k%12===0)expect(game.frame().commands.some(c=>c.op==='camera')).toBe(true)
    }
    expect(createFree(project as CreativeProject,tape).state).toEqual(game.state)
    return game.state
  }
  expect(play(()=>0)).toMatchObject({status:'won',score:500})
  expect(play(k=>k>=45&&k<58||k>=110&&k<123?1:k>=75&&k<101?2:0)).toMatchObject({status:'won',score:700})
  expect(play(()=>1)).toMatchObject({status:'lost',score:0})
})

test.each([edited,crystal])('Crystal Switchboard resets, responds to taps and awards 1000 for two moves',project=>{
  const p=project as CreativeProject
  expect(checkProject(p)).toEqual([])
  const game=createFree(p)
  let tape=''
  const step=(bits:number)=>{game.step(bits);tape+=encode(bits)}
  step(packFree(128,390,285))
  step(packFree(0))
  step(packFree(16))
  step(packFree(128,268,163))
  step(packFree(0))
  expect(game.state.status).toBe('running')
  step(packFree(128,512,407))
  expect(game.state).toMatchObject({status:'won',score:1000})
  expect(createFree(p,tape).state).toEqual(game.state)
})

test('the import checks each grid edge and waits for a player to start the race',()=>{
  const slalom=createFree(alpine as CreativeProject)
  for(let k=0;k<500;k++)slalom.step()
  expect(slalom.state).toMatchObject({status:'running',score:0})
  for(let index=0;index<9;index++){
    const g=createFree(crystal as CreativeProject)
    const cells=()=>{
      const {rows}=g.snapshot()
      const [id]=(rows[0] as Record<string,[number]>).board
      return rows[id] as number[]
    }
    const before=cells(),x=index%3,y=Math.floor(index/3)
    g.step(packFree(128,268+x*122,163+y*122))
    expect(cells()).toEqual(before.map((v,j)=>Math.abs(j%3-x)+Math.abs(Math.floor(j/3)-y)<=1?1-v:v))
  }
})
