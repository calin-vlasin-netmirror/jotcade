// Optional, offline supplement to studio-matrix. Replays saved VM fixtures only.
// node scripts/studio-audit.mjs --self-test
// node scripts/studio-audit.mjs <tag> [unique-output-label]
// The original benchmark result is immutable. Separate contract violations from
// review signals (e.g. objective language is not an explicit pass criterion).
// "absent" includes provider rejections, unattempted and in-flight cases.
// The audit exits nonzero on zero fixtures, broken fixtures, incomplete
// simulations or mechanical mismatches. An absent fixture is never a pass.
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { buildSync } from 'esbuild'
import { matrix } from './studio-prompts.mjs'

const [tag, label] = process.argv.slice(2)
if (tag !== '--self-test' && ![tag ?? '', label ?? 'none'].every(s => /^[a-z0-9-]{1,32}$/i.test(s))) {
  throw Error('Use node scripts/studio-audit.mjs <tag> [unique-output-label]')
}
process.on('uncaughtException', error => { console.error(error.message); process.exitCode = 1 })
const source = buildSync({
  stdin: { resolveDir: process.cwd(), contents:
    "export {createFree,packFree} from './src/creative/free/game';export {controlGuide} from './src/creative/free/controlGuide';" +
    "export {creativeLanguageHint} from './server/creativeLanguage'" },
  bundle: true, platform: 'node', format: 'esm', write: false
}).outputFiles[0].contents
const { createFree, packFree, controlGuide, creativeLanguageHint } =
  await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))

// Derive physical key states independently from the interaction parser. This
// intentionally accepts only the compact, non-pointer matrix command subset.
const keys = {wait:0, left:1, right:2, up:4, down:8, a:16, b:32, c:64}
const bindings = ['Left','Right','Up','Down','Space','E','Q']
const buttonName = mask => bindings.filter((_, i) => mask & (1 << i)).join('+')
const windowTicks = 6
function decode(route) {
  return route.split(';').map(part => {
    const [chord, n = 1, extra] = part.split(' ')
    const names = chord.split('+')
    assert(!extra && names.every(k => Object.hasOwn(keys, k)) && /^[1-9]\d?$/.test(n))
    return {mask:names.reduce((m, k) => m | keys[k], 0), duration:Number(n)}
  })
}
function tape(steps) {
  const result = []
  for (const {mask, duration} of steps) {
    if (mask && result.at(-1) === mask) result.push(0)
    for (let k = 0; k < duration; k++) result.push(mask)
  }
  return result
}

function probes(name) {
  const story = Number(name.split('-')[1])
  const {tests, format, prompt} = matrix[name]
  const [route, outcome, points] = tests.at(-1)
  const steps = decode(route)
  assert(outcome === 'won' && points > 0 && steps.every(s => s.duration === 1 && s.mask))
  const checks = []
  const loses = (id, seq, reviewOnly = false) => checks.push({id, seq, reviewOnly})
  const wins = (id, seq, reviewOnly = false) => checks.push({id, seq, reviewOnly, points})
  for (const [i, [actions, expected, score]] of tests.slice(0, -1).entries()) {
    assert(expected === 'running' && score === 0)
    loses('baseline-' + i, tape(decode(actions)))
  }
  const normal = tape(steps)
  wins('baseline-win', normal)
  // A short press spans multiple simulation ticks. Include a real release
  // and a delay long enough to catch games with an unintended timeout.
  wins('paced', [...Array(150).fill(0), ...steps.flatMap(({mask}, i) =>
    i === steps.length - 1 ? [mask] : [mask, mask, mask, mask, 0, 0, 0, 0])])
  const alternatives = new Set(steps.flatMap(({mask}) => Object.values(keys).filter(k => k & mask)))
  for (const [i, step] of steps.entries()) {
    const replace = mask => tape(steps.map((s,j) => i === j ? {...s, mask} : s))
    for (const key of alternatives) {
      if (step.mask & key) loses('omit-' + i + '-' + key, replace(step.mask ^ key))
    }
    // Detect any-key and unrelated-key shortcuts. Do not treat undocumented
    // alternative mappings as contractual failures.
    for (const key of alternatives) if (!(step.mask & key)) {
      loses('replace-' + i + '-' + key, replace(key), true)
    }
    const next = steps[i+1]
    if (!next) continue
    if (step.mask === next.mask) {
      const merged = [...steps]
      merged.splice(i, 2, {...step, duration:12})
      loses('held-once-' + i, tape(merged))
    } else {
      const swapped = [...steps]
      swapped.splice(i, 2, next, step)
      // Explicit "require that order", "in order" and "strict ordinea".
      loses('out-of-order-' + i, tape(swapped), ![1,5,14].includes(story))
    }
  }
  if (story === 5) {
    loses('wrong-direction-must-reset', tape(decode('up;down;left;down;b')))
    wins('restart-after-reset', tape(decode('up;down;up;left;down;b')))
    // A premature open command could also be interpreted as unrelated to
    // the directional puzzle. Keep that interpretation outside hard checks.
    loses('early-open-reset', tape(decode('up;b;left;down;b')), true)
  }
  if (story === 4) wins('failed-trade-no-effect', [keys.right, 0, ...normal])
  if (story === 15) {
    for (const key of [keys.left, keys.right]) wins('overlap-' + key, [key, ...normal], true)
  }
  return {format, language:prompt.startsWith('Creează') ? 'ro' : 'en', normal, checks}
}

