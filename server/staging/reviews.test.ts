import { buildSync } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { afterAll, beforeAll, expect, test } from 'vitest'
import cases from '../../docs/qa/review-cases.json'
import type { AdminReview } from '../../src/admin-types'
import type { Game } from '../../src/catalog'
import { baseConfig } from '../../src/game/engine'
import type { Project } from '../../src/projects'
import type { ReviewEntry, ReviewPage } from '../../src/reviewTypes'

// Stub only the session and round gate. Run the real visibility, storage and
// moderation logic in one SQLite-backed Durable Object transaction per call.
let mf: Miniflare
beforeAll(async () => {
  const script = buildSync({
    bundle: true, write: false, format: 'esm', platform: 'browser', external: ['node:crypto'],
    stdin: { resolveDir: process.cwd(), contents: `
      import { games, initGames, removeUserGames } from './server/staging/games'
      import { initAdmin } from './server/staging/admin'
      import { initReviews, reviewPage, getAdminReviews, moderateReview } from './server/staging/reviews'
      export class ReviewFixture {
        constructor(ctx) {
          this.storage = ctx.storage
          const db = this.storage.sql
          db.exec('CREATE TABLE IF NOT EXISTS accounts (username TEXT PRIMARY KEY)')
          initAdmin(db)
          initGames(db)
          initReviews(db)
          initReviews(db)
        }
        async fetch(req) {
          const { actor, path, body, now, eligible, guest } = await req.json()
          const db = this.storage.sql
          return this.storage.transactionSync(() => {
            if(actor) db.exec('INSERT OR IGNORE INTO accounts VALUES(?)',actor)
            if(path === 'moderate') {
              return Response.json(moderateReview(db,body.id,body.revision,body.decision,now))
            }
            if(path === 'admin') return Response.json(getAdminReviews(db))
            if(path === 'suspend') {
              db.exec('INSERT INTO user_limits(username,suspended) VALUES(?,1)',actor)
              return Response.json(true)
            }
            if(path === 'block') {
              db.exec('INSERT INTO blocked_games SELECT id,visibility,live_version FROM projects WHERE id=?',body.id)
              return Response.json(true)
            }
            if(path === 'close') {
              removeUserGames(db,actor)
              db.exec('DELETE FROM accounts WHERE username=?',actor)
              return Response.json(true)
            }
            if(path.startsWith('feedback/')) return reviewPage(db,actor,path.slice(9),body??null,now,eligible,guest)
            return games(db,body ? 'POST':'GET',path,body,actor)
          })
        }
      }
      export default { fetch: (req, env) => env.DB.getByName(new URL(req.url).pathname).fetch(req) }
    ` },
  }).outputFiles[0].text
  mf = new Miniflare(convertV4MiniflareOptions({
    cf: false, modules: true, script, compatibilityDate: '2026-03-01', compatibilityFlags: ['nodejs_compat'],
    durableObjects: { DB: { className: 'ReviewFixture', useSQLite: true, unsafeUniqueKey: 'reviews' } },
  }))
  await mf.ready
}, 30000)
afterAll(async () => { await mf?.dispose() })

type Actor = string | null
const draft = { title: 'Rooftop Rush', description: 'Jump', prompt: 'private prompt', config: baseConfig }
const reference = ({id, revision}: ReviewEntry) => ({ id, revision })
function fixture() {
  let now = 1000000
  const url = 'https://local.invalid/' + crypto.randomUUID()
  const call = (actor: Actor, path: string, body?: object, eligible: number | null = null, guest = false) =>
    mf.dispatchFetch(url, { method:'POST', body:JSON.stringify({ actor, path, body, now:now++, eligible, guest }) })
  const read = async <T>(actor: Actor, path: string, body?: object) => {
    const res = await call(actor, path, body)
    expect(res.status).toBe(200)
    return await res.json() as T
  }
  const project = async (path: string, body?: object) => (await read<{game:Project}>('creator',path,body)).game
  const publish = async () => {
    const path = '/api/games/' + (await project('/api/games',{draft})).id
    const game = await project(path + '/publish',{visibility:'public',version:1})
    const slug = game.live!.path.slice(6)
    const { gameId } = await read<ReviewPage>(null,'feedback/'+slug)
    return { path, gameId, slug, id:game.id }
  }
  const admin = () => read<AdminReview[]>('admin','admin')
  const moderate = (review: ReviewEntry, decision: string) => read<boolean>('admin','moderate',{...reference(review),decision})
  const feedback = (slug: string, actor: Actor, body?: object, eligible: number | null = 1) =>
    call(actor,'feedback/'+slug,body,eligible)
  const view = (slug: string, actor: Actor = null) => read<ReviewPage>(actor,'feedback/'+slug)
  return { call, read, project, publish, admin, moderate, feedback, view }
}
function mutation(gameId: string, changes: object) {
  return { gameId, requestId:crypto.randomUUID(), ...changes }
}
function save(gameId: string, stars: number, text = '', target?: ReviewEntry) {
  return mutation(gameId, { action:'save', stars, text, ...(target && reference(target)) })
}

