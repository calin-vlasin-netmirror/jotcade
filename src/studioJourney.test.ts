import { describe, expect, it, vi } from 'vitest'
import { joinBrief, readComposer, saveComposer } from './studioJourney'

function createTab() {
  const values = new Map<string, string>()
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }
}

const scope = { owner: 'alice', thread: 'story', cursor: 4, version: 3 }
const draft = { text: 'Creează un puzzle.\nDupă ploaie îngheață podul.', search: false }

describe('Studio unsent messages', () => {
  it('recovers text and the explicit search preference in this conversation only', () => {
    const tab = createTab()
    saveComposer(scope, draft, tab)
    expect(readComposer({ ...scope, owner: 'bob' }, 500, tab)).toBeUndefined()
    expect(readComposer({ ...scope, owner: undefined }, 500, tab)).toBeUndefined()
    expect(readComposer({ ...scope, thread: 'draft' }, 500, tab)).toBeUndefined()
    expect(readComposer(scope, 500, createTab())).toBeUndefined()
    expect(readComposer(scope, 500, tab)).toEqual(draft)
    saveComposer(scope, { text: '  ' }, tab)
    expect(tab.values.size).toBe(0)
  })

  it.each([{ cursor: 6 }, { version: 4 }, { version: undefined }])('drops stale drafts after %o changes', change => {
    const tab = createTab()
    saveComposer(scope, draft, tab)
    expect(readComposer({ ...scope, ...change }, 500, tab)).toBeUndefined()
    expect(tab.values.size).toBe(0)
  })

  it('rejects messages that expired, exceed the current limit or use invalid fields', () => {
    const tab = createTab()
    saveComposer(scope, { text: 'a'.repeat(501) }, tab)
    expect(readComposer(scope, 500, tab)).toBeUndefined()
    saveComposer(scope, { text: 'a'.repeat(6001) }, tab)
    expect(tab.values.size).toBe(0)
    saveComposer(scope, draft, tab)
    const [key] = tab.values.keys()
    tab.setItem(key, '{')
    expect(readComposer(scope, 500, tab)).toBeUndefined()
    for (const override of [{ at: 0 }, { at: Date.now() + 60_000 }, { search: 'yes' }, { text: {} }]) {
      tab.setItem(key, JSON.stringify({ ...scope, ...draft, at: Date.now(), ...override }))
      expect(readComposer(scope, 500, tab)).toBeUndefined()
    }
  })

  it('keeps editing possible without browser storage', () => {
    const fail = vi.fn(() => { throw Error('Storage blocked') })
    const tab = { getItem: fail, setItem: fail, removeItem: fail }
    expect(() => saveComposer(scope, draft, tab)).not.toThrow()
    expect(() => saveComposer(scope, { text: '' }, tab)).not.toThrow()
    expect(readComposer(scope, 500, tab)).toBeUndefined()
  })
})

it('joins only filled brief fields, including dependencies and failure states', () => {
  expect(joinBrief([' Glide  ', '', 'Land safely.', '', 'Press A for wind.', ' Stop at zero charge. ']))
    .toBe('Glide\nLand safely.\nPress A for wind.\nStop at zero charge.')
})
