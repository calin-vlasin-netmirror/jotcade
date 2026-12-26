import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {basename} from 'node:path'
// Run from the project root with Node 22. No staging, network or AI calls.
const args=process.argv.slice(2)
const pairs=Number(args.find(a=>a.startsWith('--pairs='))?.slice(8)??50)
const first=Number(args.find(a=>a.startsWith('--first='))?.slice(8)??1)
assert.ok(Number.isInteger(pairs)&&pairs>=1&&pairs<=5000&&Number.isInteger(first)&&first>=0)
// Restore the pre-tuning lines in memory only. Deliberately stop if the
// patch no longer matches. Never silently compare a different engine.
const baseline=args.includes('--baseline')
const restore={name:'baseline',setup(api){
  const fixture=JSON.parse(readFileSync(new URL('./baseline-lines.json',import.meta.url),'utf8'))
  api.onLoad({filter:/\.ts$/},({path})=>{
    const changes=fixture[basename(path,'.ts')]
    if(!changes)return
    const lines=readFileSync(path,'utf8').replaceAll('\r','').split('\n')
    for(const {position,remove,insert} of changes){
      assert.deepEqual(lines.slice(position,position+remove.length),remove)
      lines.splice(position,remove.length,...insert)
    }
    return {contents:lines.join('\n'),loader:'ts'}
  })
}}
const bundle=await build({entryPoints:['src/arena/index.ts'],bundle:true,format:'esm',platform:'node',write:false,plugins:baseline?[restore]:[]})
const {defaultArena,createPairedArena,stepArena,HZ}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const spec=defaultArena(),n=spec.teamSize
const trials=[]
for(let seed=first;seed<first+pairs;seed++){
  const legs=[]
  for(const mirror of [false,true]){
    const s=createPairedArena(spec,seed,mirror)
    const draft=s.units.slice(0,n*2).map(h=>h.hero)
    if(mirror)assert.deepEqual(draft,[...legs[0].draft.slice(n),...legs[0].draft.slice(0,n)])
    let firstKill=null,tower=null
    while(s.winner===null){
      stepArena(s)
      if(firstKill===null&&(s.kills[0]||s.kills[1]))firstKill=s.kills[0]?0:1
      if(tower===null&&s.tick%10===0&&s.units.some(u=>u.kind==='tower'&&u.hp===0))tower=s.tick
    }
    const heroes=s.units.slice(0,n*2)
    legs.push({draft,winner:s.winner,ticks:s.tick,firstKill,tower,timeout:s.tick>=spec.minutes*HZ*60,kills:s.kills,
      hero:heroes.map(h=>[h.kills,h.deaths,h.level])})
  }
  trials.push(legs)
}
const all=trials.flat()
const games=all.length
const sum=fn=>all.reduce((total,leg)=>total+fn(leg),0)
const summary={first,pairs,games,sideWins:[sum(x=>1-x.winner),sum(x=>x.winner)],
  bothBlue:trials.filter(x=>x.every(g=>g.winner===0)).length,bothRed:trials.filter(x=>x.every(g=>g.winner===1)).length,
  bothSameDraft:trials.filter(([a,b])=>a.winner!==b.winner).length,
  firstKill:[0,1].map(side=>sum(g=>Number(g.firstKill===side))),
  timeout:sum(g=>Number(g.timeout)),meanSeconds:Math.round(sum(g=>g.ticks)/games/HZ),
  kills:[0,1].map(side=>sum(g=>g.kills[side]))}
const hero=Object.fromEntries(spec.heroes.map(id=>[id,{games:0,wins:0,kills:0,deaths:0,levels:0}]))
for(const g of all)for(const [i,id] of g.draft.entries()){
  const stats=hero[id], [kills,deaths,level]=g.hero[i]
  stats.games++;stats.wins+=Number(Math.floor(i/n)===g.winner)
  stats.kills+=kills;stats.deaths+=deaths;stats.levels+=level
}
const digest=createHash('sha256').update(JSON.stringify(trials)).digest('hex')
const metrics={summary,hero,digest}
console.log(baseline?'Baseline':'Current',summary,digest)
console.table(Object.entries(hero).map(([id,s])=>({id,n:s.games,win:Math.round(100*s.wins/s.games),kills:s.kills,deaths:s.deaths,
  kd:Math.round(s.kills*100/(s.deaths||1))/100,level:Math.round(s.levels*10/s.games)/10})).sort((a,b)=>b.win-a.win))
if(args.includes('--verify')){
  assert.ok(baseline&&first===1&&pairs===100,'Verification needs --baseline --pairs=100')
  assert.deepEqual(metrics,JSON.parse(readFileSync(new URL('./paired-report.json',import.meta.url),'utf8')))
}
