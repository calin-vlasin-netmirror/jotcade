import { describe, expect, it } from 'vitest'
import { posterInfo, wrapLines } from './launchPosterArt'

const origin = 'https://jotcade.test'
const token = 'ca'.repeat(16)

describe('portable game links', () => {
  it('includes only the exact destination and display title', () => {
    const input = {path: '/play/sprint-42', title: '  Foc   și gheață  ', visibility: 'public' as const, prompt: 'private'}
    expect(posterInfo(origin, input)).toEqual({url: origin + input.path, title: 'Foc și gheață', unlisted: false})
  })
  it('keeps an unlisted URL intact and uses neutral text for older releases', () => {
    const path = '/play/u/' + token
    expect(posterInfo(origin, {path, visibility: 'unlisted'})).toEqual({url: origin + path, title: 'Join the game', unlisted: true})
  })
  it('rejects mismatched visibility, studio paths, redirects and extra URL parameters', () => {
    for (const path of ['/studio/draft', '/play/a?b=1', '/play/a#slug', '//elsewhere.test/play/test', '/play/u/'+token])
      expect(posterInfo(origin, {path, visibility: 'public'})).toBeUndefined()
    for (const path of ['/play/test', '/play/u/short', '/play/u/'+token+'?next=https://example.test'])
      expect(posterInfo(origin, {path, visibility: 'unlisted'})).toBeUndefined()
  })
  it('fits long words and combining characters without losing URL characters', () => {
    const url = origin + '/play/' + 'abc-'.repeat(16)
    expect(wrapLines(url, value => value.length <= 9).join('')).toBe(url)
    expect(wrapLines('Pădurea de gheață', value => value.length <= 11)).toEqual(['Pădurea de', 'gheață'])
    expect(wrapLines('ab🙂c\u0301', value => value.length <= 3)).toEqual(['ab', '🙂', 'c\u0301'])
  })
})