// Conservative objective-only indicator. Do not infer from brand names,
// keyboard symbols, identifiers or the intentionally English art directions.
function languageHint(objective) {
  const words = [...new Set(String(objective).toLowerCase().split(/[^\p{L}]+/u))]
  const en = words.filter(word => /^(the|and|then|with|to|press|use|your|win|only|once|before|after|reach|collect|victory|points|hold|start|next)$/.test(word))
  const ro = words.filter(word => /[ăîâșțţş]|^(si|apasa|dupa|pentru|doar|apoi|castiga|pana|sageata|ia|sus|jos|stanga|dreapta|spatiu|puncte|castigi|victorie|cu)$/.test(word))
  if (en.length >= 2 && !ro.length) return 'en'
  if (ro.length >= 2 && !en.length) return 'ro'
  return 'uncertain'
}

function audit(name, project) {
  const {format, language, normal, checks} = probes(name)
  const hard = [], review = [], unfinished = []
  const hint = languageHint(project.objective)
  if (hint !== language && hint !== 'uncertain') review.push({id:'objective-language', hint})
  if (format !== project.format) hard.push({id:'format', expected:format, got:project.format})
  const hiddenKeys = normal.reduce((m, x) => m | x, 0) & ~controlGuide(project).mask
  if (hiddenKeys) review.push({id:'control-guide', hiddenKeys})
  let ticks = 0, runs = 0
  const labels = new Set()
  function recordHUD(vm) {
    for (const {op, args} of vm.frame().commands) {
      if (op === 'text' || op === 'worldLabel') labels.add(args[0])
    }
  }
  function replay(seq, target, endFrames = false, captureHUD = false) {
    const vm = createFree(project)
    runs++
    let work = 0
    const frames = []
    if (vm.state.score || vm.state.status !== 'running') return {reason:'start', ...vm.state}
    if (captureHUD) recordHUD(vm)
    for (const [i, mask] of seq.entries()) {
      work += vm.step(packFree(mask))
      ticks++
      if (work > 3_000_000) throw Error('Replay budget reached')
      const {tick, status, score} = vm.state
      if (captureHUD) recordHUD(vm)
      if (endFrames && i >= seq.length - windowTicks) frames.push(vm.frame().commands)
      if (target && i === seq.length - 1) {
        if (status !== 'won' || score !== target) return {reason:'finish', tick, status, score}
      } else if (score || status !== 'running') {
        return {reason:target ? 'early' : 'unexpected', tick, status, score}
      }
    }
    return endFrames ? frames : undefined
  }
  for (const {id, seq, points, reviewOnly} of checks) {
    try {
      const violation = replay(seq, points, false, id === 'baseline-win')
      if (violation) (reviewOnly ? review : hard).push({id, seq, ...violation})
    } catch (error) { unfinished.push({id, detail:error.message}) }
  }
  // Named meshes can also be decorative, so movement without player input
  // is a cue for a human reviewer, not an automatic gameplay failure.
  try {
    const frames = replay([0, 0, 0, 0, 0, 0], undefined, true)
    if (Array.isArray(frames)) {
      const first = frames[0], last = frames.at(-1)
      const shifted = first.some(({op,args},i) => {
        const next = last[i]
        if (!['sprite','model'].includes(op) || next?.op !== op || args[0] !== next.args[0]) return false
        const position = args.slice(1, op === 'model' ? 4 : 3)
        return Math.hypot(...position.map((v,k) => v - next.args[k+1])) > (op === 'model' ? 0.5 : 16)
      })
      if (shifted) review.push({id:'idle-motion'})
    }
  } catch (error) { unfinished.push({id:'idle-motion', detail:error.message}) }
  const hud = [...labels].join(' ')
  const hudHint = languageHint(hud)
  if (hudHint !== language && hudHint !== 'uncertain') review.push({id:'hud-language', hint:hudHint})
  if (/\bhold (?:space|e|q)\b/i.test(hud)) review.push({id:'hold-prompt'})
  // Internal input names A/B/C can be accidentally shown in place of a
  // physical key. Only flag button-like wording, never the indefinite article.
  if (/\b(?:[Pp]ress|[Tt]ap|[Hh]old|[Aa]pas[ăa]) [ABC]\b|\b[ABC](?:\s*[:=]|\s+(?:pickup|shoot|board|fire|load|cast|jump|plant|mine)\b)/.test(hud)) {
    review.push({id:'possible-key-alias'})
  }
  // Same seed, elapsed time and key history. A difference in drawing commands
  // is not proof of legibility, but identical frames deserve a closer look.
  for (let i = 0; i < normal.length - 1; i++) {
    if (!normal[i]) continue
    const prefix = [...normal.slice(0, i), ...Array(windowTicks).fill(0)]
    try {
      const idle = replay(prefix, undefined, true)
      prefix[i] = normal[i]
      const action = replay(prefix, undefined, true)
      if (Array.isArray(idle) && Array.isArray(action) && isDeepStrictEqual(action, idle)) {
        review.push({
          id:'no-draw-difference-' + i, key:buttonName(normal[i]), tick:i+1,
          comparedFrames:action.length, identicalFrames:action.length,
          actionDrawCounts:action.map(frame => frame.length), idleDrawCounts:idle.map(frame => frame.length)
        })
      }
    } catch (error) { unfinished.push({id:'draw-' + i, detail:error.message}) }
  }
  return {name, language, hint, hudHint, runs, ticks, hard, review, unfinished}
}

