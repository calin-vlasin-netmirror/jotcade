import {expect,test} from 'vitest'
import {creatorRoute} from '../creatorRoute'
import {safeReturn} from '../../server/staging/providers'
import {datesLine,rulesTemplate,staleDates,withDates} from './rules'
import {startingSettings} from './spec'
import {spoken} from './words'

const id='0f8fad5b-d9cb-469f-a165-70867728950e'
test('signing in with Google returns a creator to the page they came from, and only there',()=>{
  for(const path of ['/campaigns/mine','/campaigns/new','/campaigns/new?kit=quiz','/campaigns/new?format=catch','/campaigns/new?licence='+id,'/campaigns/'+id,
    '/studio?kit=1','/my-games?product='+id,'/my-games?sell=1']){
    expect(creatorRoute(path),path).toBe(true)
    expect(safeReturn(path,true),path).toBe(path)
    // Player accounts have no creator pages.
    expect(safeReturn(path,false),path).toBe('/dashboard')
  }
  for(const path of ['//evil.example','/campaigns/new?kit=quiz&next=//evil.example','/campaigns/new?licence=x','/studio?kit=2','/my-games?sell=1#x','/my-games?product='+id+'0','/campaigns/../admin',
    '/campaigns/mine\n/x','https://evil.example/campaigns/mine'])expect(safeReturn(path,true),path).toBe('/')
})

test('the dates in the rules follow the contest without touching anything else',()=>{
  for(const language of ['en','ro'] as const){
    const s={...startingSettings(Date.UTC(2026,11,14,14),language),organiser:'Corner Bakery',prize:'A mug',contact:'hello@example.com'}
    const first={...s,rules:rulesTemplate(s)}
    expect(staleDates(first)).toBe(false)
    expect(datesLine(first)).toMatch(/2026/)
    const edited={...first,rules:first.rules+'\n9. Costs $1 to ship.'}
    const moved={...edited,opens:edited.opens+30*86400000,closes:edited.closes+30*86400000}
    expect(staleDates(moved)).toBe(true)
    const fixed=withDates(moved)
    expect(fixed.rules).toBe(rulesTemplate(moved)+'\n9. Costs $1 to ship.')
    expect(withDates(fixed)).toBe(fixed)
  }
  // Rules in the organiser's own words are never judged or changed.
  const own={...startingSettings(1),rules:'Open from Monday to Friday. The best score wins.'}
  expect(staleDates(own)).toBe(false)
  expect(withDates(own)).toBe(own)
})

test('players of a Romanian contest never meet the general error for an expected refusal',()=>{
  for(const message of ['Another player already entered with this round. Play your own.','This network has used its entries for today.','Too many rounds from this network. Wait a minute.',
    'This round could not be verified. Start a new one.','This contest has reached its number of players.','Play a round before you enter.','This entry no longer exists.'])
    expect(spoken(message,'ro'),message).not.toMatch(/^Ceva nu a mers/)
})
