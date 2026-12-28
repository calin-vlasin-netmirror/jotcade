import {requiredProofs} from '../../src/director/requirements'
import {isGameDesign,type DesignStep,type GameDesign,type Proof} from '../../src/director/types'

export const editPlanGuide=[
  'This is a change to an existing game. Plan one implementation step per distinct requested change, combining closely related changes. Default to one step unless the creator requested a specific count or independent features.',
  'Put preservation, regression tests and existing win or loss conditions in acceptance and proofs of the same step. Never create another step just to keep or verify earlier work. Do not add the same ability twice. A second implementation step must name a different concrete change in both its title and prompt.',
].join(' ')

const normalized=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim()
const preserve=/^(?:keep|preserve|maintain|retain|pastreaza|mentine|conserva)\b/
const verify=/^(?:verify|validate|check|confirm|retest|test|verifica|valideaza|confirma|retesteaza|testeaza)\b/
const regression=/^(?:regression (?:test|check)|(?:verificare|verificarea|test|teste) de regresie|preservation of|pastrarea|mentinerea)\b/
// Ambiguity must favor implementation. A preservation clause often precedes
// the actual change, e.g. "Keep the chase but lower the boost cooldown".
const change=/\b(?:but|instead|except|dar|insa|in schimb|exceptand|adauga|introdu|creeaza|implementeaza|construieste|modifica|schimba|inlocuieste|muta|actualizeaza|regleaza|ajusteaza|creste|scade|mareste|micsoreaza|redu|elimina|sterge|corecteaza|repara|extinde|imbunatateste|seteaza|permite|activeaza|dezactiveaza|fa|pune|leaga|integreaza|conecteaza|adaugarea|modificarea|schimbarea|add|introduce|create|implement|build|change|replace|move|update|adjust|increase|decrease|raise|lower|reduce|remove|delete|correct|fix|extend|improve|set|allow|enable|disable|make|put|connect|integrate|tune|rebalance|redesign)\b/

// Saved plans predate the distinction between an edit and a regression
// check. Require agreement across both fields, never infer it from a gate
// (win and controls are also ordinary implementation requirements).
export function isVerificationStep(step:DesignStep,index:number):boolean{
  if(index<1)return false
  const title=normalized(step.title),prompt=normalized(step.prompt)
  if(!(preserve.test(title)||verify.test(title)||regression.test(title))||
    !(preserve.test(prompt)||verify.test(prompt)))return false
  // Explicit negation is a preservation request, not an implementation.
  const text=(title+' '+prompt).replace(/\b(?:fara sa (?:elimini|schimbi|modifici|adaug[iă])|without (?:changing|adding|removing)|do not (?:change|add|remove))\b/g,'')
  return !change.test(text)
}

function sameProof(a:Proof,b:Proof){
  return a.label===b.label&&a.control===b.control&&a.effect===b.effect&&(a.minimum??0)===(b.minimum??0)
}

function merge(previous:DesignStep,step:DesignStep){
  const join=(a:string,b:string)=>a===b?a:a+'\n'+b
  const merged:DesignStep={...previous,prompt:join(previous.prompt,step.prompt),
    acceptance:join(previous.acceptance,step.acceptance),roles:[...new Set([...previous.roles,...step.roles])]}
  if(step.check==='win'||previous.check!=='win'&&step.check==='controls')merged.check=step.check
  // Preserve explicit proofs and any implicit control/win checks contributed
  // by the old step gates. Never truncate an acceptance or drop a test to fit.
  if(previous.proofs||step.proofs){
    merged.proofs=[...(previous.proofs??[])]
    for(const proof of step.proofs??[])if(!merged.proofs.some(p=>sameProof(p,proof)))merged.proofs.push(proof)
    for(const proof of [...requiredProofs(previous),...requiredProofs(step)]){
      if(requiredProofs(merged).some(p=>p.control===proof.control&&p.effect===proof.effect&&
        (p.minimum??0)===(proof.minimum??0)))continue
      merged.proofs.push(proof)
    }
  }
  return merged
}

// Audit only newly planned edits, before witness indices exist. Explicit
// build counts, authored changes and already persisted plans keep their order.
export function auditEditPlan(plan:GameDesign):GameDesign{
  const steps:DesignStep[]=[]
  for(const [index,step] of plan.steps.entries()){
    const previous=steps.at(-1)
    if(previous&&(isVerificationStep(step,index)||
      previous.title===step.title&&previous.prompt===step.prompt&&previous.acceptance===step.acceptance)){
      const combined=merge(previous,step)
      if(isGameDesign({...plan,steps:[combined]})){
        steps[steps.length-1]=combined
        continue
      }
    }
    steps.push(step)
  }
  return steps.length===plan.steps.length?plan:{...plan,steps}
}
