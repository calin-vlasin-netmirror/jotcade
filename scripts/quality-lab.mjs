import {mkdirSync,writeFileSync} from 'node:fs'
import {parseArgs} from 'node:util'
import {buildSync} from 'esbuild'

// Synthetic provider-shaped projects. No network, credentials, paid calls,
// persisted user data or inference about real generation quality.
const {values}=parseArgs({options:{seed:{type:'string',default:'520056'},count:{type:'string',default:'256'}}})
const seed=Number(values.seed),count=Number(values.count)
if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff||!Number.isSafeInteger(count)||count<1||count>2048)
  throw Error('Use --seed 0..4294967295 and --count 1..2048')

const source=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  export {applyProgram} from './server/creativeProgram'
  export {runLab} from './src/creative/lab'
  export {usedMechanics} from './src/creative/free/mechanics'
`},bundle:true,platform:'node',format:'esm',write:false}).outputFiles[0].contents
const {applyProgram,runLab,usedMechanics}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))

// Each fixture has its own seed so any row can be replayed with --count 1.
// Permute different systems, inputs, hold durations, positions and prices.
// Mutations are valid programs that break one link, not parser failures.
function fixture(caseSeed){
  let state=caseSeed
  const roll=max=>{
    state=(state+0x6D2B79F5)>>>0
    let n=state
    n=Math.imul(n^(n>>>15),n|1)
    n^=n+Math.imul(n^(n>>>7),n|61)
    return Math.floor(((n^(n>>>14))>>>0)/4294967296*max)
  }
  function shuffled(items){
    const out=[...items]
    for(let n=out.length-1;n>0;n--){
      const j=roll(n+1),temp=out[n]
      out[n]=out[j]
      out[j]=temp
    }
    return out
  }
  const format=caseSeed%2?'3d':'2d',price=2+roll(8),height=2+roll(9),health=2+roll(8)
  const rules={
    forge:bad=>`exchange(s.bag,{ore:${price+bad}},{blade:1})&&resource(s.bag,'blade')===1`,
    supply:bad=>`trade(s.bag,s.market,{gold:${price+bad}},{rope:1})&&resource(s.market,'gold')===${price}`,
    passage:bad=>`dialogueChoice(s.talk,s.lines,${bad})&&s.talk.line===1&&completeQuest(s.flags,'pass',s.bag,{},{pass:1})`,
    wall:bad=>`placeTile(s.grid,1,1,'${bad?'x':'#'}',s.bag,{wood:1})&&nextCell(s.grid,0,1,2,1).y!==1`,
    ambush:bad=>`seekPoint(s.hero,1,0,30,0)&&strike(s.hero,s.guard,${health-bad},1,3)&&s.guard.hp===0`,
    hill:bad=>`drive(s.car,${bad?-1:1},0,120,40,.1)>0&&!moveBody(s.car,[],0,0)&&s.car.y<0&&heightAt(s.land,0,1)===${height}`,
    shelter:bad=>`survivalTick(s.scout,1,weatherAt(${bad},600,s.climate)==='snow'?1:3)&&s.scout.hp===2`,
    signal:bad=>`advancePattern(0,'${bad?'west':'east'}','east north')===1&&once(s.flags,'beacon')`,
  }
  const chain=shuffled(Object.keys(rules)).slice(0,3+roll(5))
  const n=chain.length,broken=roll(n),keys=shuffled(['left','up','right','down','a','b','c'])
  const durations=chain.map(()=>1+roll(8))
  const actions=chain.map((_,i)=>keys[i]+' '+durations[i])
  const route=actions.join(';'),short=actions.slice(0,-1).join(';')
  const deadline=durations.reduce((a,b)=>a+b,0)+30
  const points=price*n
  function wire(mutated){
    const systems=chain.map((id,i)=>({
      id,label:'Complete '+id,dependsOn:i?[chain[i-1]]:[],
      update:{on:keys[i],when:'s.phase==='+i,ticks:durations[i],then:[
        'if('+rules[id](mutated&&i===broken?1:0)+'){',
        's.phase++;score(s.phase*'+price+');',
        ...(i===n-1?['win();']:[]),'}',
      ]},
    }))
    systems.push({id:'timeout',label:'Run out of time',dependsOn:[chain.at(-1)],
      update:{on:'always',when:'tick>='+deadline,ticks:1,then:['lose();']}})
    return {
      result:'project',format,title:'Beacon '+caseSeed,memory:'Synthetic run',
      objective:'Complete each station in order before the last signal.',
      init:[
        `s.phase=0;s.flags={};s.bag={wood:1,ore:${price},gold:${price}};s.market={rope:1}`,
        `s.land=[[0,${height}],[${height},0]];s.car=body(0,0,1,1);s.grid=['...','...','...']`,
        `s.hero={x:0,y:0,hp:2};s.guard={x:2,y:0,hp:${health}};s.scout={hp:3,hunger:0}`,
        "s.talk={line:0};s.lines=[['Pass?',1,-1],['Yes',-1]];s.climate=['snow','sun']",
      ],
      update:[],modules:[],
      // Reverse dependencies on purpose. Only the production compiler orders them.
      composition:{systems:systems.reverse(),remove:[],tests:[{actions,field:'won',op:'eq',value:1}]},
      draw:format==='2d'?["clear('#16202a');circle(120+s.phase*80,240,24,'cyan')"]:
        ["sky('#273b5e','#8bcaee');camera(0,5,9,0,0,0);box(s.phase-3,0,0,1,1,1,'cyan')"],
    }
  }
  const invalid=wire(false),systems=invalid.composition.systems
  const faults=[
    ['cycle',/dependency cycle/,()=>systems.at(-1).dependsOn=[chain.at(-1)]],
    ['dependency',/Missing dependency/,()=>systems.at(-1).dependsOn=['unknown']],
    ['edge hold',/hold/,()=>Object.assign(systems.at(-1).update,{on:'pressA',ticks:3})],
  ]
  const [fault,expectedError,corrupt]=faults[roll(faults.length)]
  corrupt()
  return {caseSeed,format,chain,mutant:chain[broken],points,deadline,route,short,fault,expectedError,
    valid:wire(false),changed:wire(true),invalid}
}

