import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { builtins, demo, examples, galleryGames, levels, worldGame } from './catalog'
import { templateDraft, templateRoute } from './artKits'
import { runLab } from './creative/lab'
import { baseConfig } from './game/engine'
import { checkCourse } from './game/validator'

test.each([demo, ...levels])('$title can be completed with ordinary jumps', ({ config }) => {
  const result = checkCourse(config)
  expect(result.ok, result.reason).toBe(true)
  expect(result.score).toBeGreaterThan(0)
})

test('all example prompts start with a playable preset', () => {
  for (const { settings } of examples) expect(checkCourse({ ...baseConfig, ...settings }).ok).toBe(true)
})

test('the gallery has four cards while older runners still resolve as playable templates', () => {
  expect(galleryGames.map(game => game.slug)).toEqual(['rooftop-rush','pulse-patrol','petal-post','pearlbound'])
  for (const slug of ['coast-dash','blossom-leap','moonlit-run','ember-sprint']) {
    const game = builtins.find(item => item.slug === slug)
    expect(game).toBeDefined()
    expect(templateRoute('/studio?template=' + slug)).toBe(true)
    expect(templateDraft(slug)?.config).toEqual(game?.config)
  }
})

test('the gallery features one runner and an editable, playable dive', () => {
  expect(galleryGames.filter(game => !worldGame(game.config)).map(game => game.slug)).toEqual(['rooftop-rush'])
  const original = galleryGames.find(game => game.slug === 'pearlbound')!
  expect(templateRoute('/studio?template=pearlbound')).toBe(true)
  const draft = templateDraft('pearlbound')!
  expect(draft.kit).toBeUndefined()
  expect(draft.config).toEqual(original.config)
  expect(draft.config).not.toBe(original.config)
  if (!worldGame(draft.config) || !draft.config.creative) throw Error('Missing dive project')
  const report = runLab({project:draft.config.creative, summary:true})
  expect(report.rows.length).toBeGreaterThan(0)
  expect(report.rows.every(row => row.passed)).toBe(true)
})

test('requires all production images', () => {
  for (const path of ['jotcade.svg', 'brand/pearlbound-hd.webp', 'art/coin.svg', 'art/sunset.webp', 'art/fox.webp', 'art/worlds.webp', 'art/covers.webp']) {
    const bytes = readFileSync('public/' + path)
    expect(bytes.includes(path.endsWith('svg') ? '<svg' : 'WEBP'), path).toBe(true)
  }
})
