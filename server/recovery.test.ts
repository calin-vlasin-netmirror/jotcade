import {test,expect,vi} from 'vitest'
import type {DurableObjectState,R2Bucket} from '@cloudflare/workers-types'
import {reviewCheckpoint,restoreOffline} from './recovery'
const store='jotcade-staging-v1',at=Date.now()-86400000
function setup(){
  const point={store,object:'id1',at,bookmark:'fixture'}
  const abort=vi.fn(),restore=vi.fn(async()=> 'undo'),put=vi.fn(async()=>({ok:true}) as unknown)
  const state={id:{name:store,toString:()=>point.object},storage:{
    getCurrentBookmark:async()=> 'before',onNextSessionRestoreBookmark:restore},abort} as unknown as DurableObjectState
  const bucket={get:async()=>({json:async()=>point}),put} as unknown as R2Bucket
  return {point,state,bucket,abort,restore,put}
}
test('restore drill validates the store, timestamp, marker and operator approval first',async()=>{
  const {state,bucket,point,restore}=setup()
  await expect(reviewCheckpoint(state,bucket,'jotcade-production-v1',at)).rejects.toThrow('mismatched')
  await expect(reviewCheckpoint(state,bucket,store,at+10000)).rejects.toThrow('mismatched')
  await expect(reviewCheckpoint(state,bucket,store,at,at+29*86400000)).rejects.toThrow('Invalid')
  await expect(restoreOffline(state,bucket,point,'RESTORE')).rejects.toThrow('authorization')
  expect(restore).not.toHaveBeenCalled()
})
test('a failed safety write prevents rollback, a confirmed drill records both recovery markers',async()=>{
  const {state,bucket,point,restore,abort,put}=setup()
  const confirmation='RESTORE '+store+' '+at
  put.mockResolvedValueOnce(null)
  await expect(restoreOffline(state,bucket,point,confirmation)).rejects.toThrow('already exists')
  expect(restore).not.toHaveBeenCalled()
  await restoreOffline(state,bucket,point,confirmation)
  expect(restore).toHaveBeenCalledWith('fixture')
  expect(put).toHaveBeenCalledTimes(3)
  expect(abort).toHaveBeenCalledOnce()
  expect(put.mock.invocationCallOrder.at(-1)!).toBeLessThan(abort.mock.invocationCallOrder[0])
})
