// Additional OFFLINE evidence, never a change to the fixed cohort or score.
// Run the same bounded search over both sets of saved games. All candidate
// input routes must win twice from spawn with the standard local interpreter.
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
import {classify} from './bench57-stats.mjs'

const progress=process.argv[2]==='--progress'
const bundle=await build({stdin:{resolveDir:process.cwd(),contents:[
  "export {findRoute} from './src/creative/routeFinder'",
  "export {inputs,runInteractions} from './src/creative/interactions'",
  "export {readComposition} from './server/creativeComposition'",
].join('\n')},bundle:true,write:false,platform:'node',format:'esm',target:'node22'})
const {findRoute,inputs,runInteractions,readComposition}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

// A positive saved assertion should depend on its input. Compare only
// sampled frames with the same clock and no text. A negative or intentionally
// blocked test can legitimately look exactly like waiting.
function contrast(game,tests){
  let inputSensitive=0,visualResponse=0
  for(const test of tests){
    if(!inputs(test.actions)?.some(x=>x.bits&255))continue
    const frames=new Map()
    const signature=f=>JSON.stringify(f.commands.filter(c=>!['text','worldLabel'].includes(c.op)))
    const [active]=runInteractions(game,[test],undefined,undefined,f=>frames.set(f.tick,signature(f)))
    if(!active?.passed||!active.ticks)continue
    let changed=false
    const [idle]=runInteractions(game,[{...test,actions:'wait '+active.ticks}],undefined,undefined,f=>{
      if(frames.has(f.tick)&&frames.get(f.tick)!==signature(f))changed=true
    })
    if(!idle?.outcome.startsWith('Observed '))continue
    if(!idle.passed)inputSensitive++
    if(changed)visualResponse++
  }
  return {inputSensitive,visualResponse}
}

function inspect(game){
  if(!game?.format)return {result:'unsupported'}
  const tests=readComposition(game)?.tests??[]
  const found=findRoute(game,{maxTrials:160})
  const claims=tests.map(t=>t.actions)
  if(found.route)claims.push(found.route.actions)
  let idleWin=false
  const info={attempts:found.attempts,search:found.reason,tests:tests.length,...contrast(game,tests)}
  for(const actions of new Set(claims)){
    if(!inputs(actions)?.some(x=>x.bits&255))continue
    const check={actions,field:'won',op:'eq',value:1}
    const [first]=runInteractions(game,[check])
    if(!first?.passed||!first.ticks)continue
    const [again]=runInteractions(game,[check])
    if(!again?.passed||first.ticks!==again.ticks)continue
    const [idle]=runInteractions(game,[{...check,actions:'wait '+first.ticks}])
    if(idle?.passed){idleWin=true;continue}
    if(!idle?.outcome.startsWith('Observed ')||!idle.ticks)continue
    return {...info,result:'verified',actions,ticks:first.ticks,idle:idle.outcome}
  }
  return {...info,result:idleWin?'idle-win':found.reason==='unsupported'?'unsupported':'unconfirmed'}
}

const read=f=>JSON.parse(readFileSync(f,'utf8'))
import {benchmarkPaths} from './bench57-paths.mjs'
const {root,previousRoot}=benchmarkPaths(process.env.JOTCADE_BENCHMARK??'58')
assert(previousRoot,'Use a rerun to compare objective evidence')
const previous=read(previousRoot+'/manifest.json')
for(const name of [previousRoot,root]){
  const base=name+'/'
  const manifest=read(base+'manifest.json')
  assert.deepEqual(manifest.cases,previous.cases)
  const audit=[]
  for(const t of manifest.cases){
    const file=base+t.id+'.json'
    if(progress&&!existsSync(file))continue
    const row=classify(read(file))
    if(!progress)assert(row.terminal&&row.removed)
    assert.equal(t.prompt,row.prompt)
    if(!row.complete)continue
    const game=read(base+t.id+'-game.json').config.creative
    const item={id:row.id,first:row.first,wonDuringBuild:row.milestones.some(x=>x.won),...inspect(game)}
    audit.push(item)
  }
  const verified=audit.filter(t=>t.result==='verified')
  console.log(name,{activeChecks:audit.filter(t=>t.inputSensitive).length,sceneChange:audit.filter(t=>t.visualResponse).length,finished:audit.length,won:verified.length,wonFirst:verified.filter(t=>t.first).length,
    automatic:audit.filter(t=>t.result==='idle-win').length,unsupported:audit.filter(t=>t.result==='unsupported').length})
  if(!progress&&name===root)writeFileSync(base+'objective-audit.json',JSON.stringify(audit,null,2))
  if(name===previousRoot&&!progress)writeFileSync(root+'/objective-baseline.json',JSON.stringify(audit,null,2))
}
