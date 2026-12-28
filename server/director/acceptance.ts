import {authorChecks} from '../../src/creative/authorChecks'
import type {StageCheck} from '../../src/director/types'

import {MAX_MECHANIC_QUOTE,type Mechanic} from '../../src/director/mechanics'

export type MechanicExperiment={id:number,actions:string,comparison:string}

// Independent review still sees these clauses verbatim. A direction about
// appearance or an invariant cannot be witnessed by a change to a numeric
// field. Match complete, unambiguous clauses only. Mixed cases stay intact.
export function reviewKind(quote:string){
  const q=quote.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()
    .replace(/[.!]+$/,'').replace(/\s+/g,' ')
  if(/^(?:start(?:ing)?(?: (?:score|points?))?(?: at| with)? (?:zero|0)(?: points?)?|(?:pornesc|incep|porneste|incepe) (?:de la|cu) (?:zero|0)(?: puncte)?|(?:score|scorul) (?:starts at|porneste de la|incepe de la) (?:zero|0))$/.test(q))
    return 'initial state'
  if(/^(?:(?:show|display|indicate|arata|afiseaza) (?:the |my )?(?:progress|progresul)|make (?:each|every|all) (?:step|transition|change)s? visible|(?:arata|afiseaza) fiecare (?:tranzitie|schimbare|pas))$/.test(q))
    return 'visual feedback'
  if(/^(?:art direction|visual style|stil vizual|directie artistica)[: ]+[\p{L} -]{1,48}$/u.test(q)&&
    !/\b(?:when|until|after|if|before|while|cand|pana|dupa|daca|la|inainte|on|and|si)\b/.test(q))
    return 'art direction'
  if(/^(?:no (?:other )?(?:scoring|automatic (?:movement|motion)|timer|time limit)(?:(?:, | or | and )(?:automatic (?:movement|motion)|timer|time limit|scoring))*|fara (?:alte puncte|miscare automata|cronometru|timer|timp limita|limita de timp)(?:(?:, | sau | si )(?:fara )?(?:miscare automata|cronometru|timp(?: limita)?|limita de timp|timer))*)$/.test(q))
    return 'invariant'
  if(/^(?:one (?:key )?press per action(?:, no timer(?: or automatic movement)?)?|o apasare (?:per|pentru fiecare) actiune)$/.test(q))
    return 'press and hold'
}

export type CreatorScope={
  mechanics?:Mechanic[]
  compareIdle?:boolean
  prompt:string
  directorBrief?:string
  active?:string
  deferred?:string[]
  goal?:StageCheck
}

// Both models classify by meaning in the original language. These guards
// pin explicit creator instructions even when a model chose a weaker check.
// A time limit for the verifier must never change the type of the game.
export function creatorGoal(prompt:string,fallback:StageCheck='win'):StageCheck{
  if(authorChecks(prompt).tests.some(t=>t.field==='won'))return 'win'
  const text=prompt.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ')
  if(/\b(?:no (?:player )?(?:input|interaction|controls)|non[- ]interactive|spectator only|watch only|fara (?:comenzi|interactiune|controlul jucatorului)|doar de privit|sin (?:interaccion|controles)|sans interaction|ohne interaktion)\b/.test(text))return 'play'
  if(/\b(?:(?:no|without) (?:a |any )?(?:win(?:ning)?(?: condition)?|victory|ending|end goal|finish line)|never ends?|fara (?:un |o )?(?:final|sfarsit|victorie|conditie de castig)|sin (?:victoria|final)|sans (?:victoire|fin)|ohne (?:sieg|ende))\b(?! (?:until|unless|before|without|screen|animation|sound|message|pana|inainte|fara))/.test(text))return 'controls'
  if(/\b(?:to win|win (?:if|after|when|by)|wins? the (?:game|race|match)|reach the (?:exit|finish)|castig(?:i|a)? (?:la|daca|dupa|cand|prin)|ajung(?:i)? la (?:iesire|sosire)|para ganar|gano si|pour gagner|je gagne|um zu gewinnen|per vincere|para vencer)\b/.test(text))return 'win'
  if(/\b(?:open[- ]ended|endless (?:game|runner|survival)|as long as (?:i|you) can|cat mai mult timp|joc (?:infinit|nelimitat)|runner infinit)\b/.test(text))return 'controls'
  return fallback
}

