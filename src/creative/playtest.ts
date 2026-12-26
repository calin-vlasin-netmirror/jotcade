// Generated build metadata only. It never becomes part of the playable file or public release.
export type RepairReason='validation'|'simulation'|'prompt'
export type PlaytestCombination={
  mechanics:{id:string;label:string;dependsOn:string[]}[]
  tests:{actions:string;field:string;outcome:string;passed:boolean;ticks:number}[]
}
export type PlaytestReport={
  status:'passed'|'partial'
  ticks:number
  runs:number
  won:boolean
  repaired:boolean
  repairCount?:number
  repairReason?:RepairReason
  checks:{origin?:'specialist'|'proof'|'creator';requirement:string;status:'matched'|'unverified';evidence:string}[]
  combination?:PlaytestCombination
}

const plain=(v:unknown,limit:number):v is string=>
  typeof v==='string'&&v.length<=limit&&!!v.trim()&&!/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(v)

// The report can come from session storage as well as the network. Validate
// the optional links separately so an old client still has its basic results.
export function readCombination(value:unknown):PlaytestCombination|undefined {
  if(!value||typeof value!=='object')return
  const {mechanics,tests}=value as PlaytestCombination
  if(!Array.isArray(mechanics)||!mechanics.length||mechanics.length>12||!Array.isArray(tests)||tests.length>4)return
  const ids=new Set<string>()
  const clean:PlaytestCombination={mechanics:[],tests:[]}
  for(const item of mechanics){
    if(!item||!plain(item.id,24)||!/^[a-z][a-z0-9_]*$/.test(item.id)||ids.has(item.id)||!plain(item.label,100)||
      !Array.isArray(item.dependsOn)||item.dependsOn.length>11)return
    ids.add(item.id)
    clean.mechanics.push({id:item.id,label:item.label,dependsOn:[...item.dependsOn]})
  }
  for(const {id,dependsOn} of clean.mechanics){
    if(new Set(dependsOn).size!==dependsOn.length||dependsOn.some(key=>key===id||!ids.has(key)))return
  }
  for(const row of tests){
    if(!row||!plain(row.actions,200)||!plain(row.field,80)||!plain(row.outcome,160)||
      typeof row.passed!=='boolean'||!Number.isSafeInteger(row.ticks)||row.ticks<0||row.ticks>600)return
    clean.tests.push({actions:row.actions,field:row.field,outcome:row.outcome,passed:row.passed,ticks:row.ticks})
  }
  return clean
}
