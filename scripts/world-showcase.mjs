// node scripts/world-showcase.mjs [--test] game1.json [game2.json ...]
// Build a file:// arcade using the same player, interpreter and art as Studio.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const paths = process.argv.slice(2).filter(path => path !== '--test')
const test = process.argv.includes('--test')
const output = '.tmp/jotcade-games.html'
if (!paths.length || paths.length > 4) throw Error('Pass one to four WorldSpec JSON files.')
const source = path => readFileSync(path, 'utf8')
const data = (path, type) => 'data:' + type + ';base64,' + readFileSync(path).toString('base64')
const compile = async options => (await build({
  bundle: true, write: false, minify: true, format: 'iife', target: 'es2022',
  jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, ...options,
})).outputFiles

const [rules] = await compile({ entryPoints: ['src/game2d/rules.ts'], format: 'esm' })
const { validateWorld, checkWorld } = await import('data:text/javascript;base64,' + Buffer.from(rules.contents).toString('base64'))
const games = paths.map(path => {
  const spec = JSON.parse(source(path).replace(/^\uFEFF/, ''))
  const issue = validateWorld(spec) || checkWorld(spec).reason
  if (issue) throw Error(path + ' — ' + issue)
  return spec
})
const [worker] = await compile({ entryPoints: ['src/game2d/simulation.worker.ts'] })
const logo = data('public/jotcade.svg', 'image/svg+xml')

