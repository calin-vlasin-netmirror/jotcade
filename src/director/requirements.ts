import type {DesignStep,Proof} from './types'

export function requiredProofs(item:DesignStep){
  const specs:Proof[]=[...(item.proofs??[])]
  // Existing designs without any proof list keep the original playtest gates.
  if(item.proofs&&item.check==='win'&&!specs.some(p=>p.effect==='won'))
    specs.push({control:'any',effect:'won',label:item.acceptance})
  if(item.proofs&&item.check==='controls'&&!specs.some(p=>p.effect!=='manual'))
    specs.push({control:'any',effect:'change',label:item.acceptance})
  return specs
}
