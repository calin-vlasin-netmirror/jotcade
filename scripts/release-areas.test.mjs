import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { releaseAreas } from './release-areas.mjs'

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'jotcade-areas-'))
  t.after(() => {
    assert.equal(dirname(root), tmpdir())
    rmSync(root, { recursive: true })
  })
  function write(file, text) {
    const path = join(root, file)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text)
  }
  write('src/main.tsx', "import './style.css'; import('./ChatStudio')")
  write('src/ChatStudio.tsx', "import './game2d/rules'")
  write('src/game2d/rules.ts', 'export const speed = 5\n')
  write('src/style.css', 'body {}')
  write('server/staging/site.ts', "import './accounts'; import './ai'")
  write('server/staging/accounts.ts', 'export const max = 20')
  write('server/staging/ai.ts', "import type { Foo } from '../../src/admin-types'\nimport '../openaiChat'; import '../../src/game2d/rules'")
  write('server/openaiChat.ts', 'export const output = 200')
  return { write, read: target => releaseAreas(target, root) }
}

const changed = (before, after) => Object.keys(before).filter(k => before[k] !== after[k]).sort()

test('changes affect just the feature and target that use each source', t => {
  const { read, write } = fixture(t)
  const site = read('site'), ai = read('ai')
  write('src/ChatStudio.tsx', "import './game2d/rules'; import './style.css'")
  write('server/staging/accounts.ts', 'export const max = 25')
  write('server/openaiChat.ts', 'export const output = 400')
  assert.deepEqual(changed(site, read('site')), ['Accounts', 'Studio chat'])
  assert.deepEqual(changed(ai, read('ai')), ['Studio chat'])
  const site2 = read('site'), ai2 = read('ai')
  write('src/game2d/rules.ts', 'export const speed = 10\n')
  assert.deepEqual(changed(site2, read('site')), ['2D games'])
  assert.deepEqual(changed(ai2, read('ai')), ['2D games'])
})

test('build output, secrets, tests and unrelated files stay out of both manifests', t => {
  const { read, write } = fixture(t)
  const site = read('site'), ai = read('ai')
  write('src/game2d/rules.ts', 'export const speed = 5\r\n')
  for (const file of ['.dev.vars', 'dist-staging/app.js', 'server/openaiChat.test.ts', 'src/unrelated.ts', 'src/admin-types.ts',
    'src/ChatStudio.test.tsx', 'docs/notes.md', 'public/unexpected.txt']) write(file, 'private data')
  assert.deepEqual(read('site'), site)
  assert.deepEqual(read('ai'), ai)
  write('public/art/fox.webp', 'test')
  assert.match(read('site').Artwork, /^[a-f0-9]{64}$/)
  const before = read('site')
  write('public/brand/orbit.webp', 'hero')
  assert.deepEqual(changed(before, read('site')), ['Artwork'])
  assert.deepEqual(read('ai'), ai)
})

test('real manifests contain bounded area names and digests only', () => {
  assert.throws(() => releaseAreas('production'))
  for (const target of ['ai', 'site']) {
    const manifest = releaseAreas(target)
    assert(Object.keys(manifest).length > 0 && Object.keys(manifest).length <= 16)
    for (const [label, hash] of Object.entries(manifest)) {
      assert.match(label, /^[a-z0-9 ]{1,48}$/i)
      assert.match(hash, /^[a-f0-9]{64}$/)
    }
  }
})
