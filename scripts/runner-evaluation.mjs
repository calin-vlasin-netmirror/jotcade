import assert from 'node:assert/strict'
import { randomBytes, randomUUID, createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { buildSync } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions, Response } from 'miniflare'

// Default mode uses two local Workers with a simulated provider. The live mode
// needs an explicit attempt limit. No retries or changes to any quota or budget.
const live = process.argv.includes('--live')
const limit = live ? Number(process.argv.find(s => s.startsWith('--max-attempts='))?.split('=')[1]) : 20
assert(Number.isInteger(limit) && limit >= 1 && limit <= 20, 'Specify --max-attempts=1 through 20')
const origin = 'https://staging.jotcade.com'
const cases = JSON.parse(readFileSync('docs/qa/runner-prompts.json', 'utf8'))
const list = cases.create.flatMap((item, i) => [item, cases.edit[i]])
assert.equal(new Set(list.map(x => x.id)).size, 20)
const validator = buildSync({ entryPoints: ['src/game/validator.ts'], bundle: true, write: false, format: 'esm' })
const { checkCourse } = await import('data:text/javascript;base64,' + Buffer.from(validator.outputFiles[0].contents).toString('base64'))
const privateIdea = 'Fixture, private to Studio. Never forward a draft prompt.'
const draft = { title: 'Runner evaluation', description: 'Temporary QA course', prompt: privateIdea, config: cases.base }
const credential = live ? JSON.parse(readFileSync('.dev.vars.staging-login.txt', 'utf8')) :
  { username: 'local', password: randomUUID() }
const basic = credential.username + ':' + credential.password
const auth = 'Basic ' + Buffer.from(basic).toString('base64')
const common = { modules: true, compatibilityDate: '2026-03-01' }
const fields = ['speed','jumpCount','obstacles','durationSeconds','pointsPerItem']
let simulated = 0
const local = live ? null : new Miniflare(convertV4MiniflareOptions({
  cf: false, workers: [
    {
      ...common, name: 'site', scriptPath: '.tmp/worker/site.js', compatibilityFlags: ['nodejs_compat'],
      durableObjects: { STUDIO: { className: 'StudioStore', useSQLite: true, unsafeUniqueKey: 'eval' } },
      bindings: { STAGING_LOGIN: JSON.stringify({
        digest: createHash('sha256').update(basic).digest('hex'), expiresAt: Date.now() + 240000,
      }) },
      serviceBindings: { GENERATOR: 'ai' }, outboundService: () => Response.error(),
    },
    {
      ...common, name: 'ai', compatibilityFlags:['nodejs_compat'], scriptPath: '.tmp/worker-ai/ai.js',
      bindings: { OPENAI_API_KEY: 'fixture-only' },
      durableObjects: { PREVIEW_QUOTA: { className: 'StagingQuota', useSQLite: true, unsafeUniqueKey: 'qa' } },
      outboundService: async req => {
        assert.equal(req.url, 'https://api.openai.com/v1/responses')
        const body = await req.json()
        assert(!JSON.stringify(body).includes(privateIdea))
        const test = list.find(x => x.prompt === body.input)
        const edit = test.id.startsWith('E')
        assert.equal(body.text.format.name, edit ? 'rooftop_runner_edit_v1' : 'rooftop_runner_v1')
        simulated++
        const settings = { supported:true, ...(edit && { scenery:null }) }
        for (const key of fields) settings[key] = test.expect[key] ?? (edit ? null : cases.base[key])
        return Response.json({ status:'completed', usage:{ input_tokens:620, output_tokens:57 },
          output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(settings)}]}] })
      },
    },
  ],
}))

mkdirSync('.tmp',{recursive:true})
const file = '.tmp/runner-' + (live ? 'staging' : 'simulated') + '.json'
const suite = createHash('sha256').update(JSON.stringify(cases)).digest('hex')
const report = live && existsSync(file) ? JSON.parse(readFileSync(file,'utf8')) :
  { suite, provider:live?'OpenAI':'fixture', cases:[] }
assert(report.suite === suite && Array.isArray(report.cases))
const save = () => {
  report.passed = report.cases.filter(test => test.ok).length
  report.costMicros = report.cases.reduce((n, test) => n + (test.costMicros ?? 0), 0)
  report.accepted = report.cases.length === 20 && report.passed >= 18
  writeFileSync(file + '.new', JSON.stringify(report, null, 2) + '\n')
  renameSync(file + '.new',file)
}
let phase = 'preflight', removed = 0
async function request(path, cookie = '', data, key) {
  const headers = { authorization:auth, cookie, Origin:origin, 'Content-Type':'application/json' }
  if (key) headers['Idempotency-Key'] = key
  const options = { headers, redirect:'error', ...(data && {method:'POST',body:JSON.stringify(data)}) }
  return local ? local.dispatchFetch(origin + path, options) :
    fetch(origin + path, { ...options, signal:AbortSignal.timeout(40000) })
}
async function json(path, cookie, data) {
  const res = await request(path, cookie, data)
  if (!res.ok) throw Error('HTTP ' + res.status)
  return res.json()
}

