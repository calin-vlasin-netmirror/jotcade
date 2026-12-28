// Keep the platform's diagnosis separate from both its measured completion and
// the independent probes. In particular, a passing draft may be a checkpoint
// from *before* a broken patch. A disagreement is evidence to inspect.
import assert from 'node:assert/strict'

export const labels={
  complete:'Finalizat pe server',gameplay:'Problemă de joc',evaluator:'Problemă de evaluare',
  implementation:'Implementare',presentation:'Prezentare vizuală',
  unverified:'Dovezi insuficiente',service:'Serviciu',budget:'Buget',clarification:'Clarificare',unknown:'Fără diagnostic',
}

export function indicators(raw,verified,audit,browser){
  const diagnosis=raw.status==='complete'?'complete':
    typeof raw.diagnosis==='string'&&raw.diagnosis!=='complete'&&Object.hasOwn(labels,raw.diagnosis)?raw.diagnosis:'unknown'
  const measured=audit?.runs===4
  const passed=measured&&audit.passed===true
  const missed=measured&&audit.passed===false
  return {
    diagnosis,hiddenMeasured:measured,hiddenMiss:missed,
    hiddenPassIncomplete:!verified&&passed,hiddenMissComplete:verified&&missed,
    browserPassIncomplete:!verified&&!!browser?.passed,
    bothPassIncomplete:!verified&&passed&&!!browser?.passed,
    hiddenPassKeyboardMiss:passed&&!!browser?.launched&&!browser.passed,
    hiddenMissKeyboardPass:missed&&!!browser?.passed,
  }
}

export function disagreements(rows){
  const count=key=>rows.filter(row=>row[key]).length
  return {
    measured:count('hiddenMeasured'),missed:count('hiddenMiss'),
    hiddenPassIncomplete:count('hiddenPassIncomplete'),hiddenMissComplete:count('hiddenMissComplete'),
    browserPassIncomplete:count('browserPassIncomplete'),bothPassIncomplete:count('bothPassIncomplete'),
    hiddenPassKeyboardMiss:count('hiddenPassKeyboardMiss'),hiddenMissKeyboardPass:count('hiddenMissKeyboardPass'),
  }
}

export function breakdown(rows){
  const groups=new Map()
  for(const row of rows){
    if(!groups.has(row.diagnosis))groups.set(row.diagnosis,[])
    groups.get(row.diagnosis).push(row)
  }
  return Object.fromEntries([...groups].sort((a,b)=>b[1].length-a[1].length).map(([name,group])=>{
    const count=key=>group.filter(row=>row[key]).length
    return [name,{count:group.length,playable:count('playable'),verified:count('verified'),
      hidden:count('hidden'),measured:count('hiddenMeasured'),hiddenPassed:count('hiddenPassed'),
      hiddenMiss:count('hiddenMiss'),launched:count('keyboardLaunched'),won:count('keyboardWon'),
      costUSD:group.reduce((sum,row)=>sum+row.costMicros,0)/1e6}]
  }))
}

// Pair once by frozen case ID, even when the two asynchronous runs finished
// in different orders. Missing games stay in each eligible denominator.
export function transitions(current,previous){
  const before=new Map(previous.map(row=>[row.id,row]))
  assert.equal(before.size,previous.length)
  assert.equal(current.length,previous.length)
  const pairs=current.map(row=>{
    const old=before.get(row.id)
    assert(old&&old.prompt===row.prompt&&old.hidden===row.hidden,'Unpaired case '+row.id)
    before.delete(row.id)
    return [old,row]
  })
  function change(key,eligible=()=>true){
    const group=pairs.filter(([a,b])=>eligible(a)&&eligible(b))
    return {count:group.length,
      improved:group.filter(([a,b])=>!a[key]&&b[key]).length,
      declined:group.filter(([a,b])=>a[key]&&!b[key]).length,
      both:group.filter(([a,b])=>a[key]&&b[key]).length}
  }
  return {
    playable:change('playable'),playableFirst:change('playableFirst'),
    first:change('first'),verified:change('verified'),strict:change('strict'),
    hiddenPassed:change('hiddenPassed',r=>r.hidden),keyboardWon:change('keyboardWon',r=>!!r.keyboardStatus),
  }
}
