// Pure, auditable classifications. No provider calls in the analysis.
const credible=(m,d)=>m.runs>0&&m.frames>=2&&m.frames<=3&&m.browser?.ticks?.length===m.frames&&
  m.browser.width>=240&&m.browser.width<=960&&m.browser.height>=135&&m.browser.height<=720&&
  m.browser.renderer===(d==='2d'?'canvas2d':'webgl2')&&!!m.browser.input&&
  m.browser.ticks.every((n,i,a)=>Number.isInteger(n)&&n>=0&&(!i||n>a[i-1]))

export function classify(row){
  const {milestones:ms=[],version,verifiedVersion,format,dimension,steps,index}=row
  const checks=ms.reduce((s,m)=>s+(m.issueCount??m.issues?.length??0),0)
  const complete=!!(row.terminal&&row.status==='complete'&&row.starts===1&&steps>0&&steps===index&&
    ms.length===steps&&row.saved&&row.persisted&&verifiedVersion===version&&version>0&&
    row.savedFormat===dimension&&format===dimension&&ms.every(m=>credible(m,dimension)))
  const changed=!!(row.repairs||row.firstPlayable?.repairs||ms.some(m=>m.repaired||m.rebuilds||m.intermediateVersion)||
    row.events?.some(e=>e.phase==='repair'||e.phase==='contract'||e.recovery||e.progress))
  // Only the first provisional checkpoint adds a planned operation. The
  // cumulative verification count is part of calls, never added to it.
  const planned=Number(row.firstPlayable?.early===true)
  const verified=row.verificationCalls??0
  const extra=row.calls!==1+steps*2+planned||verified!==planned||!!row.automaticCostMicros
  const first=complete&&!changed&&!extra&&row.unknown===0
  const outcome=!row.terminal?'pending':first?'first':complete?(changed?'repaired':'rechecked'):'failed'
  return {...row,checks,complete,first,changed,outcome,verificationRetries:Math.max(0,verified-planned),
    failure:outcome==='failed'?reason(row):undefined,
    draftMs:row.events?.find(e=>e.version>0)?.ms,
    runs:ms.reduce((s,m)=>s+m.runs,0),frames:ms.reduce((s,m)=>s+m.frames,0)}
}

// The fixed benchmark starts with a new private project. Its first
// controller-tested revision may still be available when later QA stops.
// A saved file alone or the time of a polling event cannot establish this.
const natural=n=>Number.isSafeInteger(n)&&n>=0
export function benchmarkEvidence(row){
  const receipt=row.firstPlayable
  const autonomous=row.terminal&&row.mode==='autonomous'&&row.starts===1
  const playableOnce=!!(autonomous&&row.saved&&row.format===row.dimension&&row.savedFormat===row.dimension&&
    receipt?.version===1&&row.version>=receipt.version&&typeof receipt.early==='boolean'&&
    natural(receipt.repairs)&&receipt.repairs<=row.repairs&&natural(receipt.costMicros)&&receipt.costMicros<=row.costMicros&&
    natural(receipt.elapsedMs)&&receipt.elapsedMs<=row.elapsedMs)
  const last=row.milestones?.at(-1)
  const autonomousComplete=!!(autonomous&&row.complete&&last?.version===row.verifiedVersion&&
    (!receipt?.early||row.verificationCalls>=1))
  const proof=verifiedGameplay(row)
  const unique=name=>{
    const matches=last?.evidence?.filter(e=>e.role===name)??[]
    return matches.length===1&&matches[0].passed===true&&typeof matches[0].note==='string'&&!!matches[0].note.trim()
  }
  // The fixed cohort requests interactive games. Missing contracts cannot
  // establish adherence, even with a positive general review or a victory.
  const strictAdherence=autonomousComplete&&proof.promptMatched&&unique('Prompt coverage')&&
    proof.allMechanics===true&&proof.passedLosses===proof.requiredLosses&&
    proof.pixelResponse&&unique('Visual response')&&unique('Browser response')&&
    (row.goal==='controls'||row.goal==='win'&&proof.repeatedWin&&unique('Repeatable victory'))&&
    !last.issueCount&&!last.issues?.length&&!last.evidence.some(e=>e.passed!==true)&&
    !['mismatch','simplified'].includes(row.inspection)
  // Conservative proxy for technical help. Only explicit creative conflicts
  // are exempt. A repair that completed unattended needs no intervention.
  const clarification=row.status==='ready'&&Array.isArray(row.conflicts)&&row.conflicts.length>0
  return {playableOnce,playableWithoutRepair:playableOnce&&receipt.repairs===0,
    firstPlayableMs:playableOnce?receipt.elapsedMs:undefined,
    firstPlayableCostMicros:playableOnce?receipt.costMicros:undefined,
    autonomousComplete,strictAdherence,technicalIntervention:!!row.terminal&&!autonomousComplete&&!clarification}
}

// Keep stats() identical for comparisons with archived runs. Score all
// selected prompts, including stopped jobs, and withhold pass/fail until
// every case finishes. Older cohorts lack the first-play instrumentation.
export function benchmarkKPIs(rows,total=rows.length){
  if(!rows.some(r=>r.firstPlayable||r.verificationCalls!==undefined))return
  const finished=rows.filter(r=>r.terminal)
  const data=finished.map(benchmarkEvidence)
  const measure=(key,target,op='>=')=>{
    const count=data.filter(r=>r[key]).length
    const percent=total?100*count/total:null
    if(target===undefined)return {count,percent}
    const met=!total||finished.length!==total?null:op==='<'?100*count<target*total:100*count>=target*total
    return {count,percent,op,target,met}
  }
  const times=data.filter(r=>r.playableOnce).map(r=>r.firstPlayableMs).sort((a,b)=>a-b)
  const quantile=q=>times[Math.ceil(q*times.length)-1]??null
  return {total,finished:finished.length,
    playableOnce:measure('playableOnce',95),playableWithoutRepair:measure('playableWithoutRepair'),
    autonomousComplete:measure('autonomousComplete',90),strictAdherence:measure('strictAdherence',90),
    technicalIntervention:measure('technicalIntervention',2,'<'),
    firstPlayableMs:{p50:quantile(.5),p95:quantile(.95)},
    verificationRetries:finished.reduce((sum,r)=>sum+(r.verificationRetries??0),0)}
}