test('RV01–RV20 preserve the public rating lifecycle across releases, moderation and withdrawal', async () => {
  const { feedback, publish, project, read, view, admin, moderate } = fixture()
  const { path, slug, gameId } = await publish()
  const retry = crypto.randomUUID()
  for (const step of cases.steps) {
    const actor = step.actor === 'guest' ? null : step.actor
    const target = step.target ? (await admin()).find(r => r.author === step.target)! : null
    let result: string
    if (step.action === 'update_game') {
      await project(path,{version:1,draft:{...draft,title:'Rooftop Rush II'}})
      const published = await project(path+'/publish',{version:2,visibility:'public'})
      expect(published.live?.number).toBe(step.release)
      expect((await view(slug)).reviews.map(r=>r.release)).toEqual([1,1])
      result = 'updated'
    } else if (step.action === 'unlist' || step.action === 'relist') {
      const visibility = step.action === 'unlist' ? 'unlisted' : 'public'
      const changed = await project(path+'/publish',{version:2,visibility})
      result = changed.live!.visibility
      if (visibility === 'unlisted') {
        expect((await feedback(changed.live!.path.slice(6),null)).status).toBe(404)
        expect(changed.rating).toBeUndefined()
      }
    } else if (step.action === 'withdraw') {
      const withdrawn = await project(path+'/unpublish',{version:2})
      expect(withdrawn.live).toBeNull()
      result = 'withdrawn'
    } else if (step.action === 'hide' || step.action === 'restore') {
      expect(await moderate(target!,step.action)).toBe(true)
      result = step.action === 'hide' ? 'hidden' : 'restored'
    } else {
      const body = step.action === 'read' ? undefined : mutation(gameId, {
        action: ['post','edit'].includes(step.action) ? 'save' : step.action,
        stars:step.stars, text:step.text, ...(target && reference(target)),
        ...(step.request && { requestId:retry }), ...(step.action === 'report' && {reason:'other'}),
      })
      const response = await feedback(slug, actor, body,
        actor && cases.initial.signedInPlayersWithPublicRound.includes(actor) ? 1 : null)
      const success = {read:'ok',post:'replayed',edit:'updated',report:'reported',delete:'deleted'}
      const statuses: Record<number,string> = {
        200:success[step.action as keyof typeof success],201:'created',400:'invalid',401:'sign_in',403:'denied',404:'unavailable',
      }
      result = statuses[response.status]
    }
    expect(result,step.id).toBe(step.result)
    const response = await feedback(slug,null)
    const { games: listed } = await read<{ games: Game[] }>(null,'/api/explore')
    const { games: owned } = await read<{ games: Project[] }>('creator','/api/games')
    expect(response.status,step.id).toBe(step.summary ? 200 : 404)
    if (step.summary) {
      const [count,average,written] = step.summary
      const expected = { count,average,written }
      const page = await response.json() as ReviewPage
      expect(page.summary,step.id).toEqual(expected)
      expect(page.reviews).toHaveLength(written!)
      expect(page.reviews.every(r=>!!r.text)).toBe(true)
      expect(page.mine).toBeNull()
      expect(page.gameId).toBe(gameId)
      expect(JSON.stringify(page)).not.toMatch(/private prompt|@|reason|digest|reporter|requestId/)
      const playback = await read<{game: Game}>(null,'/api/play/'+slug)
      expect(playback.game.rating,step.id).toEqual(expected)
      expect(listed.find(game=>game.slug===slug)?.rating,step.id).toEqual(expected)
      expect(owned[0].rating,step.id).toEqual(expected)
    } else {
      expect(Object.keys(await response.json() as object)).toEqual(['error'])
      expect(listed.some(game=>game.slug===slug)).toBe(false)
      expect(owned[0].rating).toBeUndefined()
    }
  }
}, 30000)

