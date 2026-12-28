// Offline usability sample. The frozen oracle supplies the keys, never a
// generated solution. This runs only the tap-friendly routes, with release
// frames as a person would play. Use bench62-replay for tick-exact results.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {strFromU8,unzipSync} from 'fflate'
import {build} from 'esbuild'
import {cases,digest} from './bench62-corpus.mjs'
import {run as benchmark} from './bench62-run.mjs'

const {folder}=benchmark
const read=name=>JSON.parse(readFileSync(folder+name+'.json','utf8'))
const partial=process.argv[2]==='--progress'
assert(process.argv.length===(partial?3:2))
assert.equal(read('manifest').digest,digest)
const keys={up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight',a:'Space',b:'KeyE',c:'KeyQ'}
const eligible=cases.filter(t=>t.tests?.at(-1)[0].split(';').every(cmd=>cmd==='wait'||Object.hasOwn(keys,cmd)))
assert.equal(eligible.length,179)
const archive=readFileSync('dist-staging/pocket-runtime.zip')
const player=strFromU8(unzipSync(archive)['player.html'])
const hash=data=>createHash('sha256').update(data).digest('hex')
const runtime=hash(player)
assert(player.includes('__JOTCADE_PROJECT_BASE64__')&&player.includes('Content-Security-Policy'))
const bundle=await build({stdin:{resolveDir:process.cwd(),contents:"export {packData} from './src/pocket/export'"},
  bundle:true,write:false,format:'esm',platform:'node',target:'node22',
  define:{'import.meta.env.MODE':'"portable"','import.meta.env.PROD':'true'}})
const {packData}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const result=existsSync(folder+'browser.json')?read('browser'):{}
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
function save(){
  writeFileSync(folder+'browser.json.tmp',JSON.stringify(result,null,2))
  renameSync(folder+'browser.json.tmp',folder+'browser.json')
}

async function run(spec,game){
  const [commands,,expected]=spec.tests.at(-1)
  const page=await browser.newPage({offline:true,viewport:{width:1280,height:850}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.name))
  page.setDefaultTimeout(11000)
  try{
    const html=player.replace('__JOTCADE_PROJECT_BASE64__',()=>packData(game))
    // A distinct, offline, non-opaque origin for every run. No external IO.
    const url='https://browser-test.invalid/'+spec.id
    await page.route('**/*',route=>route.request().url()===url?route.fulfill({contentType:'text/html',body:html}):route.abort())
    await page.goto(url)
    await page.getByRole('button',{name:/play game/i}).click()
    const canvas=page.getByTestId('free-play')
    const phase=()=>page.locator('.free-player').getAttribute('data-phase')
    const advance=async tick=>page.waitForFunction(t=>{
      const state=document.querySelector('.free-player')?.dataset.phase
      return Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>=t||
        ['lost','won','error'].includes(state)
    },tick)
    await advance(4)
    await canvas.focus()
    let presses=0
    for(const cmd of commands.split(';')){
      if(await phase()!=='running')break
      if(cmd!=='wait'){await page.keyboard.press(keys[cmd]);presses++}
      await advance(Number(await canvas.getAttribute('data-tick'))+(cmd==='wait'?1:3))
    }
    const status=await phase()
    const points=(await page.getByTestId('free-score').textContent()).trim()
    const score=/^\d+$/.test(points)?Number(points):null
    const passed=!errors.length&&presses>0&&status==='won'&&score===expected
    return {launched:true,passed,status,presses,score,expected,errors}
  }catch(error){
    return {launched:false,passed:false,status:'browser-error',error:error.name,errors}
  }finally{await page.close()}
}
try{
  for(const spec of eligible){
    const id=spec.id
    if(partial&&!existsSync(folder+id+'.json'))continue
    const row=read(id)
    if(partial&&!row.collected)continue
    assert(row.collected&&row.terminal&&row.prompt===spec.prompt&&row.id===id&&row.buildId)
    const game=row.saved?read(id+'-game').config.creative:null
    const identity=hash(JSON.stringify([digest,runtime,browser.version(),row.buildId,game]))
    if(result[id]?.identity===identity)continue
    const outcome=game?.format===spec.dimension&&!game.scenes.length?await run(spec,game):
      {launched:false,passed:false,status:row.saved?'incompatible':'no-draft'}
    result[id]={identity,...outcome}
    save()
    console.log(id,outcome.status,outcome.passed)
  }
}finally{await browser.close()}
const rows=eligible.map(t=>result[t.id]).filter(Boolean)
if(!partial)assert.equal(rows.length,eligible.length)
console.log({eligible:eligible.length,collected:rows.length,launched:rows.filter(r=>r.launched).length,
  errors:rows.filter(r=>r.status==='browser-error').length,passed:rows.filter(r=>r.passed).length})
