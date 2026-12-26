import { strict as assert } from 'node:assert'
import { existsSync, mkdirSync } from 'node:fs'
import { buildSync } from 'esbuild'

// Render only deterministic fixtures. No mailbox, credentials or outside requests.
const source = buildSync({ entryPoints: ['server/staging/email.ts'], bundle: true,
  platform: 'node', format: 'esm', write: false }).outputFiles[0].text
const { renderEmail } = await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = '0'
}
const { chromium, webkit } = await import('playwright')
const dir = '.tmp/email'
mkdirSync(dir, { recursive: true })
const token = 'PreviewOnly_0000000000000000000000000000000'
assert.equal(token.length,43)
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch()
  try {
    const page = await browser.newPage()
    let requests = 0
    await page.route('**/*', route => { requests++; return route.abort() })
    for (const kind of ['signup','verify','reset','changed']) {
      const {html,image} = renderEmail({kind, to:'fixture@example.invalid', token:kind==='changed'?undefined:token})
      assert(html.includes('cid:'+image.contentId))
      const preview = html.replace('cid:'+image.contentId,'data:image/png;base64,'+image.content)
      for (const width of [320,390,768,960]) {
        await page.setViewportSize({width,height:width<480?780:800})
        await page.setContent(preview)
        await page.locator('img').evaluate(img => img.decode())
        const results = await page.evaluate(() => {
          const button = document.querySelector('a').getBoundingClientRect()
          const img = document.querySelector('img')
          return {
            fits:document.documentElement.scrollWidth<=innerWidth && button.left>=0 && button.right<=innerWidth,
            tap: button.height>=44 && button.width>100,
            visible:button.bottom<=640,
            image:img.naturalWidth===560 && img.width<=560 && img.width<=innerWidth,
          }
        })
        assert(Object.values(results).every(Boolean),engine.name()+' '+kind+' '+width+' '+JSON.stringify(results))
        if(engine===chromium && (width===390||width===960)) {
          await page.screenshot({path:dir+'/'+kind+'-'+width+'.png',fullPage:true})
        }
      }
      // Older mail clients can strip the <head> and suppress images.
      await page.setViewportSize({width:320,height:730})
      await page.setContent(html.replace(/<head>[\s\S]*?<\/head>/,'').replace(/<img [^>]+>/,''))
      assert(await page.locator('h1').isVisible() && await page.locator('a').first().isVisible())
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),kind+' fallback overflow')
    }
    assert.equal(requests,0)
    console.log(engine.name()+' passed all four email templates at 320, 390, 768 and 960 px, plus image-free fallback.')
  } finally { await browser.close() }
}
