// Offline diagnostics, separate from the official results and hidden tests.
// Only repository code is bundled. Saved games are JSON for the Jotcade VM.
// node scripts/bench62-explore.mjs --self-test    (synthetic cases only)
// node scripts/bench62-explore.mjs                (writes only explore.json)
import assert from 'node:assert/strict'
import {readFileSync,renameSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {buildSync} from 'esbuild'
import {run as benchmark} from './bench62-run.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const directory=join(root,benchmark.folder)
const bundle=buildSync({
  stdin:{resolveDir:root,contents:[
    "export {exploreGame} from './server/director/exploration'",
    "export {verifyVisualProof} from './server/director/visualProof'",
    "export {checkProject} from './src/creative/project'",
    "export {createFree} from './src/creative/free/game'",
    "export {inputs} from './src/creative/interactions'",
  ].join('\n')},
  bundle:true,write:false,platform:'node',format:'esm',target:'node22',
}).outputFiles[0].contents
const {exploreGame,verifyVisualProof,checkProject,createFree,inputs}=
  await import('data:text/javascript;base64,'+Buffer.from(bundle).toString('base64'))

const meter=()=>({runs:0,ticks:0,checks:[],won:false,repaired:false,status:'passed'})
const skip=reason=>({tested:false,reason})
const exhausted=Symbol()
const signature=sim=>{
  // Exclude ticks, raw input, seed and commands, which may differ in a game
  // with no usable controls. Never write any of the VM snapshots to disk.
  const {rows,ecs}=sim.snapshot()
  return JSON.stringify([sim.state.score,sim.currentStage(),rows,ecs])
}

// Replay the full input from a clean spawn twice and compare to idle at the
// same horizon. A timer that wins regardless of input is not a player win.
// Only live ticks can establish a response. An ending alone is insufficient.
function replay(project,route){
  const moves=inputs(route)
  assert(moves)
  const active=createFree(project),repeat=createFree(project),idle=createFree(project)
  let used=false,responseTick=0,work=0
  const spend=n=>{if((work+=n)>4_000_000)throw exhausted}
  for(const {bits,duration} of moves){
    for(let i=0;i<duration&&active.state.status==='running';i++){
      used ||= !!(bits&255)
      spend(active.step(bits)+repeat.step(bits)+idle.step())
      const {tick,status}=active.state
      if(repeat.state.status!==status||repeat.state.tick!==tick)throw Error('unstable')
      if(i===0||i===duration-1||tick%15===0||status!=='running'){
        const live=signature(active)
        if(live!==signature(repeat))throw Error('unstable')
        if(!responseTick&&used&&status==='running'&&idle.state.status==='running'&&live!==signature(idle))responseTick=tick
        for(const sim of [active,idle]){
          const frame=sim.frame()
          spend(sim.drawCost()+frame.commands.length*12)
        }
      }
    }
    if(active.state.status!=='running')break
  }
  return {route,used,responseTick,status:active.state.status,tick:active.state.tick,
    idle:idle.state.status,idleTick:idle.state.tick}
}

export function diagnose(spec,row,game){
  if(!row)return skip('missing-result')
  if(row.id!==spec.id||row.prompt!==spec.prompt)return skip('identity-mismatch')
  if(!row.terminal)return skip('unfinished')
  if(!row.saved)return skip('not-saved')
  if(!game)return skip('missing-game')
  const project=game.config?.creative
  if(!['2d','3d'].includes(project?.format))return skip('no-compatible-engine')
  if(row.savedFormat&&row.savedFormat!==project.format)return skip('saved-format-mismatch')
  if(checkProject(project).length)return skip('invalid-project')
  const search=meter()
  const result=exploreGame(project,search)
  const routes=new Set([result.winning,result.losing,result.discovered].filter(Boolean))
  // Measure the projected shapes before the ending, excluding HUD text and
  // score. This is not a browser screenshot or a judgment of art quality.
  let visualRoute,visualTick,visualIssue
  try{
    const visual=verifyVisualProof(project,meter(),[...routes])
    visualRoute=visual.actions
    visualTick=visual.tick
    routes.add(visualRoute)
  }catch(error){
    visualIssue=error.message.startsWith('Visual response missing.')?'not-observed':'inconclusive'
  }
  const checks=[]
  for(const route of routes){
    try{checks.push(replay(project,route))}
    catch(error){checks.push({route,issue:error===exhausted?'budget':'replay-error'})}
  }
  const visual=!!visualTick&&checks.some(c=>c.route===visualRoute&&c.used&&c.tick>=visualTick)
  return {
    tested:true,dimension:project.format,dimensionMatch:project.format===spec.dimension,
    routes:result.count,limited:result.unexplored,searchIssue:result.failure?'simulation-error':undefined,
    response:visual||checks.some(c=>c.responseTick>0),visual,
    visualRoute:visual?visualRoute:undefined,visualTick:visual?visualTick:undefined,visualIssue,
    won:checks.some(c=>c.used&&c.status==='won'&&c.idle!=='won'),
    lost:checks.some(c=>c.status==='lost'),idleLost:checks.some(c=>c.idle==='lost'),
    inputLost:checks.some(c=>c.used&&c.status==='lost'&&c.idle!=='lost'),
    automaticWin:checks.some(c=>c.idle==='won'),checks,
  }
}

function read(name){
  try{return JSON.parse(readFileSync(join(directory,name+'.json'),'utf8'))}
  catch(error){if(error.code==='ENOENT')return;throw error}
}
export function diagnostics(cases,load=read){
  const output=Object.create(null)
  for(const spec of cases){
    const {id}=spec
    assert(/^[\w-]+$/.test(id)&&!Object.hasOwn(output,id),'Invalid or duplicate case ID')
    let source='result'
    try{
      const row=load(id)
      source='game'
      const game=row?.saved&&load(id+'-game')
      output[id]=diagnose(spec,row,game)
    }catch(error){
      if(!(error instanceof SyntaxError))throw error
      output[id]=skip('malformed-'+source)
    }
  }
  return output
}

function selfTest(){
  const spec={id:'sample',prompt:'Deliver',dimension:'2d'}
  const row={id:spec.id,prompt:spec.prompt,saved:true,terminal:true,status:'paused'}
  function game(update,format='2d'){
    return {config:{creative:{version:1,title:'Sample',objective:'Deliver',memory:'',scenes:[],format,scripts:[
      {id:'init',source:'s.x=0;'},
      {id:'update',source:update},
      {id:'draw',source:format==='3d'?"camera(0,3,8,0,0,0,55);sphere(s.x/8,0,0,.5,'#fff');":"circle(480+s.x*8,260,20,'#fff');"},
    ]}}}
  }
  const delivery='if(i.right)s.x++;if(i.pressA&&s.x===8)win();if(tick>=35)lose();'
  const files={sample:row,'sample-game':game(delivery)}
  const first=diagnostics([spec],name=>files[name]).sample
  assert(first.tested&&first.response&&first.visual&&first.won&&first.lost&&first.idleLost&&!first.inputLost,JSON.stringify(first))
  assert.equal(first.checks.find(c=>c.status==='won')?.tick,10)
  assert.deepEqual(diagnose(spec,row,files['sample-game']),first)
  assert.equal(Object.hasOwn(first,'passed'),false)
  const spatial=diagnose(spec,row,game(delivery,'3d'))
  assert(spatial.visual&&spatial.won&&!spatial.dimensionMatch)
  const trap=diagnose(spec,row,game('if(i.pressB)lose();if(i.right)s.x++;'))
  assert(trap.inputLost&&trap.lost&&!trap.idleLost&&!trap.won)
  const passive=diagnose(spec,row,game('s.x++;if(i.a&&s.x<0)lose();if(tick>=14)win();'))
  assert(passive.automaticWin&&!passive.response&&!passive.visual&&!passive.won,JSON.stringify(passive))
  const scoreOnly=diagnose(spec,row,game('if(i.pressA)score(1);'))
  assert(scoreOnly.response&&!scoreOnly.visual&&!scoreOnly.won&&!scoreOnly.lost)
  assert.equal(diagnose(spec).reason,'missing-result')
  assert.equal(diagnose(spec,row).reason,'missing-game')
  assert.equal(diagnose(spec,{...row,terminal:false}).reason,'unfinished')
  assert.equal(diagnose(spec,{...row,saved:false}).reason,'not-saved')
  assert.equal(diagnose(spec,{...row,prompt:'Other'}).reason,'identity-mismatch')
  assert.equal(diagnose(spec,row,{config:{arena:{}}}).reason,'no-compatible-engine')
  assert.equal(diagnose(spec,row,game("throw Error('invalid');")).reason,'invalid-project')
  assert.equal(diagnostics([spec],()=>JSON.parse('{')).sample.reason,'malformed-result')
  assert.throws(()=>diagnostics([{...spec,id:'../outside'}],()=>row))
  console.log('Offline exploration synthetic checks passed.')
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  assert(process.argv.length===2||process.argv.length===3&&process.argv[2]==='--self-test',
    'Use node scripts/bench62-explore.mjs [--self-test]')
  if(process.argv[2]==='--self-test')selfTest()
  else{
    const {cases,digest}=await import('./bench62-corpus.mjs')
    assert.equal(read('manifest')?.digest,digest,'Unexpected benchmark corpus')
    const output=diagnostics(cases)
    const out=join(directory,'explore.json')
    const tmp=out+'.'+process.pid+'.part'
    writeFileSync(tmp,JSON.stringify(output,null,2)+'\n',{flag:'wx'})
    renameSync(tmp,out)
    const rows=Object.values(output)
    const fields=['tested','response','visual','won','lost','idleLost','inputLost','limited','searchIssue']
    console.log('Observed in bounded offline exploration. Missing observations are inconclusive.')
    console.log(Object.fromEntries(fields.map(k=>[k,rows.filter(r=>r[k]).length])))
  }
}