test('Explore omits ratings for unlisted demos while their direct review pages still work', async () => {
  const { read, feedback, view } = fixture()
  for(const slug of ['rooftop-rush','coast-dash']) {
    expect((await feedback(slug,'alex',save('builtin-'+slug,4),1)).status).toBe(201)
    expect((await view(slug)).summary.count).toBe(1)
  }
  const { builtinRatings } = await read<{builtinRatings:Record<string, unknown>}>(null,'/api/explore')
  expect(Object.keys(builtinRatings)).toEqual(['rooftop-rush'])
})

test('a catalog rating requires an eligible player, whole stars and at most 500 characters of plain text', async () => {
  const { call, feedback, view, admin } = fixture()
  const slug = 'rooftop-rush', gameId = 'builtin-'+slug
  const post = (body:object, release:number|null=1) => feedback(slug,'alex',body,release)
  const valid = save(gameId,5)
  expect((await post(valid,null)).status).toBe(403)
  expect((await post(valid,2)).status).toBe(403)
  expect((await post({...valid,username:'sam'})).status).toBe(409)
  expect((await post({...valid,gameId:'other'})).status).toBe(409)
  for(const changed of [
    {stars:0},{stars:6},{stars:2.5},{stars:'5'},{stars:undefined},{text:null},{text:'x'.repeat(501)},
    {text:'bad\x00text'},{text:'bad\u202Etext'},{text:[]},{requestId:'invalid'},{id:crypto.randomUUID()},
  ]) expect((await post({...valid,...changed})).status).toBe(400)
  const body = save(gameId,3,' \n  ')
  expect((await post(body)).status).toBe(201)
  const first = await view(slug,'alex')
  expect(first.summary).toEqual({ count:1, average:3, written:0 })
  expect(first.reviews).toEqual([])
  expect(first.mine?.text).toBe('')
  const literal = '<em>Plain text & punctuation</em>'.padEnd(500,'x')
  expect((await post(save(gameId,4,literal,first.mine!),null)).status).toBe(200)
  expect((await view(slug)).reviews[0].text).toBe(literal)
  expect((await admin())[0].title).toBe('Rooftop Rush')
  await call('sam','suspend')
  expect((await feedback(slug,'sam',save(gameId,3))).status).toBe(403)
  const guest = await call(null,'feedback/'+slug,undefined,1,true)
  expect(await guest.json()).toMatchObject({guest:true,eligibleRelease:1,username:null,mine:null})
})

test('concurrent writes, replayed mutations and deleted accounts cannot multiply or restore votes', async () => {
  const { feedback, view, publish, call, admin } = fixture()
  const {slug,gameId} = await publish()
  const post = (body:object) => feedback(slug,'alex',body)
  const inputs = [save(gameId,1,'first'),save(gameId,5,'second')]
  const results = await Promise.all(inputs.map(post))
  expect(results.map(r=>r.status).sort()).toEqual([201,409])
  const winner = inputs[results.findIndex(r=>r.status===201)]
  const review = (await view(slug,'alex')).mine!
  const update = save(gameId,3,'new',review)
  const edits = await Promise.all([post(update),post(save(gameId,2,'other',review))])
  expect(edits.map(r=>r.status).sort()).toEqual([200,409])
  const latest = (await view(slug,'alex')).mine!
  expect(latest.revision).toBe(2)
  expect((await post({...winner,stars:4})).status).toBe(409)
  expect((await post(winner)).status).toBe(200)
  expect((await view(slug,'alex')).mine).toEqual(latest)
  const del = mutation(gameId,{action:'delete',...reference(latest)})
  expect((await feedback(slug,'sam',del)).status).toBe(403)
  expect((await post(del)).status).toBe(200)
  expect((await post(winner)).status).toBe(200)
  expect((await view(slug)).summary.count).toBe(0)
  await post(save(gameId,4))
  expect((await post(del)).status).toBe(200)
  expect((await view(slug)).summary.count).toBe(1)
  await call('alex','close')
  expect((await view(slug,'alex')).mine).toBeNull()
  expect((await post(save(gameId,5))).status).toBe(201)
  await call('creator','close')
  expect(await admin()).toEqual([])
  expect((await feedback(slug,null)).status).toBe(404)
})

