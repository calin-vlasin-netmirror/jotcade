import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { convertV4MiniflareOptions, Miniflare, Response } from 'miniflare'
import { TOTP } from 'otpauth'

// Disposable, isolated fixtures. This script deliberately has no remote mode.
const httpUser = 'fixture'
const httpPassword = randomUUID()
const owner = { username: 'test_owner', password: randomUUID() }
const creator = { username: 'test_creator', password: randomUUID() }
const code = randomBytes(24).toString('base64url')
const encryptionKey = randomBytes(32).toString('hex')
const fakeKey = randomUUID()
const secret = text => JSON.stringify({
  digest: createHash('sha256').update(text).digest('hex'), expiresAt: Date.now() + 300000,
})
const draft = {
  title: 'Sunset Sprint', description: 'Collect as many coins as you can.', prompt: 'Private fixture idea',
  config: {
    player: 'fox', scene: 'rooftops', lighting: 'sunset', jumpCount: 1, speed: 'normal',
    obstacles: 'normal', collectible: 'coin', pointsPerItem: 10, durationSeconds: 60, seed: 42,
  },
}
let calls = 0
let unexpected = 0
let upstreamFailure = false
let phase = 'local HTTPS setup'
const fakeProvider = async request => {
  // The free content check. The marker word stands for something it notices.
  if (request.url === 'https://api.openai.com/v1/moderations' && request.method === 'POST' &&
      request.headers.get('Authorization') === 'Bearer ' + fakeKey) {
    const { input } = await request.json()
    return Response.json({ results: input.map(text => ({ category_scores: { sexual: String(text).includes('REDTEXT') ? 0.92 : 0.01 } })) })
  }
  if (request.url !== 'https://api.openai.com/v1/responses' || request.method !== 'POST' ||
      request.headers.get('Authorization') !== 'Bearer ' + fakeKey) {
    unexpected++
    return new Response(null, { status: 403 })
  }
  calls++
  if (upstreamFailure) return Response.json({ error: { message: 'Transient fixture failure' } }, { status: 502 })
  const config = { supported: true, jumpCount: 1, speed: 'normal', obstacles: 'normal', pointsPerItem: 10, durationSeconds: 60 }
  return Response.json({
    status: 'completed', usage: { input_tokens: 800, input_tokens_details: { cached_tokens: 100 }, output_tokens: 70 },
    output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(config) }] }],
  })
}
const settings = (site, ...workers) => convertV4MiniflareOptions({
  host: '127.0.0.1', https: true, port: 0, cf: false,
  workers: [{
    name: 'site', modules: true, compatibilityDate: '2026-03-01', compatibilityFlags: ['nodejs_compat'],
    outboundService: () => { unexpected++; return new Response(null, { status: 403 }) },
    ...site,
  }, ...workers],
})
const local = new Miniflare(settings({ script: 'export default { fetch() { return Response.error() } }' }))
let browser
try {
  const { origin } = await local.ready
  assert(/^https:\/\/127\.0\.0\.1:\d+$/.test(origin))
  // Seed a completed round only in this disposable admin fixture. The separate
  // player flow tests the real round gate and sign-in handoff.
  const fixture = `
    export class AdminFixture extends StudioStore {
      constructor(ctx, env) {
        super(ctx, env)
        this.db = ctx.storage.sql
      }
      async fetch(req) {
        const result = await super.fetch(req)
        // The store is asked twice: before and after the password is worked out.
        if (new URL(req.url).pathname === '/api/player/signup' && result.ok &&
            this.db.exec("SELECT 1 FROM accounts WHERE username='only_player'").toArray().length) {
          this.db.exec('INSERT OR IGNORE INTO review_eligibility(username,game,release) VALUES(?,?,?)',
            'only_player','builtin-rooftop-rush',1)
          // Three coin sales, as Stripe reports them, for the tax table.
          const at=Date.now()-3600000
          for(const [i,country,sku,amount,tax,refunded,dispute,coins] of [[1,'RO','creator',1299,225,0,'',1500],[2,'DE','pack',499,80,250,'',249],[3,'BR','pack',499,0,0,'open',500]]){
            const token='00000000-0000-4000-8000-00000000000'+i,receipt='cs_test_fixture'+i
            this.db.exec("INSERT INTO studio_orders(token,owner,sku,mode,created,customer,closed,seller) VALUES(?,?,?,'test',?,?,1,'managed')",token,'test_creator',sku,at,'cus_'+i)
            this.db.exec('INSERT INTO studio_grants VALUES(?,?,?,?,?,?,?,?)',receipt,token,amount,coins,at,at+86400000,dispute?1:0,'pi_'+i)
            this.db.exec('INSERT INTO coin_sales VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',receipt,'pi_'+i,coins,amount,tax,country,refunded,dispute,at,
              'eur',Math.round(amount*.9),Math.round((amount*.064+30+tax)*.9),Math.round(tax*.9))
          }
        }
        return result
      }
    }
  `
  await local.setOptions(settings({
    script: readFileSync('.tmp/worker/site.js', 'utf8').replaceAll('https://staging.jotcade.com', origin) + fixture,
    bindings: {
      STAGING_LOGIN: secret(httpUser + ':' + httpPassword),
      ADMIN_BOOTSTRAP: secret(code),
      ADMIN_MFA_KEY: encryptionKey,
      MODERATION: 'on',
      ...(process.argv.includes('--coins') ? { STUDIO_COINS: 'on' } : {}),
    },
    assets: {
      directory: 'dist-staging', binding: 'ASSETS', run_worker_first: true,
      routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: true },
      assetConfig: { html_handling: 'none' },
    },
    durableObjects: { STUDIO: { className: 'AdminFixture', useSQLite: true, unsafeUniqueKey: 'adm' } },
    serviceBindings: { GENERATOR: 'ai' },
  }, {
    name: 'ai', modules: true, compatibilityDate: '2026-03-01', compatibilityFlags:['nodejs_compat'], scriptPath: '.tmp/worker-ai/ai.js',
    bindings: { OPENAI_API_KEY: fakeKey },
    durableObjects: { PREVIEW_QUOTA: { className: 'StagingQuota', useSQLite: true, unsafeUniqueKey: 'quo' } },
    outboundService: fakeProvider,
  }))
  assert.equal((await local.ready).origin, origin)
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = '0'
  }
  const { chromium } = await import('playwright')
  browser = await chromium.launch()
  const options = { baseURL: origin, ignoreHTTPSErrors: true, serviceWorkers: 'block' }
  const protectedOptions = {
    ...options, httpCredentials: { username: httpUser, password: httpPassword, origin, send: 'always' },
  }
  const anonymous = await browser.newContext(options)
  const member = await browser.newContext(protectedOptions)
  const admin = await browser.newContext({ ...protectedOptions, viewport: { width: 1440, height: 900 }, hasTouch: true })
  admin.setDefaultTimeout(12000)
  admin.on('weberror', () => unexpected++)
  await admin.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue()
    unexpected++
    return route.abort()
  })
  const get = (ctx, path) => ctx.request.get(path, { maxRedirects: 0 })
  const post = (ctx, path, data, headers = {}) =>
    ctx.request.post(path, { data, maxRedirects: 0, headers: { Origin: origin, ...headers } })
  const accepted = async promise => {
    const response = await promise
    assert(response.ok(), 'Rejected with status ' + response.status())
    return response.json()
  }
  const denied = async (promise, statuses = [401, 403]) => {
    const response = await promise
    assert(statuses.includes(response.status()), 'Unexpected status ' + response.status())
  }
  const readAdmin = () => accepted(get(admin, '/api/admin'))
  const pause = { action: 'pause', paused: true, reason: 'Testing the emergency switch' }
  const generate = (context = member) => post(context, '/api/preview', { prompt: draft.prompt }, { 'Idempotency-Key': randomUUID() })

  phase = 'guest, ordinary creator and pre-MFA authorization'
  await denied(get(anonymous, '/admin'))
  await denied(get(anonymous, '/api/admin'))
  await denied(get(admin, '/api/admin'))
  await denied(post(admin, '/api/admin', pause))
  const page = await admin.newPage()
  const heading = name => page.getByRole('heading', { name, exact: true })
  await page.goto('/admin')
  await heading('Sign in to continue').waitFor()
  await accepted(post(member, '/api/signup', creator))
  await denied(get(member, '/api/admin'))
  await denied(post(member, '/api/admin', pause))
  await denied(post(member, '/api/admin/activate', { code: 'x'.repeat(32), password: creator.password }), [403])
  await accepted(post(admin, '/api/signup', owner))
  await denied(get(admin, '/api/admin'))
  const beforeEnrollment = await admin.cookies(origin)

  phase = 'publish a release, then edit its private draft'
  const { game } = await accepted(post(member, '/api/games', { draft }))
  const path = '/api/games/' + game.id
  const { game: released } = await accepted(post(member, path + '/publish', { visibility: 'public', version: 1 }))
  const play = '/api' + released.live.path
  const privateTitle = 'Unpublished revision'
  await accepted(post(member, path, { draft: { ...draft, title: privateTitle }, version: 1 }))
  const listed = async () => (await accepted(get(anonymous, '/api/explore'))).games.some(item => item.title === draft.title)
  assert.equal(released.live.visibility, 'unlisted')
  assert.equal(released.review.state, 'listing')
  assert(!await listed())

  phase = 'owner enrollment and initial MFA'
  const button = (root, name) => root.getByRole('button', { name, exact: true })
  const field = (root, name) => root.getByLabel(name, { exact: true })
  const fits = async () => {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Horizontal overflow')
  }
  await page.goto('/admin')
  await field(page, 'Activation code').fill(code)
  await field(page, 'Password').fill(owner.password)
  await button(page, 'Set up authenticator').click()
  const setupKey = (await field(page, 'Setup key').inputValue()).replaceAll(' ', '')
  const totp = new TOTP({ secret: setupKey })
  await denied(get(admin, '/api/admin'))
  const token = totp.generate()
  await field(page, 'Authenticator code').fill(token)
  await button(page, 'Verify code').click()
  await heading('Overview').waitFor()
  await fits()
  if (process.argv.includes('--screenshots')) {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({path:'.tmp/admin-overview.png'})
  }
  const data = await readAdmin()
  assert.equal(data.username, owner.username)
  assert.equal((await accepted(get(admin, '/api/session'))).owner, true)
  assert.equal((await accepted(get(member, '/api/session'))).owner, undefined)
  const home = await admin.newPage()
  await home.goto('/')
  await home.getByRole('link',{ name:'Super Admin' }).waitFor()
  await home.close()
  assert.equal(data.provider.enabled, true)
  assert.equal(data.games.length, 1)
  assert.equal(data.games[0].title, draft.title)
  const second = await browser.newContext(protectedOptions)
  await second.addCookies(beforeEnrollment)
  assert.equal((await accepted(get(second, '/api/session'))).username, null)
  await accepted(post(second, '/api/login', owner))
  assert.equal((await accepted(get(second, '/api/admin/session'))).step, 'verify')
  await denied(get(second, '/api/admin'))
  await denied(post(second, '/api/admin/verify', { password: owner.password, token }), [409])
  await denied(get(second, '/api/admin'))
  await second.close()
  assert.equal((await accepted(get(member, '/api/admin/session'))).step, 'denied')
  await denied(post(member, '/api/admin/activate', { code, password: creator.password }), [403])
  await denied(post(admin, '/api/admin', pause, { Origin: 'https://untrusted.invalid' }))
  await denied(post(admin, '/api/admin', { ...pause, reason: '' }), [400,422])
  await denied(post(admin, '/api/admin', {
    action: 'suspend', username: owner.username, suspended: true, reason: 'Owner cannot suspend self',
  }))
  await denied(post(admin, '/api/admin', {
    action: 'budget', dailyMicros: 90000, monthlyMicros: 80000, defaultAllowance: 5, reason: 'Invalid budget',
  }), [400,422])
  assert.equal((await readAdmin()).policy.paused, false)

  // The navigation collapses into a drawer at tablet and phone widths.
  const nav = async name => {
    if (!(await button(page, name).isVisible())) await button(page, 'Menu').click()
    await button(page, name).click()
    await heading(name).waitFor()
    await fits()
  }
  const dialog = page.getByRole('dialog')
  const confirm = async reason => {
    assert(await button(dialog, 'Confirm').isDisabled())
    await field(dialog, 'Reason').fill(reason)
    await fits()
    await button(dialog, 'Confirm').click()
    await dialog.waitFor({ state: 'hidden' })
  }
  phase = 'alert address'
  assert.equal((await readAdmin()).alerts.email, null)
  await field(page, 'Address for alerts').fill('ops@example.invalid')
  await button(page, 'Save and send a test').click()
  await confirm('Hear about problems')
  await button(page, 'Turn off').waitFor()
  await fits()
  if (process.argv.includes('--screenshots')) await page.screenshot({path:'.tmp/admin-alerts.png'})
  assert.equal((await readAdmin()).alerts.email, 'ops@example.invalid')
  await button(page, 'Turn off').click()
  await confirm('Test address only')
  assert.equal((await readAdmin()).alerts.email, null)
  phase = 'invitations'
  await nav('Users')
  const invitations = page.locator('.admin-invites')
  await field(invitations,'Who is it for?').fill('First studio')
  await button(invitations,'Create code').click()
  await confirm('Pilot invitation')
  const invited = (await invitations.locator('.admin-code').textContent()).trim()
  assert.match(invited,/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)
  await fits()
  if (process.argv.includes('--screenshots')) await page.screenshot({path:'.tmp/admin-invites.png'})
  // The code appears once. Reading the console again never returns it.
  assert(!JSON.stringify(await readAdmin()).includes(invited))
  await button(page,'Refresh dashboard').click()
  await page.getByText('Dashboard updated.',{exact:true}).waitFor()
  assert.equal(await invitations.locator('.admin-code').count(),0)
  await invitations.getByText('1 invitation, 0 used').click()
  await button(invitations,'Cancel').click()
  await confirm('No longer needed')
  assert.deepEqual((await readAdmin()).invites,[])

  phase = 'approve a game for Explore and decline one the check noticed'
  const flaggedDraft = { ...draft, title: 'Second try', description: 'A REDTEXT line' }
  const { game: second2 } = await accepted(post(member, '/api/games', { draft: flaggedDraft }))
  const { game: heldGame } = await accepted(post(member, '/api/games/' + second2.id + '/publish', { visibility: 'unlisted', version: 1 }))
  assert.equal(heldGame.live, null)
  await button(page,'Refresh dashboard').click()
  await page.getByText('Dashboard updated.',{exact:true}).waitFor()
  await nav('Approvals')
  const waitingGame = page.getByRole('article').filter({hasText:draft.title})
  const noticed = page.getByRole('article').filter({hasText:'Second try'})
  await noticed.getByText('A REDTEXT line').waitFor()
  await fits()
  if (process.argv.includes('--screenshots')) await page.screenshot({path:'.tmp/admin-approvals.png'})
  await button(noticed,'Play game').click()
  await page.locator('.admin-preview canvas, .admin-preview button').first().waitFor()
  if (process.argv.includes('--screenshots')) await page.screenshot({path:'.tmp/admin-held-game.png'})
  await page.locator('.admin-preview').getByRole('button',{name:'Back',exact:true}).first().click()
  await heading('Waiting for you').waitFor()
  await page.setViewportSize({width:360,height:780})
  await fits()
  if (process.argv.includes('--screenshots')) await page.screenshot({path:'.tmp/admin-approvals-phone.png'})
  await button(noticed,'Decline').click()
  await confirm('Remove the adult line')
  await noticed.waitFor({state:'detached'})
  await button(waitingGame,'Approve').click()
  await confirm('Fine for everyone')
  await page.getByText('Nothing is waiting.').waitFor()
  assert(await listed())
  // The link from before the approval still opens the game.
  const approvedSlug = (await accepted(get(anonymous, play))).game.slug
  const memberPage = await member.newPage()
  await memberPage.goto('/my-games')
  await memberPage.getByText('Reason: Remove the adult line').waitFor()
  if (process.argv.includes('--screenshots')) await memberPage.screenshot({path:'.tmp/my-games-declined.png'})
  await memberPage.close()
  await page.setViewportSize({ width: 1440, height: 900 })
  await accepted(post(member, '/api/games/manage', { action:'trash', targets:(await accepted(get(member,'/api/games/manage'))).games.filter(g=>g.id===second2.id).map(({id,token})=>({id,token})) }))
  await button(page,'Refresh dashboard').click()
  await page.getByText('Dashboard updated.',{exact:true}).waitFor()
  await nav('Overview')

  phase = 'budget changes, phone pause and tablet resume'
  const playerContext = await browser.newContext(protectedOptions)
  const playerAccount = { username:'only_player',password:randomUUID() }
  await accepted(post(playerContext, '/api/player/signup',playerAccount))
  await denied(get(playerContext, '/api/games'))
  await denied(generate(playerContext), [401])
  assert.equal((await readAdmin()).users.find(user=>user.username===playerAccount.username).creator,false)

  phase = 'review reports and private game issues'
  const reviewPath = '/api/reviews/rooftop-rush'
  const readReviews = () => accepted(get(anonymous,reviewPath))
  const { gameId } = await readReviews()
  const comment = 'The last jump needs more space.'
  const issueText = 'Touch controls stop responding on the last rooftop.'
  const { mine } = await accepted(post(playerContext,reviewPath,{
    action:'save', requestId:randomUUID(),gameId,stars:3,text:comment,
  }))
  const report = (ctx, revision) => accepted(post(ctx,reviewPath,{
    action:'report',requestId:randomUUID(),gameId,id:mine.id,revision,reason:'spam',
  }))
  await report(member,mine.revision)
  await accepted(post(anonymous,reviewPath+'/issue',{requestId:randomUUID(),text:issueText}))
  const moderation = { action:'moderateReview',id:mine.id,revision:mine.revision,decision:'hide',reason:'UI fixture' }
  await denied(post(member,'/api/admin',moderation))
  await denied(post(admin,'/api/admin',{...moderation,reason:''}),[400])
  await denied(post(admin,'/api/admin',{...moderation,decision:'delete'}),[400])
  const open = await readAdmin()
  assert.equal(open.reviews.length,1)
  assert.deepEqual(open.reviews[0].reasons,['spam'])
  assert.equal(open.issues[0].text,issueText)
  const closeIssue = {action:'resolveIssue',id:open.issues[0].id,reason:'Resolved in fixture'}
  await denied(post(member,'/api/admin',closeIssue))
  await denied(post(admin,'/api/admin',{...closeIssue,reason:''}),[400])
  const visibleScore = { count:1, average:3, written:1 }
  assert.deepEqual((await readReviews()).summary,visibleScore)
  assert(!JSON.stringify(await readReviews()).includes(issueText))
  await button(page,'Refresh dashboard').click()
  await page.getByText('Dashboard updated.',{exact:true}).waitFor()
  await nav('Reports')
  const reported = page.getByRole('article').filter({hasText:comment})
  await reported.getByText('Spam',{exact:true}).waitFor()
  await field(page,'Search reports').fill('no matching text')
  assert.equal(await reported.count(),0)
  await field(page,'Search reports').fill('rooftop')
  await fits()
  if(process.argv.includes('--screenshots')) await page.screenshot({path:'.tmp/admin-reports.png'})
  await button(reported,'Dismiss').click()
  await confirm('Dismiss inaccurate spam report')
  await page.getByText('No matches. Try another search.',{exact:true}).waitFor()
  assert.equal((await readAdmin()).reviews[0].reports,0)
  const afterDismiss = await readReviews()
  assert.deepEqual(afterDismiss.summary,visibleScore)
  await denied(post(admin,'/api/admin',moderation),[409])
  await report(member,afterDismiss.reviews[0].revision)

  phase = 'mobile hide and tablet restore'
  await page.setViewportSize({width:360,height:780})
  await field(page,'Search reports').fill('')
  await button(page,'Refresh dashboard').click()
  await button(reported,'Hide review').waitFor()
  await fits()
  await button(reported,'Hide review').click()
  await confirm('Hide this reported review')
  const hidden = await readReviews()
  assert.deepEqual(hidden.summary,{count:0,average:null,written:0})
  assert.equal(hidden.reviews.length,0)
  await button(page,'Hidden').click()
  await button(reported,'Restore review').waitFor()
  await fits()
  await page.setViewportSize({width:820,height:1180})
  await button(reported,'Restore review').click()
  await confirm('Restore this cleared review')
  assert.deepEqual((await readReviews()).summary,visibleScore)
  await button(page,'Recent').click()
  await button(reported,'Hide review').waitFor()
  await fits()
  await button(page,'Game issues').click()
  const issue = page.getByRole('article').filter({hasText:issueText})
  await button(issue,'Resolve issue').click()
  await confirm('Addressed the game issue')
  await page.getByText('No open game issues.',{exact:true}).waitFor()
  await denied(post(admin,'/api/admin',closeIssue),[409])
  const moderated = await readAdmin()
  assert.equal(moderated.issues.length,0)
  assert.equal(moderated.reviews[0].reports,0)
  assert.deepEqual((await readReviews()).summary,visibleScore)
  for(const reason of ['Dismiss inaccurate spam report','Hide this reported review','Restore this cleared review','Addressed the game issue']){
    assert.equal(moderated.audit.filter(item=>item.reason===reason && item.actor===owner.username).length,1)
  }
  assert(!JSON.stringify(moderated.audit).includes(comment))
  assert(!JSON.stringify(moderated.audit).includes(issueText))
  assert.equal(calls,0)
  phase = 'moderator sales hold and independent release'
  const salesReport = 'The description does not match the public version.'
  await accepted(post(anonymous,'/api/reviews/'+approvedSlug+'/issue',{
    requestId:randomUUID(),topic:'fraud',text:salesReport,release:released.live.number,
  }))
  const pendingReport=(await readAdmin()).issues[0]
  assert.equal(pendingReport.current,true)
  await denied(post(member,'/api/admin',{action:'issueDecision',decision:'pauseSales',id:pendingReport.id,reason:'Denied fixture'}))
  await button(page,'Refresh dashboard').click()
  const listingIssue=page.getByRole('article').filter({hasText:salesReport})
  await listingIssue.getByText('Scam, cheating or suspicious purchase',{exact:true}).waitFor()
  await page.setViewportSize({width:390,height:844})
  await fits()
  await button(listingIssue,'Pause sales').click()
  await confirm('Check the listing first')
  await listingIssue.getByText('Sales paused',{exact:true}).waitFor()
  assert(await listed())
  await button(listingIssue,'Resolve issue').click()
  await confirm('Reviewed the reported listing')
  assert.equal((await readAdmin()).tradeHolds.length,1)
  await button(page,'Sales holds').click()
  await fits()
  await button(page,'Release hold').click()
  await confirm('Listing review finished')
  await page.getByText('No active sales holds.',{exact:true}).waitFor()
  assert.equal((await readAdmin()).tradeHolds.length,0)
  assert(!JSON.stringify((await readAdmin()).audit).includes(salesReport))
  await page.setViewportSize({width:1440,height:900})
  phase = 'budget changes, phone pause and tablet resume'
  await nav('AI & Usage')
  if (process.argv.includes('--screenshots')) {
    await page.setViewportSize({width:390,height:844})
    await page.screenshot({path:'.tmp/admin-usage.png',fullPage:true})
    await page.setViewportSize({width:1440,height:900})
  }
  await field(page, 'Daily budget').fill('0.07')
  await page.setViewportSize({ width: 390, height: 844 })
  await button(page, 'Pause generation').click()
  await confirm(pause.reason)
  assert.equal((await readAdmin()).policy.paused, true)
  await denied(generate(), [503])
  assert.equal(calls, 0)
  await accepted(get(anonymous, play))
  assert.equal(Number(await field(page, 'Daily budget').inputValue()), 0.07)
  await page.setViewportSize({ width: 820, height: 1180 })
  await field(page, 'Monthly budget').fill('1.50')
  await field(page, 'Generations per user per day').fill('3')
  await button(page, 'Save changes').click()
  await confirm('Lower the staging spend cap')
  const saved = (await readAdmin()).policy
  assert.equal(saved.dailyMicros, 70000)
  assert.equal(saved.monthlyMicros, 1500000)
  assert.equal(saved.defaultAllowance, 3)
  assert.equal(saved.paused, true)
  await button(page, 'Resume generation').click()
  await confirm('Resume under the new caps')

  phase = 'creator-specific allowance and token metering'
  await nav('Users')
  await field(page, 'Search users').fill(playerAccount.username)
  const playerRow=page.locator('article').filter({hasText:playerAccount.username})
  await playerRow.getByText('Player',{exact:true}).waitFor()
  assert.equal(await button(playerRow,'Set allowance').count(),0)
  await button(playerRow,'Suspend').click()
  await confirm('Check player access control')
  assert.equal((await accepted(get(playerContext,'/api/player/session'))).player,null)
  await denied(post(playerContext,'/api/player/login',playerAccount),[403])
  await button(playerRow,'Reactivate').click()
  await confirm('Restore player access')
  await accepted(post(playerContext,'/api/player/login',playerAccount))
  await accepted(post(playerContext,'/api/player/account/delete',{password:playerAccount.password}))
  await playerContext.close()
  await field(page, 'Search users').fill(creator.username)
  const userRows = page.locator('.admin-list > article')
  const user = userRows.filter({ hasText: creator.username })
  await user.waitFor()
  assert.equal(await userRows.count(), 1)
  await button(user, 'Set allowance').click()
  await field(dialog, 'Daily allowance').fill('1')
  await confirm('Limit one creator to one game')
  const result = await accepted(generate())
  assert(!('usage' in result))
  assert.deepEqual(result.receipt,{ tokens:870, costMicros:848 })
  assert.equal(result.personalRemaining,0)
  await denied(generate(), [429])
  assert.equal((await accepted(get(member, '/api/preview'))).personalRemaining, 0)
  const metered = await readAdmin()
  assert.equal(calls, 1)
  assert.equal(metered.usage.today.inputTokens, 800)
  assert.equal(metered.usage.today.cachedTokens, 100)
  assert.equal(metered.usage.today.outputTokens, 70)
  assert.equal(metered.usage.today.successes, 1)
  // 700 regular + 100 cached input tokens and 70 output tokens at the staging rate table.
  assert.equal(metered.usage.today.costMicros, 848)
  assert.equal(metered.usage.today.heldMicros, 0)
  assert.equal(metered.users.find(u => u.username === creator.username).used, 1)

  phase = 'suspension and reactivation'
  await button(user, 'Suspend').click()
  await confirm('Suspend this fixture account')
  await denied(get(member, '/api/games'))
  await denied(post(member, '/api/login', creator))
  await accepted(get(anonymous, play))
  await button(user, 'Reactivate').click()
  await confirm('Restore this fixture account')
  await accepted(post(member, '/api/login', creator))
  await accepted(get(member, path))
  await denied(get(member, '/api/admin'))

  phase = 'game moderation on mobile'
  await page.setViewportSize({ width: 390, height: 844 })
  await nav('Games')
  const row = page.locator('article').filter({ hasText: draft.title })
  await button(row, 'Block').click()
  await confirm('Block the published test game')
  await denied(get(anonymous, play), [404])
  assert.equal(await listed(), false)
  await denied(post(member, path + '/publish', { visibility: 'public', version: 2 }), [403])
  await button(row, 'Restore').click()
  await confirm('Restore the approved version')
  assert.equal((await accepted(get(anonymous, play))).game.title, draft.title)
  assert(await listed())

  phase = 'uncertain provider charge and reconciliation'
  upstreamFailure = true
  await denied(generate(admin), [502])
  assert.equal(calls, 2)
  const held = await readAdmin()
  assert.equal(held.usage.today.failures, 1)
  assert.equal(held.usage.today.heldMicros, 5000)
  assert.equal(held.usage.review.length, 1)
  assert.equal(held.users.find(u => u.username === owner.username).used, 0)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.reload()
  await heading('Overview').waitFor()
  await nav('AI & Usage')
  await button(page, 'Reconcile').click()
  await field(dialog, 'Confirmed cost (USD)').fill('0.0002')
  await confirm('Resolve the simulated uncertain charge')
  await denied(post(admin, '/api/admin', {
    action: 'reconcile', id: held.usage.review[0].id, actualMicros: 300, reason: 'Duplicate change',
  }), [409])

  phase = 'spending cap enforcement'
  await field(page, 'Daily budget').fill('0.005')
  await button(page, 'Save changes').click()
  await confirm('Protect the remaining budget')
  await denied(generate(admin), [429])
  assert.equal(calls, 2)

  phase = 'audit trail and private data boundaries'
  await nav('Audit log')
  await field(page, 'Search audit log').fill(pause.reason)
  await page.getByText(pause.reason, { exact: true }).waitFor()
  const updated = await readAdmin()
  assert.equal(updated.usage.review.length, 0)
  assert.equal(updated.usage.today.heldMicros, 0)
  assert.equal(updated.usage.today.costMicros, 1048)
  for (const reason of [pause.reason, 'Lower the staging spend cap', 'Limit one creator to one game',
    'Suspend this fixture account', 'Block the published test game', 'Restore the approved version',
    'Resolve the simulated uncertain charge']) {
    assert.equal(updated.audit.filter(item => item.reason === reason && item.actor === owner.username).length, 1)
  }
  for (const value of [setupKey, encryptionKey, fakeKey, code, draft.prompt, privateTitle, owner.password, creator.password]) {
    assert(!JSON.stringify(updated).includes(value))
  }

  phase = 'owner finance summary and mobile attribution'
  const financeQuery = { action: 'finance', period: 'all' }
  await denied(post(member, '/api/admin', financeQuery))
  const ledger = await accepted(post(admin, '/api/admin', financeQuery))
  assert.equal(ledger.sales.live.platformCents, 0)
  assert.equal(ledger.usage.costMicros, 1048)
  assert.equal(ledger.usage.failedMicros, 200)
  assert.equal(ledger.usage.unassignedRequests, 2)
  assert.equal(ledger.accounts.length, 2)
  assert.equal(ledger.games.length, 0)
  for (const value of [setupKey, encryptionKey, fakeKey, draft.prompt, privateTitle, owner.password, creator.password]) {
    assert(!JSON.stringify(ledger).includes(value))
  }
  await nav('Finance')
  await heading('Sales by payment mode').waitFor()
  await page.getByRole('combobox', { name: 'Period' }).selectOption('all')
  await page.getByText('-$0.001048', { exact: true }).waitFor()
  const coinSales = page.getByRole('region', { name: 'Coin sales and tax' })
  await coinSales.getByRole('row', { name: 'Romania 1 $12.99 $2.25 $0.00 Stripe' }).waitFor()
  await coinSales.getByRole('row', { name: 'Brazil 1 $4.99 $0.00 $0.00 You' }).waitFor()
  await coinSales.getByText('Stripe does not file tax for Brazil.').waitFor()
  assert.match(decodeURIComponent(await coinSales.getByRole('link', { name: 'Save as CSV' }).getAttribute('href')), /Germany,DE,1,4\.99,0\.80,2\.50,Stripe/)
  if (process.argv.includes('--screenshots')) await coinSales.screenshot({ path: '.tmp/admin-coin-sales.png' })
  await page.setViewportSize({ width: 390, height: 844 })
  await button(page, 'By game').click()
  await page.getByText('No game activity linked to this period.').waitFor()
  await fits()
  if (process.argv.includes('--screenshots')) await coinSales.screenshot({ path: '.tmp/admin-coin-sales-phone.png' })
  await page.setViewportSize({ width: 1440, height: 900 })

  phase = 'lock and replay rejection'
  await button(page, 'Lock admin').click()
  await field(page, 'Authenticator code').waitFor()
  await denied(get(admin, '/api/admin'))
  await denied(post(admin, '/api/admin', financeQuery))
  await denied(post(admin, '/api/admin', pause))
  await denied(post(admin, '/api/admin/verify', { password: owner.password, token }), [403, 409])
  await denied(get(admin, '/api/admin'))

  phase = 'password and fresh TOTP unlock, sign-out and creator-only screen'
  // The next time step is within the server's allowed clock skew, avoiding a 30-second wait.
  await field(page, 'Password').fill(owner.password)
  await field(page, 'Authenticator code').fill(totp.generate({ timestamp: Date.now() + 30000 }))
  await button(page, 'Verify code').click()
  await heading('Overview').waitFor()
  await accepted(post(admin, '/api/logout', {}))
  await denied(get(admin, '/api/admin'))
  await accepted(post(admin, '/api/login', creator))
  await page.reload()
  await heading('Owner access required').waitFor()
  assert.equal(await heading('Overview').count(), 0)
  assert.equal(calls, 2)
  assert.equal(unexpected, 0)
  console.log('Admin simulation passed. MFA, permissions, budget, usage, finance, reconciliation, moderation, responsive layouts, audit and lock verified with two simulated provider responses.')
} catch (error) {
  // Playwright diagnostic output can include HTTP headers. Report only the phase and safe category.
  const category = error.name === 'AssertionError' ? 'assertion' : error.name === 'TimeoutError' ? 'timeout' : 'runtime'
  const line = [...(error.stack || '').matchAll(/admin-local\.mjs:(\d+):/g)].map(match => match[1]).join('/') || '?'
  const status = error.message?.match(/^(?:Rejected with|Unexpected) status (\d{3})$/)?.[1]
  throw new Error('Admin simulation failed at ' + phase + ' (' + category + (status ? ' HTTP ' + status : '') + ', line ' + line + ').')
} finally {
  await browser?.close()
  await local.dispose()
}
