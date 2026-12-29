import {readFileSync} from 'node:fs'
import {expect,test} from 'vitest'
import {accountAge,missingDetails} from './company'
import {legal} from './texts'
import {keepDays} from '../campaigns/spec'

test('both languages say the same things',()=>{
  for(const page of ['terms','privacy'] as const){
    const en=legal(page,'en'),ro=legal(page,'ro')
    expect(ro.sections.map(s=>[s.text.length,s.list?.length])).toEqual(en.sections.map(s=>[s.text.length,s.list?.length]))
  }
})
test('the numbers match the product',()=>{
  for(const file of ['wrangler.staging.jsonc','wrangler.production.jsonc'])
    expect(readFileSync(file,'utf8')).toContain('"MINIMUM_AGE": "'+accountAge+'"')
  const all=JSON.stringify(['terms','privacy'].flatMap(p=>[legal(p as 'terms','en'),legal(p as 'terms','ro')]))
  expect(all).toContain(keepDays+' days after the contest ends')
  expect(all).toContain('la '+keepDays+' de zile')
  expect(all).toContain('NETMIRROR LLC')
  // Missing company details show as brackets, never as an empty space.
  expect(all.includes('[company name]')).toBe(missingDetails().includes('name'))
})