// Preserve the historical completion metric. Count the new, stricter
// evidence separately and only for the exact final verified revision.
export function verifiedGameplay(row){
  const last=row.milestones?.at(-1)
  const confirmed=name=>last?.evidence?.find(e=>e.passed&&e.role===name)?.note
  const final=!!(row.complete&&last&&last.version===row.verifiedVersion)
  const sample=last?.browser?.response
  const promptMatched=final&&!!confirmed('Prompt coverage')
  const replay=final&&row.goal==='win'&&last.won?confirmed('Repeatable victory'):undefined
  const visible=final&&!!confirmed('Visual response')&&!!confirmed('Browser response')&&
    Number.isSafeInteger(sample?.pixels)&&sample.pixels>=4&&sample.pixels<=480*222&&
    Number.isSafeInteger(sample?.tick)&&sample.tick>=1&&sample.tick<=600
  // Old cohorts carry no commitments. Keep those numbers comparable and
  // report their missing evidence as unknown, never a verified zero.
  const commitments=row.mechanics
  const metrics={}
  if(Array.isArray(commitments)&&commitments.length){
    const trials=commitments.map(({effect},i)=>{
      const receipts=last?.evidence?.filter(e=>e.role==='Mechanic '+(i+1)+' · '+effect)??[]
      const passed=!!(final&&receipts.length===1&&receipts[0].passed===true&&receipts[0].note?.trim())
      return {effect,passed}
    })
    const losses=trials.filter(t=>t.effect==='lost')
    Object.assign(metrics,{requiredMechanics:trials.length,passedMechanics:trials.filter(t=>t.passed).length,
      requiredLosses:losses.length,passedLosses:losses.filter(t=>t.passed).length,
      allMechanics:trials.every(t=>t.passed)})
  }
  return {...metrics,promptMatched,repeatedWin:!!replay,pixelResponse:visible,
    responseTick:visible?sample.tick:undefined,responsePixels:visible?sample.pixels:undefined,
    winEvidence:replay,verifiedAll:promptMatched&&!!replay&&visible&&metrics.allMechanics!==false}
}

function reason(row){
  const error=row.error??row.review??''
  if(row.status==='complete')return row.savedFormat!==row.dimension||row.dimension!==row.format?'dimension':'evidence'
  if(row.status==='ready')return 'clarification'
  if(/^Automatic repairs cost more than twice the initial build/i.test(error))return 'recovery'
  if(/mechanic (?:failed independent replay|evidence)/i.test(error))return 'mechanic'
  if(/(?:simulation|replay) budget|Victory check\./i.test(error))return 'simulation'
  if(/quota|budget|rate.limit|too many|limit for today|allowance/i.test(error))return 'capacity'
  if(row.unknown||/timeout|timed out|interrupted|confirm usage|provider|delivery|did not confirm/i.test(error))return 'service'
  if(/output limit|incomplete response|too large|too long|context size|length/i.test(error))return 'output'
  if(row.phase==='design')return 'planning'
  if(row.phase==='review'||/browser|visual|render|graphics|capture frames/i.test(error))return 'browser'
  if(/missed part|candidate missed|no playable change/.test(error.toLowerCase()))return 'requirements'
  if(/expected|input|playtest|replay|survive|verified route|winning|proof|requirement [0-9]/i.test(error))return 'simulation'
  if(/invalid|validat|rules|compil|format/i.test(error))return 'validation'
  return 'other'
}
export function groups(rows,key){
  const out=new Map()
  for(const row of rows){
    const name=key(row)
    if(!out.has(name))out.set(name,[])
    out.get(name).push(row)
  }
  return [...out].map(([name,subset])=>({name,...stats(subset)}))
}
export function stats(rows){
  const data=rows.filter(x=>x.terminal)
  const count=f=>data.filter(f).length
  const sum=f=>data.reduce((s,x)=>s+(f(x)??0),0)
  const n=data.length,success=count(x=>x.complete),first=count(x=>x.first),cost=sum(x=>x.costMicros)
  const times=data.filter(x=>x.complete).map(x=>x.elapsedMs).sort((a,b)=>a-b)
  const pct=q=>times[Math.ceil(q*times.length)-1]??null
  return {n,success,first,repaired:count(x=>x.outcome==='repaired'),rechecked:count(x=>x.outcome==='rechecked'),
    failed:n-success,partial:count(x=>x.saved&&!x.complete),unverified:count(x=>x.complete&&x.checks>0),
    wins:count(x=>x.complete&&x.milestones.some(m=>m.won)),unknown:sum(x=>x.unknown),
    cost,auto:sum(x=>x.automaticCostMicros),failedCost:sum(x=>x.complete?0:x.costMicros),calls:sum(x=>x.calls),
    p50:pct(.5),p95:pct(.95),perPrompt:n?cost/n:null,perSuccess:success?cost/success:null,
    successOnly:success?sum(x=>x.complete?x.costMicros:0)/success:null,
    runs:sum(x=>x.runs),frames:sum(x=>x.frames)}
}