const check=(actions,field,value)=>({actions,field,value,op:'eq'})
const timings={compile:[],playtest:[],invalid:[],case:[]}
function time(name,fn){
  const start=performance.now()
  try{return fn()}finally{timings[name].push(performance.now()-start)}
}
const play=(project,pins)=>time('playtest',()=>runLab({project,pins,summary:true}).rows)
const compile=raw=>time('compile',()=>applyProgram(raw,raw.format))
const started=performance.now(),rows=[]
for(let index=0;index<count;index++){
  const caseSeed=(seed+index)>>>0
  const row=time('case',()=>{
    const {format,chain,mutant,points,deadline,route,short,fault,expectedError,valid,changed,invalid}=fixture(caseSeed)
    const info={caseSeed,format,chain,route,points,mutant,fault}
    try{
      const project=compile(valid),broken=compile(changed)
      const mechanisms=usedMechanics(project.scripts.map(f=>f.source).join('\n'))
      // Independent checks. Never trust the saved "won" assertion alone.
      const victory=check(route,'won',1),earned=check(route,'score',points)
      const [win,score,progress,timeout]=play(project,[victory,earned,check(route,'s.phase',chain.length),check('wait '+deadline,'lost',1)])
      const [badWin,badScore,omitted,idle]=[
        ...play(broken,[victory,earned]),
        ...play(project,[check(short,'won',1),check('wait '+(deadline-1),'won',1)]),
      ]
      let rejection=''
      try{time('invalid',()=>applyProgram(invalid,format))}catch(err){rejection=err.message}
      const negatives=[badWin,badScore,omitted,idle]
      const positive=win.passed&&score.passed&&progress.passed&&timeout.passed&&win.status==='won'&&
        win.ticks===deadline-30&&timeout.status==='lost'&&timeout.ticks===deadline
      const falsePositives=negatives.filter(test=>test.passed).length
      const rejected=expectedError.test(rejection)
      // Runtime exceptions, skipped checks and timeouts cannot count as a
      // successful rejection of a syntactically valid negative example.
      const validRuns=negatives.every(test=>test.status==='running'&&test.ticks>0)
      const passed=positive&&rejected&&!falsePositives&&validRuns
      return {...info,mechanisms,passed,positive,rejected,validRuns,falsePositives,
        won:win.status==='won',score:win.score,ticks:win.ticks,lost:timeout.status==='lost',
        ...(!passed?{diagnostics:{win,score,progress,timeout,badWin,badScore,omitted,idle,rejection}}:{})}
    }catch(err){
      return {...info,passed:false,error:String(err.message).slice(0,500)}
    }
  })
  rows.push(row)
}
const totalMs=performance.now()-started
const filtered=filter=>rows.filter(filter).length
const summary={
  seeds:count,passed:filtered(r=>r.passed),failed:filtered(r=>!r.passed),
  twoD:filtered(r=>r.format==='2d'),threeD:filtered(r=>r.format==='3d'),
  uniqueOrderedChains:new Set(rows.map(r=>r.chain.join('/'))).size,
  positivePasses:filtered(r=>r.positive),wins:filtered(r=>r.won),timeoutLosses:filtered(r=>r.lost),
  negativeAssertions:filtered(r=>r.validRuns)*4,falsePositives:rows.reduce((n,r)=>n+(r.falsePositives??0),0),
  invalidGraphsRejected:filtered(r=>r.rejected),runtimeOrCompileErrors:filtered(r=>r.error||!r.validRuns),
}
function stats(values){
  const sorted=values.toSorted((a,b)=>a-b)
  const pct=p=>+(sorted[Math.ceil(sorted.length*p)-1]??0).toFixed(3)
  return {samples:values.length,p50ms:pct(.5),p95ms:pct(.95),maxMs:pct(1)}
}
const performanceMs={totalMs:+totalMs.toFixed(1),...Object.fromEntries(Object.entries(timings).map(([key,v])=>[key,stats(v)]))}
const report={schema:1,source:'local-synthetic',openAIRequests:0,seed,count,node:process.version,
  scope:'CPU only. Compiler, Play Lab and simulated controls. No GPU, provider, staging or network measurements.',
  protocol:'Per seed, compile a valid game and a one-rule mutation, play four positive and four negative assertions and submit one invalid graph. Each assertion starts from spawn. Compile timing excludes deliberately invalid graphs. Playtest timing is per batch of two or four assertions.',
  reproduce:'node scripts/quality-lab.mjs --seed '+seed+' --count '+count,summary,performanceMs,rows}
const dir='local-report/quality'
mkdirSync(dir,{recursive:true})
writeFileSync(dir+'/quality-lab.json',JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify({source:report.source,seed,summary,performanceMs},null,2))
if(summary.failed){
  const first=rows.find(r=>!r.passed)
  console.error('Reproduce with node scripts/quality-lab.mjs --seed '+first.caseSeed+' --count 1',JSON.stringify(first).slice(0,1100))
  process.exitCode=1
}
