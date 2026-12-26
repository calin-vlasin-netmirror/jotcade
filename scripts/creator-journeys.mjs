// Local release gate. Uses only loopback test studios, fixture providers
// and disposable browser contexts. Staging deploys and live evals are separate.
import {spawnSync} from 'node:child_process'
import {mkdirSync,writeFileSync,existsSync} from 'node:fs'
import {strict as assert} from 'node:assert'

const output='local-report/journeys'
const args=process.argv.slice(2)
const journeys=[
  'workbench-local','login-journey-local','catalog-access','playground-local','studio-journey',
  'project-browser-local','guest-play-local','creator-insights-local','playlab-local',
  'creative-input-local','clip-local','surfaces-local','launch-poster-local',
  'studio-chat-local','studio-chat-local --open','studio-recovery','developer-flow --fast',
  'creator-profile-local','playthrough-builder-local','creative-camera-local','pearlbound-local',
  'studio-resume-local','balance-local','tap-picker-local','route-finder-local','reef-playground-local',
  'free-controls-local --only=pearlbound,input,cloud','portable-check','pocket-local',
]
if(args.some(a=>a!=='--skip-bundle'&&!journeys.some(n=>n.split(' ')[0]===a)))throw Error('Unknown local test suite')
assert(existsSync('dist-staging/index.html')&&existsSync('dist-staging/portable-runtime.zip'),'Run npm run build:staging first')
mkdirSync(output,{recursive:true})
// A focused rerun should not replace the full release report.
const subset=args.filter(a=>a!=='--skip-bundle')
const destination=subset.length||args.includes('--skip-bundle')?'targeted':'results'
const report=[]
function run(name,argv){
  const start=Date.now()
  console.log('Running',name)
  const p=spawnSync(process.execPath,argv,{timeout:360000,windowsHide:true,encoding:'utf8',maxBuffer:8*1024*1024,
    env:{...process.env,WRANGLER_SEND_METRICS:'false'}})
  const elapsed=Date.now()-start
  const status=p.status===0?'passed':'failed'
  const line={name,status,elapsed}
  if(status==='failed'){
    console.error(name,p.error?.message??'exit '+p.status,String(p.stderr||p.stdout).slice(-900))
    process.exitCode=1
  }
  report.push(line)
  writeFileSync(output+'/'+destination+'.json',JSON.stringify(report,null,2))
  return status==='passed'
}
if(!args.includes('--skip-bundle')){
  for(const [config,folder] of [['ai','worker-ai'],['staging','worker']]){
    if(!run('Bundle '+config,['node_modules/wrangler/bin/wrangler.js','deploy','--dry-run','--outdir','.tmp/'+folder,'--config','wrangler.'+config+'.jsonc']))process.exit(1)
  }
}
for(const spec of journeys){
  const [name,...flags]=spec.split(' ')
  if(!subset.length||subset.includes(name))run(spec,['scripts/'+name+'.mjs',...flags])
}
console.log('Local journeys',report.filter(r=>r.status==='passed').length,'passed of',report.length)
