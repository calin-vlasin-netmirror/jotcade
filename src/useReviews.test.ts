import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {afterEach,beforeEach,expect,test,vi} from 'vitest'
vi.mock('./deploymentTarget',async original=>({...await original() as object,hosted:true}))
import {builtins,demo,worldGame,type Game} from './catalog'
import {builtin} from './progress'
import {useReviews} from './useReviews'

beforeEach(()=>{
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout','performance']})
  vi.stubGlobal('location',{search:'',hostname:'games.invalid',hash:''})
  vi.stubGlobal('matchMedia',()=>({matches:false}))
})
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals()})

// The elapsed-time check of server/staging/reviewRounds.ts, with one delay for
// the way to the server and one for the way back.
async function finish(game:Game,seconds:number,startDelay:number,finishDelay=100){
  const rate=worldGame(game.config)?30:60,tick=seconds*rate
  const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms))
  let started=0,status=0,finished=0
  vi.stubGlobal('fetch',async(path:string)=>{
    const reply=(code:number,body:object)=>new Response(JSON.stringify(body),{status:code,headers:{'content-type':'application/json'}})
    if(path.endsWith('/start')){
      await sleep(startDelay)
      started=performance.now()
      await sleep(50)
      return reply(200,{ticket:'t'})
    }
    if(path.endsWith('/finish')){
      await sleep(finishDelay)
      finished=performance.now()
      status=finished-started+1000<tick*1000/rate?400:200
      return reply(status,{})
    }
    return reply(404,{})
  })
  let begin:ReturnType<typeof useReviews>['beginReview']
  renderToStaticMarkup(createElement(()=>{begin=useReviews(game,builtin(game.slug)!.release).beginReview;return null}))
  const from=performance.now(),done=begin!(crypto.randomUUID())!
  await vi.advanceTimersByTimeAsync(seconds*1000)
  const result=done({schema:1,config:'',tick,tape:''})
  await vi.runAllTimersAsync()
  await result
  return {status,waited:finished-from-seconds*1000-finishDelay}
}
const world=builtins.find(g=>worldGame(g.config))!

test('a round still counts when its start reached the server late',async()=>{
  expect(await finish(demo,4,2500)).toMatchObject({status:200})
  expect(await finish(world,4,2500)).toMatchObject({status:200})
  // The whole round can end before the start request does.
  expect(await finish(demo,4,6000)).toMatchObject({status:200})
})
test('a round that started on time is sent without waiting',async()=>{
  expect(await finish(demo,4,300)).toEqual({status:200,waited:0})
  expect(await finish(world,4,300)).toEqual({status:200,waited:0})
})
