// No network by default. The metered path delegates to the isolated browser
// runner, one disposable creator per trial. Expected inputs stay local.
import {spawnSync} from 'node:child_process'
import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
import {editTrack,summarize} from './studio-benchmark.mjs'
import {matrix} from './studio-prompts.mjs'

const [, , mode='offline',tag='dry',amount='0']=process.argv
const live=mode==='--metered-staging'
assert(live||mode==='offline')
assert(/^[a-z0-9-]{1,12}$/.test(tag))
const ceiling=Number(amount)
assert(!live||Number.isSafeInteger(ceiling)&&ceiling>=1&&ceiling<=100)
const dir='local-report/quality'
mkdirSync(dir,{recursive:true})
const path=dir+'/matrix-'+tag
const names=Object.keys(matrix)
assert.equal(names.length,100)
assert.equal(new Set(Object.values(matrix).map(c=>c.prompt)).size,100)

function composition(request){
  return JSON.parse(request.body).text.format.schema.properties.composition.anyOf.find(s=>s.type==='object').properties
}

// Check the wire schema independently of prose extraction. The matrix can
// hold a key to prove that repeated taps are necessary. Its duration is not
// a second binding. A wait is a legal test step but never a system trigger.
function checkDiscrete(id,request,tests){
  const brief=request.notes?.press
  assert.equal(brief?.discrete,true,id+' lost discrete keyboard routing')
  const score=tests.find(([,status])=>status==='won')[2]
  assert.equal(brief.score,score,id+' lost the exact winning score')
  const schema=composition(request)
  const test=schema.tests.items.properties
  const update=schema.systems.items.properties.update.properties
  const keys=new Set()
  for(const [sequence] of tests)for(const command of sequence.split(';')){
    const key=command.trim().replace(/\s+\d+$/,'')
    if(key==='wait')continue
    keys.add(key)
    for(const button of key.split('+'))keys.add(button)
  }
  const triggers=Array.from(keys,key=>key.includes('+')?key:'press'+key[0].toUpperCase()+key.slice(1))
  assert.deepEqual(new Set(test.actions.items.enum),new Set([...keys,'wait']),id+' test bindings')
  // Native codes consume the ordered prefix. Confirm both its exact order
  // and the independent finishing edge, with no duplicate handlers.
  const handlers=new Set(update.on.enum)
  if(request.notes.sequence){
    const {sequence,finish}=request.notes
    assert.equal([...sequence,finish].join(';'),tests.find(([,status])=>status==='won')[0],id+' native key order')
    assert(handlers.has('press'+finish[0].toUpperCase()+finish.slice(1)),id+' missing confirmation handler')
    for(const key of new Set(sequence)){
      const edge='press'+key[0].toUpperCase()+key.slice(1)
      assert(!handlers.has(edge),id+' duplicate system binding for '+key)
      handlers.add(edge)
    }
  }
  assert.deepEqual(handlers,new Set([...triggers,'always']),id+' system bindings')
  assert.deepEqual(update.ticks.enum,[1],id+' discrete key edges')
  assert.deepEqual(new Set(test.value.enum),new Set([0,1,score]),id+' score targets')
  assert(test.field.enum.includes('score')&&test.field.enum.includes('won'),id+' missing outcome checks')
  return brief.discrete
}

const server=await createServer({configFile:false,envDir:false,cacheDir:'.tmp/flow-matrix',logLevel:'error',server:{middlewareMode:true,hmr:false,ws:false,watch:null}})
const routes=[]
try{
  const {turnBody}=await server.ssrLoadModule('/src/studioChat.ts')
  const {studioIntent}=await server.ssrLoadModule('/src/studioFlow.ts')
  const {prepareCreative}=await server.ssrLoadModule('/server/creative.ts')
  const {inputs}=await server.ssrLoadModule('/src/creative/interactions.ts')
  for(const [id,{prompt,format,tests}] of Object.entries(matrix)){
    const body=turnBody('00000000-0000-4000-8000-000000000000',0,'build',prompt)
    assert.equal(body.dimension,'creative',id)
    assert.equal(body.format,format,id)
    assert.equal(studioIntent(prompt),'build',id)
    const request=prepareCreative(prompt,undefined,[],format)
    assert(request.body.length)
    assert(tests.some(t=>t[1]==='won')&&tests.some(t=>t[1]==='running'))
    for(const [sequence] of tests)assert(inputs(sequence).length)
    const discrete=checkDiscrete(id,request,tests)
    routes.push({id,format,language:prompt.startsWith('Creează')?'ro':'en',inputBytes:Buffer.byteLength(request.body),tests:tests.length,discrete})
  }
  assert.equal(routes.filter(r=>r.language==='ro').length,50)
  assert.equal(routes.filter(r=>r.format==='3d').length,50)
  assert.equal(routes.filter(r=>r.discrete).length,100)
  // Exclusions in the 100 prompts are not alternative controls. Real
  // alternatives must still receive the full grammar in both languages.
  for(const [id,choice] of [['loop-1-1',' Use Up or Left.'],['loop-11-1',' Alege Sus sau Stânga.']]){
    const {prompt,format}=matrix[id]
    const request=prepareCreative(prompt+choice,undefined,[],format)
    assert.equal(request.notes?.press?.discrete,false,id+' alternatives')
    assert(composition(request).tests.items.properties.actions.items.pattern,id+' full action grammar')
  }
  const fixtures=[]
  for(const key of ['expeditionDrive','tideFoundry','pearlbound']){
    const file=await server.ssrLoadModule('/src/creative/free/'+key+'.ts')
    const track=await editTrack(server,file[key])
    console.log(key,track.passed,'edits with',track.checks,'checks')
    assert.equal(track.passed,10)
    fixtures.push({key,track})
  }
  writeFileSync(path+'-edits.json',JSON.stringify({providerCalls:0,fixtures},null,2))
}finally{await server.close()}
writeFileSync(path+'-routes.json',JSON.stringify({kind:'routing and request preparation only',providerCalls:0,routes},null,2))
console.log('100 distinct discrete requests prepared offline, 50 per format. Controls and score targets verified. This does not measure generation success.')
if(live){
  const ledger=path+'-trials.json'
  if(existsSync(ledger))throw Error('Choose a new tag. Prior reports cannot be overwritten.')
  const trials=[]
  const save=()=>writeFileSync(ledger,JSON.stringify({trials,...summarize(trials),
    byLanguage:Object.fromEntries(['ro','en'].map(lang=>[lang,summarize(trials.filter(t=>t.language===lang))]))},null,2))
  for(const id of names.slice(0,ceiling)){
    const log=dir+'/'+id+'-'+tag+'.json'
    assert(!existsSync(log))
    const result=spawnSync(process.execPath,['scripts/creator-eval.mjs',id,tag,'--metered-staging'],{windowsHide:true,stdio:'inherit'})
    if(!existsSync(log))throw Error('Incomplete trial. Check staging before continuing.')
    const data=JSON.parse(readFileSync(log,'utf8'))
    trials.push({id,ok:result.status===0&&data.ok,stage:data.stage,status:data.status,costMicros:data.costMicros,checks:data.trials,removed:data.removed,language:routes.find(r=>r.id===id).language,playableMs:data.playableMs,frame:data.frame,track:data.track})
    save()
    if(!data.removed||!data.created||![200,422].includes(data.status))throw Error('Stopped on inconclusive usage, cleanup or platform failure.')
  }
  if(trials.some(t=>!t.ok))process.exitCode=1
}
