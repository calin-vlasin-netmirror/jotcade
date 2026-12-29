// How long the one store is occupied by a sign-in, a finished contest round and a finished round
// of a generated game:
// when it does the work itself, and when the site Worker does it (server/staging/heavyWork.ts).
// Local only. It takes no options, starts its own empty store and makes no outside call.
import {randomUUID} from 'node:crypto'
import {buildSync} from 'esbuild'
import {Miniflare, Response as Answer, convertV4MiniflareOptions} from 'miniflare'

const bundle = (contents, platform) => buildSync({bundle: true, write: false, format: 'esm', platform,
  external: ['node:crypto'], target: 'es2022', define: {'import.meta.env': '{}'}, stdin: {resolveDir: process.cwd(), contents}}).outputFiles[0].text
const tools = await import('data:text/javascript;base64,' + Buffer.from(bundle(`
  export {doJob} from './server/staging/heavyWork'
  export {buildKit, starterSpec} from './src/kits'
  export {playKit} from './src/kits/bots'
  export {startingSettings} from './src/campaigns/spec'
  export {encode} from './src/creative/tape'
  export {creativeWorld} from './src/creative/project'
  export {buildRace, cleanRace} from './src/bases/race'
  export {flyRace} from './src/bases/race/pilot'
  export {raceSamples} from './server/director/raceSamples'`, 'node')).toString('base64'))
const mf = new Miniflare(convertV4MiniflareOptions({
  cf: false, modules: true, compatibilityDate: '2026-03-01', compatibilityFlags: ['nodejs_compat'],
  script: bundle(`
    import {StudioStore} from './server/staging/accounts'
    export class Test extends StudioStore {
      constructor(state, env) { super(state, env); this.db = state.storage.sql }
      async fetch(req) {
        if (new URL(req.url).pathname !== '/test/age') return super.fetch(req)
        this.db.exec('UPDATE campaign_rounds SET started=started-600000')
        this.db.exec('UPDATE review_rounds SET started=started-600000')
        this.db.exec('DELETE FROM attempts')
        return new Response('')
      }
    }
    export default {fetch: (req, env) => env.STUDIO.getByName('x').fetch(req)}`, 'browser'),
  durableObjects: {STUDIO: {className: 'Test', useSQLite: true, unsafeUniqueKey: 'busy'}},
  outboundService: () => new Answer(null, {status: 403}),
}))
let visitor = 0
const send = (path, body, headers = {}) => mf.dispatchFetch('https://busy.invalid' + path, {
  method: 'POST', headers: {'Content-Type': 'application/json', 'X-Visitor': 'v' + visitor++, ...headers},
  body: typeof body === 'string' ? body : JSON.stringify(body)})
async function average(times, make) {
  const started = performance.now()
  for (let k = 0; k < times; k++) await (await make(k)).arrayBuffer()
  return (performance.now() - started) / times
}
const nothing = () => send('/api/nothing', {})

try {
  await mf.ready
  await average(40, nothing)
  // The way to the store and back. It is taken off every number below.
  const way = await average(80, nothing)
  const compare = async (name, times, path, make) => {
    const bodies = [], more = []
    for (let k = 0; k < times * 2; k++) {
      const {headers, ...body} = await make()
      bodies.push(JSON.stringify(body))
      more.push(headers)
    }
    await send('/test/age', '{}')
    const alone = await average(times, k => send(path, bodies[k], more[k])) - way
    const packed = []
    let ask = -way * times
    for (const [k, body] of bodies.slice(times).entries()) {
      const started = performance.now()
      const answer = await send(path, body, {...more[times + k], 'X-Work': 'ask'}), needed = await answer.json()
      ask += performance.now() - started
      if (answer.headers.get('X-Work') !== 'needed') throw Error('The store answered ' + JSON.stringify(needed))
      // This is the part that now runs in a Worker, so it is not counted.
      packed.push(JSON.stringify({body, done: {results: {[needed.key]: tools.doJob(needed.job) ?? null}, salt: needed.salt}}))
    }
    const finish = await average(times, async k => {
      const answer = await send(path, packed[k], {...more[times + k], 'X-Work': 'done'})
      if (answer.status !== 200) throw Error('HTTP ' + answer.status)
      return answer
    }) - way
    const helped = ask / times + finish
    console.log(name.padEnd(30), 'alone', alone.toFixed(1).padStart(6), 'ms   with a Worker', helped.toFixed(1).padStart(5), 'ms   at most',
      Math.round(1000 / alone), 'or', Math.round(1000 / helped), 'per second')
  }
  const password = randomUUID()
  const account = async username => (await send('/api/signup', {username, password})).headers.get('Set-Cookie').split(';')[0]
  await account('busy_one')
  await compare('Sign-in', 12, '/api/login', () => ({username: 'busy_one', password}))
  for (const seconds of [20, 60]) {
    const cookie = await account('host_' + seconds), spec = {...tools.starterSpec('catch'), seconds}
    const run = tools.playKit('catch', tools.buildKit(spec), {check: false}), tape = run.tape.map(tools.encode).join('')
    const save = async body => (await (await send('/api/campaigns', body, {Cookie: cookie})).json()).contest
    const draft = await save({action: 'save', game: {kind: 'kit', spec}, settings: {...tools.startingSettings(Date.now() - 3_600_000),
      name: 'Local ' + seconds, organiser: 'Load check', rules: 'Play as often as you like. The best score wins the contest.', contact: 'load@example.com'}})
    const {slug} = await save({action: 'publish', id: draft.id, updated: draft.updated})
    await compare('Contest round of ' + Math.round(run.tick / 30) + ' seconds', 8, '/api/c/' + slug, async () =>
      ({action: 'finish', tape, ticket: (await (await send('/api/c/' + slug, {action: 'start'})).json()).ticket}))
  }
  // Published by one account and played by guests, as on the site.
  const {title, answer} = tools.raceSamples[0], cookie = await account('maker')
  const project = tools.buildRace(tools.cleanRace({...answer, base: 'race', title, tune: {}}))
  const run = tools.flyRace(project, {look: 10, limit: 9000}), tape = run.tape.map(tools.encode).join('')
  const {game} = await (await send('/api/games', {draft: {config: tools.creativeWorld(project), title, description: 'Local', prompt: 'Local'}}, {Cookie: cookie})).json()
  const {live} = (await (await send('/api/games/' + game.id + '/publish', {visibility: 'public', version: 1}, {Cookie: cookie})).json()).game
  const path = '/api/reviews/' + live.path.slice(6)
  const read = async at => (await mf.dispatchFetch('https://busy.invalid' + at)).json()
  const {gameId} = await read(path), {compatibility} = (await read('/api/play/' + live.path.slice(6))).game.release
  await compare('Generated game, ' + Math.round(run.tick / 30) + ' seconds', 6, path + '/finish', async () => {
    const round = randomUUID(), started = await send(path + '/start', {gameId, release: live.number, round, source: 'public'})
    return {gameId, release: live.number, round, ticket: (await started.json()).ticket, headers: {Cookie: started.headers.get('Set-Cookie').split(';')[0]},
      checkpoint: {schema: 2, config: compatibility, tick: run.tick, tape}}
  })
} finally {
  await mf.dispose()
}
