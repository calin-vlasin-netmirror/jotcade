import {readFileSync,writeFileSync} from 'node:fs'
import {createServer} from 'vite'
import {editTrack} from './studio-benchmark.mjs'
import {cases} from './creator-cases.mjs'
import assert from 'node:assert/strict'

// Regression audit of private test fixtures already generated in staging.
// No provider calls. Do not replace the original provider responses.
const json=file=>JSON.parse(readFileSync(file+'.json','utf8'))
const root='local-report/quality/'
const server=await createServer({configFile:false,envDir:false,cacheDir:'.tmp/studio-acceptance',optimizeDeps:{noDiscovery:true},logLevel:'error',server:{middlewareMode:true,hmr:false,watch:null}})
try{
  const {motionTrace}=await server.ssrLoadModule('/server/vision/motion.ts')
  const {recoverCamera}=await server.ssrLoadModule('/server/creativeOpening.ts')
  const {playScenarios}=await server.ssrLoadModule('/server/creativeScenarios.ts')
  const audits=[]
  for(const [name,tag] of [['orbit','stage66'],['orbit','motion75'],['smith','stage66']]){
    const file=root+'cloud-'+name+'-'+tag
    const result=json(file),game=json(file+'-game')
    assert(result.ok&&result.removed&&result.architecture&&result.unknown===0)
    const draw=game.scripts.find(s=>s.id==='draw')
    const corrected=name==='orbit'?recoverCamera(draw.source):draw.source
    const cameraCorrected=draw.source!==corrected
    draw.source=corrected
    const winner=cases[name].tests.find(([,expected])=>expected==='won')[0]
    const motion=motionTrace(game,winner)
    if(name==='orbit'){
      assert.equal(motion.find(m=>m.name==='ship')?.stationary,tag==='stage66')
      assert.equal(cameraCorrected,tag==='motion75')
    }
    const verify=next=>cases[name].tests.every(([actions,expect,score])=>playScenarios(next,[{name,actions,expect,score:0,finalScore:score}])[0].result==='matched')
    assert(verify(game))
    const track=await editTrack(server,game,verify)
    assert.equal(track.passed,10)
    const row={name,tag,accepted:tag==='motion75'||name==='smith',cameraCorrected,motion,steps:result.steps,costMicros:result.costMicros,
      payableUnknown:result.unknown,controlledChecks:result.trials.flat().length,screenProbes:result.guidedScreens,frames:result.quality.frames,simulations:result.quality.simulations,
      elapsedUntilRenderedMs:result.playableMs,localEdits:track.passed,checksAfterEdits:track.passed*cases[name].tests.length,creatorRemoved:result.removed}
    audits.push(row)
  }
  const audit={audits,totalCostMicros:audits.reduce((n,a)=>n+a.costMicros,0)}
  writeFileSync(root+'acceptance-75.json',JSON.stringify(audit,null,2))
  console.log(audit.totalCostMicros,'estimated microdollars,',audits.length,'isolated cloud runs, 1 rejected sample, 2 playable gallery copies')
}finally{await server.close()}
