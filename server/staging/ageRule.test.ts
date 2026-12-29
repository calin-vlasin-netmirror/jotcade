import {expect,test} from 'vitest'
import {minimumAge,oldEnough,refuseAge} from './ageRule'

const now=Date.UTC(2026,11,29,12)
test('the birthday itself counts, also for people born on 29 February',()=>{
  expect(oldEnough('2010-12-29',16,now)).toBe(true)
  expect(oldEnough('2010-12-30',16,now)).toBe(false)
  expect(oldEnough('2012-02-29',16,Date.UTC(2028,1,28))).toBe(false)
  expect(oldEnough('2012-02-29',16,Date.UTC(2028,1,29))).toBe(true)
  expect(oldEnough('2012-02-29',18,Date.UTC(2030,2,1))).toBe(true)
  for(const bad of [undefined,'','2010-2-3','2011-02-29','2027-01-01','1850-01-01','29.12.2010',20101229])expect(oldEnough(bad,16,now)).toBeNull()
})
test('a refused person cannot try another date the same day, and no rule means no question',async()=>{
  const env={MINIMUM_AGE:'16'}
  expect(minimumAge(env)).toBe(16)
  for(const bad of [undefined,'','0','12','19','16.5'])expect(minimumAge({MINIMUM_AGE:bad})).toBe(0)
  expect(refuseAge({},undefined,null,now)).toBeUndefined()
  expect(refuseAge(env,'2000-01-01',null,now)).toBeUndefined()
  expect(refuseAge(env,undefined,null,now)!.status).toBe(400)
  const refused=refuseAge(env,'2015-01-01',null,now)!
  expect(refused.status).toBe(403)
  expect(await refused.json()).toMatchObject({age:16,error:expect.stringContaining('at least 16')})
  const cookie=refused.headers.get('set-cookie')!
  expect(cookie).toContain('Max-Age=86400')
  expect(refuseAge(env,'2000-01-01','other=2; '+cookie.split(';')[0],now)!.status).toBe(403)
})
