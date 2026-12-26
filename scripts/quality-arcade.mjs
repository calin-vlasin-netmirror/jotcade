// Copy only local Jotcade fixtures and our synthetic, successfully reviewed games
// to playable single files in the private QA report. No account or network.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
import {buildSync} from 'esbuild'
import {artPass} from './quality-orbit.mjs'
import {base,data,ledger} from './quality-ledger.mjs'

const source=buildSync({stdin:{contents:`export {standalone} from './src/pocket/export'
  export {creativeWorld} from './src/creative/project'
  export {importProject,sourceLimit} from './src/creative/source'
  export {pearlbound} from './src/creative/free/pearlbound'
  export {lighthouse} from './src/creative/free/lighthouse'
  export {createFree,packFree} from './src/creative/free/game'
  export {runLab} from './src/creative/lab'
  export {runInteractions} from './src/creative/interactions'
  export {applyDials,readDials} from './src/creative/free/tuning'`,
  resolveDir:process.cwd()},bundle:true,format:'cjs',platform:'node',write:false,define:{'import.meta.env.MODE':'"staging"'}})
const module={exports:{}}
new Function('module','exports','require',source.outputFiles[0].text)(module,module.exports,createRequire(import.meta.url))
const {createFree,packFree,standalone,importProject,sourceLimit,creativeWorld,pearlbound,lighthouse,runLab,applyDials,readDials,runInteractions}=module.exports
const folder=base+'/showcase'
mkdirSync(folder,{recursive:true})
const zip=readFileSync('dist-staging/pocket-runtime.zip')
const list=[]
const {metered}=ledger()
const selections=[
  ['lighthouse','Zboară printre insule, aprinde farul și evită patrulele.',lighthouse,'.tmp/creative-panorama-gpu/northlight-start.png'],
  ['pearlbound','Atinge perlele și întoarce-te la barcă înainte să se termine aerul.',pearlbound,'local-report/pearlbound/start-1280.png'],
  ['relay','Trei balize, un cufăr și o recompensă reglabilă.'],
  ['smith','Două cristale pentru cheie. Mai ai nevoie de unul la poartă.'],
  ['harbor','Aprinde farul, semnalizează vaporului și salvează echipajul.'],
  ['runes','Combină o atingere cu tastatura pentru a deschide observatorul.'],
  ['orchard','Ține apăsate împreună cele două direcții și îngrijește floarea.'],
  ['beacon','Aprinde ambele balize și revino la poarta de plecare.'],
  ['orbit','Ia o mostră de pe Lună și întoarce-te cu ultima unitate de energie.'],
  ['lanterns','Aprinde lampioanele în ordine, apoi ține apăsată săgeata în sus.'],
  ['station','Încarcă bateria la mijlocul traseului, apoi livreaz-o în dreapta.'],
  ['tide','Rezolvă rapid secvența de sub apă. Ai doar trei secunde.'],
]
for(const [name,subtitle,builtin,image] of selections){
  const hand=name==='orbit'
  const result=hand?metered.find(r=>r.name==='orbit'&&r.tag==='r17'):metered.findLast(r=>r.ok&&r.name===name)
  if(!builtin&&!result)continue
  const key=name+'-'+result?.tag
  const raw=builtin??data(base+'/'+key+'-game.json')
  const project=hand?artPass(raw):raw
  if(hand){
    const play=createFree(project)
    for(const [bits,x] of [[0,-4],[2,4],[1,-4]]){
      play.step(packFree(bits))
      assert.deepEqual(play.frame().commands.filter(c=>c.op==='model'&&c.args[0]==='ship').map(c=>c.args[1]),[x])
    }
  }
  const lab=runLab({project,summary:true})
  assert(lab.rows.every(r=>r.passed),name+' stored checks')
  const tests=result?.trials??[]
  for(const trial of tests){
    const checks=[{actions:trial.actions,field:trial.expect,op:'eq',value:1},
      {actions:trial.actions,field:'score',op:'eq',value:trial.score}]
    const runs=runInteractions(project,checks)
    assert(runs.every(t=>t.passed&&t.ticks===trial.tick),name+' replay '+trial.actions)
  }
  let adjustment
  if(name==='relay'&&result.adjustableReward){
    const slot=readDials(project).find(d=>d.value===45)
    assert(slot)
    const next=slot.min+slot.step*Math.floor((slot.max-slot.min)/slot.step*.6)
    assert(next!==45)
    const tuned=applyDials(project,new Map([[slot.key,next]]))
    const actions=tests.find(t=>t.expect==='won').actions
    assert(runInteractions(tuned,['score','won'].map(field=>({field,actions,op:'eq',value:field==='won'?1:next}))).every(t=>t.passed))
    adjustment=next
  }
  const game={slug:name,title:project.title,description:subtitle,config:creativeWorld(project),
    release:{gameId:'local-sample',number:1,compatibility:'local',engine:2,schema:1}}
  const html=await standalone(game,async path=>{
    assert.equal(path,'/pocket-runtime.zip')
    return new Response(zip)
  })
  const stored=JSON.parse(Buffer.from(html.match(/octet-stream">([A-Za-z0-9+/=]+)<\/script>/)[1],'base64').toString())
  assert.equal(stored.memory,'')
  assert.deepEqual(stored.scripts,project.scripts)
  const source=JSON.stringify(stored,null,2)
  assert(Buffer.byteLength(source)<=sourceLimit)
  assert.deepEqual(importProject(source),stored)
  writeFileSync(folder+'/'+name+'.jotcade.json',source)
  writeFileSync(folder+'/'+name+'.html',html)
  if(!hand)writeFileSync(folder+'/'+name+'.png',readFileSync(image??base+'/'+key+'.png'))
  list.push({name,title:game.title,subtitle,format:project.format,tag:hand?'remix':result?.tag??'starter',adjustment,
    stored:lab.rows.length,proof:tests.find(t=>t.expect==='won')?.actions,
    trials:tests.map(({actions,tick,actual,observed})=>({actions,tick,actual,observed}))})
}
writeFileSync(folder+'/games.json',JSON.stringify(list,null,2))
console.log('Replayed and packaged:',list.map(g=>g.name+' '+g.tag+' '+g.trials.length+(g.adjustment?' reward '+g.adjustment:'')).join(' / '))