// Only the reviewed static interpreter is worker code. JSON data is parsed
// separately at runtime and reaches the worker via the real session protocol.
const offline = {
  name: 'offline',
  setup(builder) {
    builder.onLoad({ filter: /[\\/]game2d[\\/]session\.ts$/ }, ({ path }) => {
      const original = source(path)
      // The bundle is an IIFE. Classic workers support file:// origins without a module fetch.
      const contents = original.replace(/new URL\(['"]\.\/simulation\.worker\.ts['"],\s*import\.meta\.url\),\s*\{type:['"]module['"]\}/, 'workerURL')
      assert.notEqual(contents, original, 'Cannot locate simulation worker')
      return { loader: 'ts', contents: 'const workerURL = URL.createObjectURL(new Blob([' +
        JSON.stringify(worker.text) + '],{type:"text/javascript"}));\n' + contents }
    })
    builder.onLoad({ filter: /[\\/]ui\.tsx$/ }, ({ path }) => ({
      loader: 'tsx', contents: source(path).replace('/jotcade.svg', logo).replace('href={href}', 'href="#"'),
    }))
    // The offline edition supports preview mode only. Keep the account,
    // persistence, network and review modules out of the downloadable file.
    builder.onResolve({ filter: /^\.\.\/(Player|PlayerAccount|projects|Reviews|useReviews|useProgress)$/ },
      ({ path }) => ({ path, namespace: 'preview' }))
    builder.onLoad({ filter: /.*/, namespace: 'preview' }, () => ({ contents: `
      export const hosted = false
      export const api = () => { throw Error('Offline') }
      export const PlayerAccount = () => null, Reviews = () => null, ReviewShortcut = () => null
      export const SaveInfo = () => null, ShareDialog = () => null, summary = () => ''
      const manager = { recordWorld() {} }, beginReview = () => {}
      export const useProgress = () => ({ manager, ready: true })
      export const useReviews = () => ({ enabled: false, beginReview })
    ` }))
  },
}

const files = await compile({
  plugins: [offline], outdir: '.tmp',
  stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
    import { useState, useEffect } from 'react'
    import { createRoot } from 'react-dom/client'
    import { Gamepad2 } from 'lucide-react'
    import { Brand, playIcon } from './src/ui'
    import { WorldArt } from './src/game2d/WorldArt'
    import { WorldPlayer } from './src/game2d/WorldPlayer'
    const games = JSON.parse(document.getElementById('games').textContent)
      .map((config, i) => ({config, title:config.title, description:config.description, slug:'game-'+i, preview:true}))
    function Arcade(){
      const [current, select] = useState(null)
      useEffect(() => {
        window.scrollTo(0, 0)
        document.title = (current?.title || 'Offline arcade') + ' · Jotcade'
      }, [current])
      const back = () => select(null)
      if(current) return <div onClick={event => {
        if(event.target.closest('.brand')) {event.preventDefault(); back()}
      }}><WorldPlayer game={current} onExit={back} /></div>
      return <div className="page shelf">
        <header className="top"><Brand/><span><Gamepad2/>Offline arcade</span></header>
        <main>
          <h1>Pick a <em>game.</em></h1>
          <div className="titles" data-count={games.length}>
            {games.map((game, i) => <button key={i} className="game-tile" aria-label={game.title} onClick={() => select(game)}>
              <div className="poster"><WorldArt spec={game.config}/></div>
              <div className="caption"><strong>{game.title}</strong><span>{playIcon}</span>
                <p>{game.description}</p></div>
            </button>)}
          </div>
        </main>
      </div>
    }
    createRoot(document.getElementById('root')).render(<Arcade/>)
  ` },
})
const script = files.find(file => file.path.endsWith('.js')).text
const font = data('node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2', 'font/woff2')
const style = `
@font-face {font-family:'Outfit Variable';font-weight:100 900;src:url(${font}) format('woff2')}
${source('src/style.css').replaceAll(/url\('\/art\/[^']+'\)/g, 'none')}
${source('src/player.css')}
${files.find(file => file.path.endsWith('.css')).text}
.shelf {min-height:100dvh;background:radial-gradient(ellipse at 15% 40%,#20193d66,transparent 66%)}
.shelf .top {justify-content:space-between;padding-block:1rem;border-bottom:1px solid #ffffff16}
.shelf .top span {display:flex;align-items:center;gap:.5em;font-size:1rem;color:#cac8e6}
.shelf .top svg {color:var(--lime)}
.shelf main {max-width:1300px;margin:auto;padding:clamp(30px,8vh,110px) max(20px,4vw)}
.shelf h1 {letter-spacing:-.05em;font-size:clamp(2.6rem,6vw,5rem);line-height:1;margin-bottom:.6em}
.shelf em {color:var(--lime);font-style:normal}
.titles {display:grid;gap:clamp(16px,2vw,28px);grid-template-columns:repeat(auto-fit,minmax(min(100%,264px),1fr))}
.titles[data-count="1"] {max-width:640px}
.game-tile {border-radius:20px;border:1px solid #ffffff28;overflow:hidden;text-align:left;display:flex;flex-direction:column;background:var(--panel)}
.game-tile:hover,.game-tile:focus-visible {transform:translateY(-3px);border-color:var(--lime)}
.poster {width:100%;aspect-ratio:5/3;overflow:hidden}
.caption {padding:20px;display:grid;gap:8px 12px;align-items:center;grid-template-columns:1fr auto;width:100%;overflow-wrap:anywhere}
.caption strong {font-size:1.5rem;letter-spacing:-.035em}
.caption span {grid-column:2;grid-row:1/3;display:grid;place-items:center;border-radius:50%;width:44px;height:44px;background:var(--lime);color:var(--ink)}
.caption p {color:#c2c3d3;line-height:1.4}
@media(max-width:450px){.shelf .top{padding:12px 18px}.shelf .top span{font-size:.88rem}.caption{padding:16px}}
`
assert(!/<\/script/i.test(script))
const hash = createHash('sha256').update(script).digest('base64')
const html = `<!doctype html>
<html lang="en"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; worker-src blob:; style-src 'unsafe-inline'; font-src data:; img-src data:; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Offline arcade · Jotcade</title><link rel="icon" href="${logo}">
<style>${style}</style></head><body>
<div id="root"></div><noscript>Enable JavaScript to play these games.</noscript>
<script type="application/json" id="games">${JSON.stringify(games).replaceAll('<', '\\u003c')}</script>
<script>${script}</script>
<!-- Outfit font license
${source('node_modules/@fontsource-variable/outfit/LICENSE').replaceAll('--', '—')}
--></body></html>`
mkdirSync('.tmp', { recursive: true })
writeFileSync(output, html)
console.log(output, games.map(({ title }) => title).join(', '))
if (test) {
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = '0'
  }
  const { chromium } = await import('playwright')
  const browser = await chromium.launch()
  try {
    const file = pathToFileURL(output).href
    for (const mobile of [false, true]) {
      const page = await browser.newPage({ offline: true, isMobile: mobile, hasTouch: mobile,
        viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 930 } })
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
      await page.route('**/*', route => {
        if (route.request().url() === file) return route.continue()
        errors.push('Unexpected external request')
        return route.abort()
      })
      page.setDefaultTimeout(7000)
      await page.goto(file)
      await page.getByRole('heading').waitFor()
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: '.tmp/showcase-' + (mobile ? 'phone' : 'desktop') + '.png', fullPage: true })
      const click = name => page.getByRole('button', { name, exact: true })[mobile ? 'tap' : 'click']()
      for (const { title } of games) {
        await click(title)
        const [worker] = await Promise.all([page.waitForEvent('worker'), click('Play now')])
        assert.match(worker.url(), /^blob:/)
        await page.waitForFunction(() => document.querySelector('[role=alert]') ||
          Number(document.querySelector('canvas[data-tick]')?.dataset.tick) >= 3)
        assert.deepEqual(errors, [])
        assert.equal(await page.locator('[role=alert]').allTextContents().then(messages => messages.join()), '')
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
        if (mobile) await page.locator('.world-key:visible').first().tap()
        else await page.keyboard.press('ArrowRight')
        await click('Pause')
        await click('Resume')
        await click('Back')
        await page.getByRole('heading', { name: 'Pick a game.' }).waitFor()
      }
      assert.deepEqual(errors, [])
      await page.close()
    }
    console.log('Passed offline desktop and touch play for all bundled games.')
  } finally { await browser.close() }
}
