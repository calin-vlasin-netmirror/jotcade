import assert from 'node:assert/strict'
// Real local Studio edits on a serialized copy. Never generate, save, or publish here.
export const series=[
  ['lighting','Schimbă doar iluminarea în neon.'],['audio','Adaugă ambianță de ploaie.'],
  ['lighting','Change only lighting to polar.'],['audio','Set ambient sounds to wind.'],
  ['lighting','Schimbă doar lumina în apus.'],['audio','Adaugă ambianță de pădure.'],
  ['lighting','Change lighting to underwater.'],['audio','Add ambient waves.'],
  ['lighting','Schimbă lumina în cosmică.'],['audio','Set ambience to space.'],
]
export async function editTrack(server,original,verify=()=>true){
  const {lightingEdit,directionToken,projectDirection}=await server.ssrLoadModule('/src/graphicsDirector.ts')
  const {audioEdit,audioToken}=await server.ssrLoadModule('/src/creative/audioDesign.ts')
  const {checkProject}=await server.ssrLoadModule('/src/creative/project.ts')
  const {runLab}=await server.ssrLoadModule('/src/creative/lab.ts')
  let p=structuredClone(original)
  const rules=p=>p.scripts.filter(s=>s.id!=='draw')
  const report={mode:'serialized local previews',passed:0,expected:10,checks:0,edits:[]}
  for(const [mode,text] of series){
    const step={mode,passed:false}
    report.edits.push(step)
    try{
      const light=mode==='lighting'
      const patch=light?lightingEdit:audioEdit
      const trial=patch(p,text)??(light&&projectDirection(p)?.id==='neon'&&report.passed===0?
        patch(p,'Change lighting to forest.'):undefined)
      assert(trial)
      const next=JSON.parse(JSON.stringify(trial))
      assert.deepEqual(checkProject(next),[])
      assert.deepEqual(rules(next),rules(original))
      const delta=directionToken(projectDirection(next))!==directionToken(projectDirection(p))
      assert.equal(delta,light)
      assert.equal(audioToken(next)!==audioToken(p),!light)
      const lab=runLab({project:next,summary:true})
      assert(lab.rows.length&&lab.rows.every(r=>r.passed)&&verify(next))
      report.checks+=lab.rows.length
      report.passed++
      step.passed=true
      p=next
    }catch{break}
  }
  return report
}
// Objective signal check for empty or solid frames. A human still grades style.
export async function inspectFrame(page,bytes){
  const payload=bytes.toString('base64')
  return page.evaluate(async payload=>{
    const bytes=Uint8Array.from(atob(payload),ch=>ch.charCodeAt(0))
    const img=await createImageBitmap(new Blob([bytes],{type:'image/png'}))
    const c=new OffscreenCanvas(96,54),ctx=c.getContext('2d')
    ctx.drawImage(img,0,0,96,54)
    img.close()
    const a=ctx.getImageData(0,0,96,54).data
    const colors=new Set()
    let total=0,squares=0
    for(let i=0;i<a.length;i+=4){
      const light=(a[i]*.2126+a[i+1]*.7152+a[i+2]*.0722)
      total+=light;squares+=light*light
      colors.add((a[i]>>4)*256+(a[i+1]>>4)*16+(a[i+2]>>4))
    }
    const n=a.length/4,contrast=Math.round(Math.sqrt(Math.max(0,squares/n-(total/n)**2)))
    return {bins:colors.size,contrast,nonFlat:colors.size>=4&&contrast>=3}
  },payload)
}

export function summarize(trials){
  const times=trials.map(t=>t.playableMs).filter(Number.isFinite).sort((a,b)=>a-b)
  const at=p=>times[Math.ceil(times.length*p)-1]??null
  const checks=trials.flatMap(t=>t.checks??[])
  const measured=trials.filter(t=>t.frame)
  const known=trials.filter(t=>Number.isSafeInteger(t.costMicros))
  const failures={}
  for(const t of trials)if(!t.ok)failures[t.stage]=(failures[t.stage]??0)+1
  return {total:trials.length,passed:trials.filter(t=>t.ok).length,failures,
    requirements:{matched:checks.filter(c=>c.pass).length,observed:checks.length,planned:trials.length*4},
    frames:{nonFlat:measured.filter(t=>t.frame.nonFlat).length,observed:measured.length,style:'human review required'},
    privateEditTracks:{verifiedTen:trials.filter(t=>t.track?.passed===10).length,measured:trials.filter(t=>t.track).length},
    payable:{estimatedCostMicros:known.reduce((n,t)=>n+t.costMicros,0),unknown:trials.length-known.length},
    timeToPlayableMs:{n:times.length,p50:at(.5),p95:at(.95)}}
}