// This section never changes the benchmark or replay verdict. The control
// is absent only from the last step of an otherwise identical winning prefix.
// Compare full ordered draw commands, not just the number of draw calls.
function humanReview(results) {
  const silent = [], keyboard = []
  for (const {name, benchmarkOK, review} of results) {
    const frames = review.filter(r => r.id.startsWith('no-draw-difference-'))
    if (frames.length) silent.push({name, benchmarkOK, frames})
    const cues = review.filter(r => ['hold-prompt','possible-key-alias'].includes(r.id))
    if (cues.length) keyboard.push({name, benchmarkOK, cues:cues.map(r => r.id)})
  }
  return {silent, keyboard}
}

if (tag === '--self-test') {
  for (const [name, {prompt}] of Object.entries(matrix)) {
    const {language} = probes(name)
    assert(creativeLanguageHint(prompt, [], false).includes(language === 'ro' ? 'Romanian' : 'English'), name)
  }
  const draft = update => ({
    version:1, format:'2d', title:'Probe', objective:'Defend the tower and win', memory:'', scenes:[],
    scripts:[{id:'init', source:'s.n=0;'}, {id:'update', source:update},
      {id:'draw', source:"circle(360+s.n,230,24,'cyan')"}]
  })
  const good = 'if(i.pressA&&s.n<2)s.n++;if(i.pressB&&s.n===2)s.n=3;if(i.pressC&&s.n===3){score(57);win();}'
  const test = update => audit('loop-3-1', draft(update))
  const sample = test(good)
  assert.deepEqual([sample.hard, sample.unfinished], [[], []])
  const staticGame = draft(good)
  staticGame.scripts[2].source = "circle(360,230,24,'cyan')"
  const silent = audit('loop-3-1', staticGame)
  assert.deepEqual([silent.hard, silent.unfinished], [[], []])
  const reviewed = humanReview([{...silent, benchmarkOK:true}, {...sample, benchmarkOK:false}])
  assert.equal(reviewed.silent.length, 1)
  assert.deepEqual(reviewed.silent[0].frames.map(r => [r.key,r.tick,r.identicalFrames]),
    [['Space',1,6],['Space',3,6],['E',4,6]])
  assert(test(good.replace('pressA','a')).hard.some(v => v.id === 'held-once-0'))
  assert(test(good.replace('i.pressC&&','')).hard.some(v => v.reason === 'early'))
  assert(test(good.replace('i.pressC&&','')).hard.some(v => v.id.startsWith('omit-')))
  assert(test(good.replace('s.n++;','{s.n++;score(1);}')).hard.some(v => v.reason === 'early'))
  const seals = 'if(i.pressB&&s.n===3){score(59);win();}'
  const reset = audit('loop-5-1', draft("s.n=pressSequence(s.n,'up left down');" + seals))
  assert.deepEqual([reset.hard, reset.unfinished], [[], []])
  const skipped = audit('loop-5-1', draft('if(i.pressUp&&s.n===0)s.n++;if(i.pressLeft&&s.n===1)s.n++;if(i.pressDown&&s.n===2)s.n++;' + seals))
  assert(skipped.hard.some(v => v.id === 'wrong-direction-must-reset'))
  const chord = 'if(i.left&&i.right)s.n=1;if(i.pressA&&s.n===1)s.n=2;if(i.pressB&&s.n===2){score(69);win();}'
  const pair = audit('loop-15-1', draft(chord))
  assert.deepEqual([pair.hard, pair.unfinished], [[], []])
  assert(audit('loop-15-1', draft(chord.replace('i.left&&',''))).hard.some(v => v.id === 'omit-0-1'))
  assert.equal(languageHint('Apasă pe săgeată și ia pachetul.'), 'ro')
  assert.equal(languageHint('Press Space to pick up a parcel.'), 'en')
  assert.equal(languageHint('E Q Space 3D'), 'uncertain')
  console.log('Offline audit self-test passed')
} else {
  const results = [], absent = [], failed = []
  for (const name of Object.keys(matrix)) {
    const path = 'local-report/quality/' + name + '-' + tag
    if (!existsSync(path + '-game.json')) { absent.push(name); continue }
    try {
      const original = existsSync(path + '.json') ? JSON.parse(readFileSync(path + '.json', 'utf8')) : null
      if (original?.hash) {
        assert.equal(original.tag, tag)
        assert.equal(original.id, name)
        assert.equal(original.hash, createHash('sha256').update(JSON.stringify(matrix[name])).digest('hex'))
      }
      results.push({benchmarkOK:original?.ok ?? null, ...audit(name, JSON.parse(readFileSync(path + '-game.json', 'utf8')))})
    } catch (error) { failed.push({name, detail:error.message}) }
  }
  const counts = key => {
    const map = {}
    for (const row of results) for (const {id} of row[key]) {
      const family = id.replace(/(-\d+)+$/, '')
      map[family] = (map[family] ?? 0) + 1
    }
    return map
  }
  const localization = {}
  for (const language of ['en','ro']) {
    const sample = results.filter(r => r.language === language)
    const classify = key => ({
      same:sample.filter(r => r[key] === language).length,
      opposite:sample.filter(r => r[key] !== language && r[key] !== 'uncertain').length,
      uncertain:sample.filter(r => r[key] === 'uncertain').length
    })
    localization[language] = {objective:classify('hint'), hud:classify('hudHint')}
  }
  const review = humanReview(results)
  const summary = {
    tag, saved:results.length, absent:absent.length, failed:failed.length,
    runs:results.reduce((n,r) => n + r.runs, 0), ticks:results.reduce((n,r) => n + r.ticks, 0),
    benchmarkOK:results.filter(r => r.benchmarkOK).length,
    hard:results.filter(r => r.hard.length).map(r => r.name),
    hardOnPreviouslyPassing:results.filter(r => r.benchmarkOK && r.hard.length).length,
    humanReview:{
      silentAmongPassing:review.silent.filter(r => r.benchmarkOK).map(r => r.name),
      silentAmongFailing:review.silent.filter(r => r.benchmarkOK === false).map(r => r.name),
      keyboardHintsAmongPassing:review.keyboard.filter(r => r.benchmarkOK).map(r => r.name)
    },
    localization,
    hardCounts:counts('hard'), reviewCounts:counts('review'),
    incomplete:results.filter(r => r.unfinished.length).length
  }
  if (label) writeFileSync('local-report/quality/matrix-' + tag + '-audit-' + label + '.json',
    JSON.stringify({summary, humanReview:review, absent, failed, results}, null, 2) + '\n', {flag:'wx'})
  console.log(JSON.stringify(summary))
  if (!results.length || failed.length || summary.incomplete || summary.hard.length) process.exitCode = 1
}
