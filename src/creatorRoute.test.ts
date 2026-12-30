import {expect,test} from 'vitest'
import {creatorRoute} from './creatorRoute'

test('signing in returns to the pages a creator starts from',()=>{
  for(const path of ['/studio/new','/studio?kit=1','/campaigns/new','/campaigns/new?kit=race','/my-games?sell=1'])expect(creatorRoute(path),path).toBe(true)
  for(const path of ['/studio/newer','/studio/new?next=https://example.test','//example.test/studio/new','/studio/new/../../admin','/admin'])expect(creatorRoute(path),path).toBe(false)
})
