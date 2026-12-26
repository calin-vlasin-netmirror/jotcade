import {test,expect} from 'vitest'
import {gameBundle,publicFiles} from './exportBundle'
import {scoreLink,target} from './Challenge'
import {compareOpenings} from './optimization'
import {keys} from './playController'
import {demo,type Game} from './catalog'
import {zipSync,strToU8,unzipSync,strFromU8} from 'fflate'

test('challenge links expire on the next release and ignore arbitrary input',()=>{
  const u=new URL(scoreLink('https://games.invalid/play/test',105,4))
  expect(target(u.search,4)).toBe(105)
  expect(target(u.search,5)).toBeNull()
  for(const score of ['1e8','Infinity','abc','-','1.2','999999999999'])expect(target('?beat='+score+'&v=4',4)).toBeUndefined()
  expect(scoreLink('url',undefined)).toBe('url')
})
test('portable bundles allow only playable single-player public data',async()=>{
  const release={number:7,engine:2,schema:1,compatibility:'hash',gameId:'internal-id'}
  const game={...demo,release,creator:'example',prompt:'private data',support:{provider:'ko-fi',handle:'demo'}} as Game
  const bundle=await gameBundle(game,async()=>new Response(new Uint8Array(zipSync({'index.html':strToU8('<html>')}))))
  const files=unzipSync(bundle)
  const raw=strFromU8(files['web/game.json'])
  expect(raw).not.toMatch(/prompt|support|internal-id|private data|creator/)
  expect(JSON.parse(raw).release.number).toBe(7)
  expect(strFromU8(files['web/offline.js'])).toContain('sdk.js')
  expect(strFromU8(files['desktop.cjs'])).toContain('sandbox:true')
  expect(JSON.parse(strFromU8(files['capacitor.config.json'])).webDir).toBe('web')
  expect(()=>publicFiles({...game,slug:'u/private'})).toThrow()
  expect(()=>publicFiles({...game,config:{kind:'world',arena:{}}} as Game)).toThrow()
  await expect(gameBundle(game,async()=>new Response(new Uint8Array(zipSync({'index.html':strToU8(''), '../oops':strToU8('')}))))).rejects.toThrow()
})
test('opening experiment compares only randomized cohorts on all devices',()=>{
  const base={starts:4,verified:3,wins:1,release:1,seconds:5,device:'touch'}
  expect(compareOpenings([{...base,arm:'A'},{...base,arm:'A',device:'desktop',wins:2},{...base,arm:'hint'}]))
    .toEqual([{arm:'A',n:8,wins:3,percent:38},{arm:'B',n:0,wins:0,percent:null}])
})
test('standard pad bridges FPS aim separately from motion and handles disconnects',()=>{
  const pad={x:-1,y:0,turn:.8,look:0,fire:true,jump:false,buttons:[],use:false,reload:true,bits:1,start:false}
  expect([...keys(pad,true)]).toEqual(['KeyA','ArrowRight','KeyR','KeyF'])
  expect([...keys({...pad,jump:true,fire:false},false)]).toEqual(['KeyA','Space'])
  expect(keys(undefined,true).size).toBe(0)
})