test('reports are private, unique per reporter, independently dismissible and safe against stale moderation', async () => {
  const { feedback, view, publish, project, admin, moderate, call } = fixture()
  const {slug,gameId,path,id} = await publish()
  await feedback(slug,'alex',save(gameId,2,'Needs work.'))
  const review = (await view(slug)).reviews[0]
  const report = mutation(gameId,{action:'report',reason:'spam',...reference(review)})
  expect((await feedback(slug,'alex',report)).status).toBe(403)
  expect((await feedback(slug,'sam',{...report,reason:'invalid'})).status).toBe(400)
  expect((await feedback(slug,null,report)).status).toBe(401)
  await feedback(slug,'creator',report,null)
  await feedback(slug,'creator',{...report,requestId:crypto.randomUUID()},null)
  expect((await view(slug,'creator')).reviews[0].reported).toBe(true)
  expect((await view(slug)).reviews[0]).not.toHaveProperty('reported')
  expect((await admin())[0]).toMatchObject({reports:1,reasons:['spam']})
  expect(await moderate(review,'dismiss')).toBe(true)
  expect(await moderate(review,'hide')).toBe(false)
  await feedback(slug,'creator',report,null)
  expect((await admin())[0].reports).toBe(0)
  const fresh = (await view(slug)).reviews[0]
  expect(await moderate(fresh,'hide')).toBe(true)
  const hidden = await view(slug,'alex')
  expect(hidden.hidden).toBe(true)
  expect(hidden.summary).toEqual({count:0,average:null,written:0})
  expect((await feedback(slug,'alex',save(gameId,4,'edited',hidden.mine!))).status).toBe(403)
  await project(path,{version:1,draft})
  await project(path+'/publish',{version:2,visibility:'public'})
  expect((await view(slug)).reviews).toEqual([])
  expect(await moderate(hidden.mine!,'restore')).toBe(true)
  const restored = (await view(slug)).reviews[0]
  expect(restored.release).toBe(1)
  await feedback(slug,'alex',save(gameId,4,'Much better',restored),2)
  expect((await view(slug)).reviews[0].release).toBe(2)
  await call('admin','block',{id})
  expect((await feedback(slug,null)).status).toBe(404)
  expect((await feedback(slug,'sam',save(gameId,3))).status).toBe(404)
  expect((await view('rooftop-rush')).summary.count).toBe(0)
})

test('public pagination keeps full counts, own entries and the older moderation queue intact', async () => {
  const { feedback, view, admin, moderate, call } = fixture()
  const slug = 'rooftop-rush', gameId = 'builtin-'+slug
  const submit = (name:string) => feedback(slug,name,save(gameId,4,'Review by '+name))
  await submit('first')
  await submit('second')
  const first = (await view(slug,'first')).mine!
  const second = (await view(slug,'second')).mine!
  expect(await moderate(first,'hide')).toBe(true)
  await feedback(slug,'sam',mutation(gameId,{action:'report',...reference(second),reason:'harassment'}))
  // Process in small batches to avoid exceeding workerd's dispatch limits.
  for (let i=0;i<100;i+=10) {
    const responses = await Promise.all(Array.from({length:10},(_,n)=>submit('runner'+(i+n))))
    expect(responses.every(r=>r.status===201)).toBe(true)
  }
  const page = await view(slug,'second')
  expect(page.reviews).toHaveLength(50)
  expect(page.reviews.some(r=>r.author==='second')).toBe(false)
  expect(page.mine?.id).toBe(second.id)
  expect(page.summary).toEqual({count:101,average:4,written:101})
  const queue = await admin()
  expect(queue).toHaveLength(102)
  expect(queue[0]).toMatchObject({author:'second',reports:1,reasons:['harassment']})
  expect(queue[1]).toMatchObject({author:'first',hidden:true})
  await call('sam','close')
  expect((await admin())[0]).toMatchObject({author:'first',reports:0})
  expect(await moderate(queue[1],'restore')).toBe(true)
  expect((await view(slug)).summary.count).toBe(102)
  expect(await admin()).toHaveLength(100)
}, 20000)