// Four independent creator fixtures each review a fixed set of five prompts.
// Stop the run on any limit, including a personal limit. Keep the campaign
// journal so a resumed run cannot automatically re-submit a paid case.
async function run() {
  if (live) {
    const bundle = readFileSync('dist-staging/index.html','utf8').match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1]
    if (!bundle || !(await (await request('/')).text()).includes(bundle)) throw Error('Deployment mismatch')
  }
  for (let start=0; start<20; start+=5) {
    const group=list.slice(start,start+5).filter(item => !report.cases.some(row => row.id===item.id))
    if (!group.length) continue
    const status = await json('/api/preview')
    if (report.cases.length >= limit || !status.enabled || !status.remaining) break
    phase='signup'
    const account={ username:'runner_'+randomBytes(6).toString('hex'),password:randomUUID() }
    const signup=await request('/api/signup','',account)
    if (!signup.ok) throw Error('HTTP ' + signup.status)
    const cookie=signup.headers.get('set-cookie').split(';')[0]
    try {
      phase='prepare baseline'
      const {game}=await json('/api/games',cookie,{draft})
      const path='/api/games/'+game.id
      const {game:release}=await json(path+'/publish',cookie,{version:1,visibility:'unlisted'})
      const share='/api'+release.live.path
      let proposal
      for (const item of group) {
        if (report.cases.length >= limit) break
        const quota=await json('/api/preview',cookie)
        if (!quota.enabled || !quota.remaining || !quota.personalRemaining) return
        const edit=item.id.startsWith('E')
        phase=item.id
        const row={ id:item.id, ok:false, outcome:'interrupted', time:new Date().toISOString() }
        report.cases.push(row)
        save()
        const reply=await request('/api/preview',cookie,{ prompt:item.prompt,
          ...(edit && {projectId:game.id,version:1}) },randomUUID())
        const data=await reply.json()
        row.http=reply.status
        row.remaining=data.remaining
        row.costMicros=data.receipt?.costMicros
        row.tokens=data.receipt?.tokens
        row.outcome='rejected'
        if (reply.ok) {
          const baseline=edit ? { ...cases.base,...item.expect } : item.expect
          const check=checkCourse(data.config)
          const expected=Object.entries(baseline).every(([field,value])=>data.config[field]===value)
          row.playable=check.ok
          row.relevant=expected && (!edit || (data.art===null && data.version===1))
          row.ok=row.playable && row.relevant
          row.outcome=row.ok?'pass':row.playable?'mismatch':'unplayable'
          if (edit && row.ok) proposal=data.config
        }
        save()
        console.log(item.id, row.outcome, 'HTTP',row.http,'remaining',row.remaining)
        if (![200,422].includes(reply.status) || !Number.isSafeInteger(row.costMicros) ||
          row.costMicros > 5000 || report.costMicros > 100000) throw Error('Stopped at provider or budget check')
      }
      phase='confirm draft isolation and apply'
      assert.equal((await json(path,cookie)).game.version,1)
      if (proposal) {
        const saved=await json(path,cookie,{version:1,draft:{...draft,config:proposal}})
        assert.equal(saved.game.version,2)
        assert(isDeepStrictEqual((await json(share)).game.config,cases.base))
        await json(path+'/publish',cookie,{version:2,visibility:'unlisted',expectedRelease:1})
        assert(isDeepStrictEqual((await json(share)).game.config,proposal))
      }
    } finally {
      const cleanup=await request('/api/account/delete',cookie,{password:account.password})
      if (!cleanup.ok) { phase='cleanup'; throw Error('Could not remove temporary creator') }
      removed++
    }
  }
}

try {
  await run()
  save()
  console.log('Runner evaluation',report.provider,report.passed+'/20 passed,',report.cases.length,
    'attempted, estimated USD', (report.costMicros/1e6).toFixed(6), 'temporary creators removed',removed)
  if (!live) assert.equal(simulated,20)
  if (!report.accepted) process.exitCode=2
} catch (error) {
  console.error('Runner evaluation stopped during',phase, 'at line', error.stack?.match(/runner-evaluation\.mjs:(\d+)/)?.[1],
    'temporary creators removed',removed)
  process.exitCode=1
} finally {
  await local?.dispose()
}
