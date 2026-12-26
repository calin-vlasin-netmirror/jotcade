// Render local Studio fixtures only. No sign-in, publication or network service.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {mkdirSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {chromium} from 'playwright'

const directory=resolve(process.argv[2]??'dist-staging')
const output='.tmp/launch-poster-check'
mkdirSync(output,{recursive:true})
const origin='https://studio.jotcade.test'
const browser=await chromium.launch()
function decode(bytes,url){
  if(!process.argv.includes('--decode'))return
  const result=execFileSync('python',['-c',[
    'import cv2,numpy as np,sys',
    'image=cv2.imdecode(np.frombuffer(sys.stdin.buffer.read(),np.uint8),cv2.IMREAD_COLOR)',
    'print(cv2.QRCodeDetector().detectAndDecode(image)[0])',
  ].join('\n')],{input:bytes,encoding:'utf8'})
  assert.equal(result.trim(),url,'Independent QR reader must recover the entire live URL')
}
async function exercise(width,unlisted){
  const context=await browser.newContext({viewport:{width,height:width<800?812:920},
    baseURL:origin,serviceWorkers:'block',acceptDownloads:true})
  const page=await context.newPage()
  page.setDefaultTimeout(12000)
  const id=randomUUID(),route='/api/games/'+id
  const publicTitle='Foc și gheață'
  const title=unlisted?'Private draft title':publicTitle
  const game={id,title,version:unlisted?4:2,description:'Private description',prompt:'Secret idea',updated:Date.now(),plays:0,
    config:{player:'fox',scene:'rooftops',lighting:'sunset',jumpCount:1,speed:'normal',
      obstacles:'normal',collectible:'coin',pointsPerItem:10,durationSeconds:60,seed:42},
    live:{version:2,number:2,compatibility:'abc',visibility:unlisted?'unlisted':'public',
      path:unlisted?'/play/u/'+'a'.repeat(32):'/play/foc-si-gheata-18da4211f7e3170c'}}
  const errors=[],scripts=[],requests=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.addInitScript(()=>{
    window.ink=[]
    window.disposed=[]
    const revoke=URL.revokeObjectURL.bind(URL)
    URL.revokeObjectURL=value=>{window.disposed.push(value);revoke(value)}
    const original=CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText=function(text,...args){
      if(this.canvas.width===1080&&this.canvas.height===1350)window.ink.push(text)
      return original.call(this,text,...args)
    }
  })
  await page.route('**/*',async r=>{
    const request=r.request()
    const {origin:site,pathname}=new URL(request.url())
    if(site!==origin){errors.push('Unexpected offsite request');return r.abort()}
    if(pathname.startsWith('/api/'))requests.push(pathname)
    if(unlisted&&request.method()==='POST'&&pathname===route+'/publish'){
      const body=request.postDataJSON()
      if(!body.rotate||body.previousPath!==game.live.path){errors.push('Wrong rotation');return r.abort()}
      game.live.path='/play/u/'+'b'.repeat(32)
      return r.fulfill({json:{game}})
    }
    if(request.method()==='GET'){
      if(pathname===route)return r.fulfill({json:{game}})
      if(pathname==='/api/session')return r.fulfill({json:{username:'temporary'}})
      if(pathname==='/api/app-releases')return r.fulfill({json:{releases:[]}})
      if(pathname==='/studio/'+id)return r.fulfill({path:directory+'/index.html'})
      if(/^\/(?:assets|art|brand)\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(pathname)||pathname==='/jotcade.svg'){
        if(pathname.endsWith('.js'))scripts.push(pathname)
        return r.fulfill({path:directory+pathname})
      }
    }
    errors.push(request.method()+' '+pathname)
    return r.abort()
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const open=()=>page.locator('.launch-kit summary').click()
  const download=page.getByRole('link',{name:'Download poster'})
  async function inspect(label){
    const url=origin+game.live.path
    await download.waitFor()
    const poster=page.locator('.launch-tools img')
    await poster.evaluate(el=>el.decode())
    assert.equal(await page.getByLabel('Game link').inputValue(),url)
    assert.ok(await page.getByRole('dialog').evaluate(el=>el.scrollWidth===el.clientWidth),'Dialog overflows')
    const text=(await page.evaluate(()=>window.ink)).join('')
    assert.ok(text.includes(unlisted?'Join the game':publicTitle),text)
    assert.ok(text.includes(url),text)
    assert.doesNotMatch(text,/Private|Secret/)
    const [file]=await Promise.all([page.waitForEvent('download'),download.click()])
    assert.equal(file.suggestedFilename(),'jotcade-poster.png')
    const name=output+'/'+label+'.png'
    await file.saveAs(name)
    const bytes=readFileSync(name)
    assert.equal(bytes.subarray(1,4).toString(),'PNG')
    assert.equal(bytes.readUInt32BE(16),1080)
    assert.equal(bytes.readUInt32BE(20),1350)
    decode(bytes,url)
    return bytes
  }
  try{
    await page.goto('/studio/'+id+'?settings')
    await page.locator('.studio-nav').getByRole('button',{name:'Share',exact:true}).click()
    await page.locator('.launch-kit').waitFor()
    assert.ok(!scripts.some(file=>file.includes('LaunchPoster-')))
    const before=requests.length
    await open()
    const first=await inspect('poster-'+width)
    await page.screenshot({path:output+'/dialog-'+width+'.png'})
    assert.ok(scripts.some(file=>file.includes('LaunchPoster-')))
    assert.equal(await page.locator('.launch-warning').count(),Number(unlisted))
    await button('Ember').click()
    const second=await inspect('ember-'+width)
    assert.ok(!first.equals(second))
    await button('Scan QR').click()
    decode(await page.locator('.launch-scan').screenshot(),origin+game.live.path)
    assert.equal(requests.length,before,'Export must be local')
    if(unlisted){
      const old=await download.getAttribute('href')
      await button('Replace link').click()
      await button('Replace link').click()
      await page.waitForFunction(()=>document.querySelector('input[readonly]')?.value.endsWith('b'.repeat(32)))
      await page.evaluate(()=>{window.ink=[]})
      await open()
      await inspect('rotated')
      assert.notEqual(await download.getAttribute('href'),old)
      assert.ok(await page.evaluate(value=>window.disposed.includes(value),old),'Old download must be revoked')
      assert.ok(!(await page.evaluate(()=>window.ink.join(''))).includes('a'.repeat(32)))
    }
    await page.evaluate(()=>{HTMLCanvasElement.prototype.toBlob=callback=>callback(null)})
    await button('Poster').click()
    await button('Nova').click()
    await page.locator('.launch-tools [role=alert]').waitFor()
    assert.equal(await download.count(),0)
    await button('Scan QR').click()
    await page.locator('.launch-scan').waitFor()
    assert.equal(await page.getByLabel('Game link').inputValue(),origin+game.live.path)
    assert.deepEqual(errors,[])
    console.log('Verified',width,game.live.visibility,'mobile QR, poster and theme exports',process.argv.includes('--decode')?'with OpenCV':'')
  }finally{await context.close()}
}
try{
  await exercise(1440,false)
  await exercise(375,true)
}finally{await browser.close()}
