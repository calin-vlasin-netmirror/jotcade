// Offline characterization of the sixteen completed v0.1.205 projects.
// These probes were written after inspecting those exact files. They test
// the verifier, not the success rate of the new generator on fresh games.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {build} from 'esbuild'

const bundle=await build({stdin:{resolveDir:process.cwd(),contents:[
  "export {verifyMechanics} from './server/director/mechanicProof'",
  "export {createFree} from './src/creative/free/game'",
  "export {readState,inputs} from './src/creative/interactions'",
].join('\n')},bundle:true,write:false,platform:'node',format:'esm',target:'node22'})
const {verifyMechanics,createFree,readState,inputs}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const load=name=>JSON.parse(readFileSync('local-report/quality/bench59/'+name+'.json','utf8'))
const games=load('results').rows.filter(row=>row.status==='complete')
assert.equal(games.length,16)
const counts={won:0,passed:0,rejected:0}
const defects=[]
for(const row of games){
  const {id,prompt}=row
  const game=load(id+'-game').config.creative
  const route=row.milestones.at(-1).evidence.find(c=>c.role==='Repeatable victory').note.split(' · ')[0]
  const verdicts=[]
  function test(rule,control,effect,field,actions,comparison,condition,knownDefect=false){
    const report={runs:0,ticks:0,checks:[]}
    const errors=verifyMechanics(game,report,[{quote:prompt.slice(0,240),rule,control,effect,field,...condition&&{condition}}],
      [{id:1,actions,comparison}])
    verdicts.push({rule,expected:knownDefect?'reject':'pass',observed:errors.length?'reject':'pass',evidence:errors[0]??report.checks[0].evidence})
    if(errors.length)counts.rejected++
    else counts.passed++
  }
  // Recheck every earlier win independently with an idle control.
  test('Win from spawn','any','won','won',route,'wait')
  if(verdicts[0].observed==='pass')counts.won++
  if(id==='2d-01'){
    test('Exhaust the five attempts','a','lost','lost','a;wait 8;a;wait 8;a;wait 8;a;wait 8;a',route,{field:'s.shots',op:'eq',value:0})
    test('Change the angle','right','increase','s.angle','right 4','wait 4')
    test('Change the force','up','increase','s.power','up 3','wait 3')
  }
  if(id==='2d-15'){
    test('Rotate a piece','b','change','s.pieces[0].r','b','wait')
    test('Move a piece','right','increase','s.pieces[0].x','right 2','wait 2')
    test('Deny an overlapping piece','c','blocked','s.pieces[1].f','right;c;a;left;wait;left;c','right;c;a;right;wait;right;c')
  }
  if(id==='2d-21'){
    test('Correct target scores','tap','increase','score','tap 180 360','tap 410 350')
    test('Wrong target costs time','tap','decrease','s.timeLeft','tap 410 350','tap 180 360')
    test('Crab hides and returns','idle','cycle','s.crabs[0].up','wait 600','',undefined,true)
  }
  if(id==='2d-49'){
    const tipped=route.split(';').map((command,i)=>i===10?'wait 3':command).join(';')
    // The final landing exceeds the actual tip threshold. A different
    // legitimate defeat by inactivity must not cover up this bug.
    const sim=createFree(game)
    for(const {bits,duration} of inputs(tipped))for(let i=0;i<duration;i++)sim.step(bits)
    const field=name=>readState(sim.snapshot(),'s.'+name)
    assert.equal(field('placed'),8)
    assert(Math.abs(field('lean'))>field('tuneTipLimit'))
    test('Lose when the last cup tips the tower','tap','lost','lost',tipped,route,{field:'s.placed',op:'eq',value:8},true)
  }
  if(id==='2d-13'){
    test('No credit twice','tap','blocked','s.collected','tap 140 186;tap 140 186','tap 140 186;tap 292 140')
    test('Market closes','idle','lost','lost','wait 600',route,{field:'s.collected',op:'lt',value:5})
  }
  if(id==='2d-14'){
    test('Change formation','up','change','s.form','up','wait')
    test('Lose with fewer than four birds','idle','lost','lost','wait 360',route,{field:'s.birds',op:'lt',value:4},true)
  }
  if(id==='2d-19'){
    const first='tap 740 270;tap 500 270;'
    test('Deny backwards traversal of a spent segment','tap','blocked','s.cur',first+'tap 740 270',first+'tap 180 270')
  }
  if(id==='3d-33'){
    test('Choose color','b','increase','s.colorIndex','b','wait')
    test('Wrong color leaves overspray','a','increase','s.overspray','right 12;b;a','right 12;b;wait')
    test('Sponge removes overspray','c','decrease','s.overspray','right 12;b;a;c','right 12;b;a;wait')
  }
  if(id==='2d-11'){
    test('Good stroke speeds up','a','increase','s.playerV','wait 9;a','wait 10')
    test('Mistimed stroke slows down','a','decrease','s.playerV','wait 9;a;wait 10;a','wait 9;a;wait 11')
    test('Rival wins','idle','lost','lost','wait 243',route)
  }
  if(id==='2d-23')test('Fall in a gap','idle','lost','lost','wait 40',route)
  if(id==='3d-02')test('Visor breaks','idle','lost','lost','wait 60',route,{field:'s.player.visor',op:'lte',value:0})
  if(id==='3d-29')test('Reject vertically misaligned photograph','tap','blocked','s.album','right 15;tap 640 5','right 15;tap 640 270',undefined,true)
  if(id==='3d-27')test('Grow after picking up yarn','right','increase','s.size','right 8','wait 8')
  if(id==='2d-45')test('Reject a repeat selection','tap','blocked','s.foundCount','tap 130 130;tap 130 130','tap 130 130;tap 230 160')
  for(const item of verdicts){
    if(item.observed==='reject')console.log(id,item.rule,item.evidence)
    if(item.expected!==item.observed)defects.push({id,...item})
  }
}
console.log(counts)
assert.deepEqual(defects,[])