// The design and its memory have a stricter size limit than the original
// request. Keep only exact highlights here. Coverage uses the full source
// below so that even a valid but cherry-picked quote cannot hide a negation.
export function creatorConstraints(prompt:string,proposed:unknown[],sources:string[]=[]){
  const highlights=proposed.map(item=>typeof item==='string'?item.trim():
    typeof item==='number'&&Number.isSafeInteger(item)?sources[item-1]:undefined)
  return [...new Set(highlights.filter((s):s is string=>!!s&&s.length<=MAX_MECHANIC_QUOTE&&prompt.includes(s)))].slice(0,12)
}

// Preserve the creator's complete wording, including durations, exceptions,
// alternatives and exclusions omitted by the planner. Group adjacent clauses
// to fit the review's six rows, with up to two references per row.
export function reviewChecklist(prompt:string){
  const source=prompt.trim()
  const starts=[0]
  for(const m of source.matchAll(/(?<=[.!?;])\s+|[。！？；]\s*|[\r\n]+/gu)){
    const next=m.index+m[0].length
    if(next<source.length)starts.push(next)
  }
  const groups=Math.min(12,starts.length)
  const offset=(i:number)=>starts[Math.floor(i*starts.length/groups)]??source.length
  return Array.from({length:groups},(_,i)=>source.slice(offset(i),offset(i+1)).trim())
}

// The planner only selects numbered passages. The server owns their spelling
// and boundaries, even when the rule itself is inferred or translated. The
// reviewer still receives every group above, independently of these choices.
export function planningSources(prompt:string){
  const passages:string[]=[]
  for(let rest of reviewChecklist(prompt)){
    while(rest.length>MAX_MECHANIC_QUOTE){
      // Prefer a word boundary. Bound the number of passages on a long
      // uninterrupted brief, without cutting a UTF-16 surrogate pair.
      let end=MAX_MECHANIC_QUOTE
      while(end>MAX_MECHANIC_QUOTE/2&&!/\s/u.test(rest[end]))end--
      if(end===MAX_MECHANIC_QUOTE/2)end=MAX_MECHANIC_QUOTE
      if(/[\uD800-\uDBFF]/.test(rest[end-1]))end--
      passages.push(rest.slice(0,end).trimEnd())
      rest=rest.slice(end).trimStart()
    }
    if(rest)passages.push(rest)
  }
  return passages
}

// Keep the full request once. A short index avoids duplicating a long
// creator brief inside the bounded planning request.
export function sourceStarts(sources:string[]){
  return Object.fromEntries(sources.map((s,i)=>[i+1,Array.from(s).slice(0,32).join('')]))
}

// Older responses carry free-text quotes. Keep exact ones. If a short
// request was paraphrased, preserve its full context, including negations.
// On longer requests use an identifiable passage, never generated wording.
export function legacyPassage(prompt:string,sources:string[],quote:string){
  if(prompt.includes(quote)&&quote.length<=MAX_MECHANIC_QUOTE)return quote
  if(prompt.trim().length<=MAX_MECHANIC_QUOTE)return prompt.trim()
  const words=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/[\p{L}\p{N}]+/gu)??[]
  const requested=new Set(words(quote))
  let best:string|undefined,score=0
  for(const source of sources){
    let overlap=0
    for(const word of new Set(words(source)))if(requested.has(word))overlap+=word.length
    if(overlap>score){best=source;score=overlap}
  }
  return best
}
