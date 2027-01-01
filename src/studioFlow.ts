import type {CreativeFormat, Message} from './studioChat'
import type {DesignMemory} from './director/types'
import type {BuildRetry} from './creative/buildRetry'
import {pinIn,saidIn} from './pin'

const plain=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[\s-]+/g,' ').trim()
const placeholders=new Set(['Make an implementation plan for the idea we just discussed.','Build the game we just planned.','Apply the changes we just discussed.'])
const assent=/^(?:(?:ok|yes|sure|da|perfect|bun|bine)[.,! ]*)?(?:go ahead|go for it|build it|make it|apply (?:it|that|this|the changes)|do it|as discussed|use that|fa(?: mi)? (?:asa|asta|tot)|hai sa (?:facem|implementam)|aplica|implementeaza|cum am (?:discutat|stabilit))\b/
// A short yes accepts the whole proposal. "Make it faster" asks for something else.
const approval=/^(?:(?:ok|okay|yes|sure|da|sigur|perfect|exact|bun|bine)\b[.,! ]*)+(?:(?:please|te rog)[.,! ]*)?$/
const tweak=/^(?:(?:ok|yes|sure|da|perfect|bun|bine)[.,! ]*)?(?:make it (?!(?:now|today|please|(?:all )?happen|work|exactly|for me|with|right (?:now|away)|(?:so|all|real)(?=[.,!]|$)|(?:just )?(?:like (?:that|this|you|we)|as (?:is|you|we|discussed|agreed|planned|described|suggested|proposed))|the way (?:you|we))(?!\w))|fa(?: mi)? (?:asa|asta|tot) (?:sa |(?:(?:si|putin|un pic) )?mai (?!intai\b)))/
const accepts=(s:string)=>approval.test(s)||assent.test(s)&&!tweak.test(s)
const ask=/^(?!cum am (?:discutat|stabilit)\b)(?:what|how|which|where|why|should|would|could we|can (?:i|we)|is (?:it|this)|tell me|give me ideas|suggest|explain|brainstorm|cum|ce|cate|cati|cat (?:de|costa|timp|dureaza|ar|mai|e|este|va|ma|sa|trebuie)|unde|cand|de ce|pot (?:sa|eu|si|fi|avea|adauga|face|folosi|schimba|modifica|edita|genera|pune|muta|sterge|crea|juca|publica|vinde|vedea|exporta|importa|descarca|invita)|putem|oare|crezi|recomanda|sugereaza|explica|spune mi|as putea|am putea|da mi (?:idei|sugestii))\b/
const change=/^(?:(?:please|te rog|ok|da|hai|acum)[, ]+)*(?:build|generate|make|create|add|put|move|give|improve|fix|increase|decrease|apply|update|implement|redesign|remove|change|edit|adjust|set|turn|let me|i (?:want|need)|vreau|fa|adauga|schimba|cre[e]?aza|genereaza|pune|mareste|scade|muta|repara|modifica|scoate|elimina|transforma|construieste|sa (?:facem|cre[aă]m|fie|adaugam|implementam))\b/
const planOnly=/\b(?:doar (?:discutam|idei|planifica\w*|explica\w*)|nu (?:construi|implementa|genera|modifica)|just (?:discuss|ideas|explain|plan)|do (?:not|nothing)|don['’]t (?:build|change|implement|generate)|brainstorm only)\b/
// A design request can start with "I want" and still explicitly rule out a build.
// Keep exclusions about individual game features scoped to those features.
const discussionOnly=/\b(?:doar (?:sa )?(?:discutam|idei|sugestii|explicatii|un plan|planificam)|just (?:discuss|ideas|explain|plan|a plan)|brainstorm only|no changes yet|(?:do not|don['’]t) (?:build|generate|implement)(?: (?:this|it|the game))?(?: yet| for now)?(?=[,.!? ]*$|[,!?.])|nu (?:construi|implementa|genera)(?: (?:jocul|asta|nimic))?(?: inca| acum)?(?=[,.!? ]*$|[,!?.]))\b/
const select=/^(?:(?:ok|da|yes|please)[,.! ]+)?(?:(?:aleg|alege|merg pe|vreau|aplica|foloseste|i choose|i want|go with|choose|pick|use|apply) )?(?:varianta|optiunea|ideea|propunerea|option|idea|suggestion|choice)\s*#?(\d+)\b/

// Decide which action to recommend. No heuristics execute a paid operation.
export function studioIntent(text:string,planned=false){
  const s=plain(text)
  if(!s)return planned?'build':'chat'
  if(ask.test(s)||s.endsWith('?')||discussionOnly.test(s)||/^(?:compara|compare|nu vreau|nu aleg|reject|i reject)\b/.test(s)||
    (!change.test(s)&&planOnly.test(s)))return 'chat'
  if(assent.test(s)||change.test(s)||select.test(s)||/^rename\b/.test(s))return 'build'
  return 'idea'
}

// "In fundal" also describes music and scenery behind the game.
const background=/\b(?:(?:construieste|construiti|ruleaza|lucreaza|continua)(?: (?!muzic|sunet|melodi)\w+){0,2}|(?:fa|genereaza|creeaza)(?: mi)?(?: (?:l|o|asta|tot|totul|jocul|build ul|versiunea|nivelul))?|jocul|build ul) in fundal\b/
export function needsPlan(text:string){
  const s=plain(text)
  if(text.length>2400)return true
  if(studioIntent(text)==='chat')return false
  return /\b(?:autonomous(?:ly)?|build (?:this |it |the game )?in (?:the )?cloud|cloud build|in cloud|ruleaza autonom|pas cu pas|step by step|multi step|(?:in |cu )?(?:[2-8]|mai multe|multiple|several) (?:build steps|etape de (?:constructie|implementare)))\b/.test(s)
    || background.test(s)
    || (text.length>=1000&&text.split(/[\n;•]/).filter(x=>x.trim()).length>=5)
}

// An autonomous or multi-step build can start directly. Keep an explicit
// request to review the plan or approve steps on the guided route.
export function asksForReview(text:string){
  return /\b(?:professional build|step by step|(?:review|approve) (?:the |each )?(?:plan|design|step)|pas cu pas|aprob\w* (?:planul|fiecare pas))\b/.test(plain(text))
}

// Only a creator's own messages may introduce executable play checks. Also
// strip the Developer plan's "| test" suffix from assistant suggestions.
function proposalText(text:string){
  const simulation=/^(?:duo\s+)?(?:idle|wait|left|right|up|down|a|b|c|tap)\b[^:]*:\s*(?:stage|state|score|win|lose|running|draw)\b/i
  return text.replaceAll('**','').split(/\r?\n/)
    .map(line=>line.replace(/\s+\|\s*(?:duo\s+)?(?:draw|idle|wait|left|right|up|down|a|b|c|tap|win|lose|score|state)\b.*$/i,'').trim())
    .filter(line=>!/^play check [23]d\s*:/i.test(line)&&!simulation.test(line)).join('\n').trim()
}

// Numbered alternatives in a discussion are what the user saw. The chips
// below them are independently generated ideas and can be in another order.
function selectedProposal(reply:Message|undefined,request:string){
  const s=plain(request),choice=s.match(select)
  // Undefined means no selection. An empty string means it needs review.
  if(!choice||studioIntent(request)==='chat')return
  const another=/^\s*(?:,|\/|&|si|sau|or|and|plus)\s*(?:(?:varianta|optiunea|option|idea)\s*)?#?\d+\b/
  if(reply?.role!=='assistant'||another.test(s.slice(choice[0].length)))return ''
  const option=Number(choice[1])
  if(!Number.isSafeInteger(option)||option<1)return ''
  const text=proposalText(reply.text)
  const choices=reply.action==='discuss'?[...text.matchAll(
    /(?:^|\s)(?:[-•] )?(?:(?:varianta|op[țţt]iunea|ideea|propunerea|option|idea|suggestion|choice)\s*#?)?([1-9])[ \t]*[.):–—-](?=\s)/giu
  )]:[]
  if(!choices.length)return proposalText(reply.suggestions?.[option-1]?.prompt??'')
  if(choices.length<2||choices.some((m,i)=>Number(m[1])!==i+1))return ''
  const selected=choices[option-1]
  if(!selected)return ''
  const shared=text.slice(0,choices[0].index).split('\n').filter(line=>
    /^(?:format|shared(?: details)?|common(?: to all)?|for all (?:options|variants)|pentru toate(?: variantele)?|in toate variantele)\s*:/.test(plain(line)))
  const last=choices[choices.length-1]
  const tail=text.slice(last.index!+last[0].length)
  // Only keep a clearly marked summary. An endorsement of a *different*
  // option and the closing lines of the last alternative are not shared.
  const start=tail.search(/(?:\n|[.;] )[ \t]*(?:recomand(?:area mea|are)?|(?:i )?recommend(?:ation)?|shared(?: details)?|common(?: to all)?|pentru toate|în toate variantele|in toate variantele|format)\b/i)
  const end=choices[option]?.index??(start<0?text.length:text.length-tail.length+start)
  const picked=proposalText(text.slice(selected.index!+selected[0].length,end)).replace(/;$/,'')
  if(!picked)return ''
  const summary=start<0?'':tail.slice(start+1).trim()
  const refersElsewhere=[...plain(summary).matchAll(/\b(?:varianta|optiunea|ideea|option|choice|idea) #?([1-9])\b/g)]
    .some(m=>Number(m[1])!==option)
  return [...shared,picked,refersElsewhere?'':summary].filter(Boolean).join('\n')
}

function briefHistory(messages:Message[],version:number|undefined){
  // Start after the last candidate, including discarded builds. Messages from
  // earlier versions or a different workflow must never act as new instructions.
  return messages.slice(messages.findLastIndex(m=>m.action==='build')+1)
    .filter(m=>m.version===version&&m.text.trim()&&!placeholders.has(m.text))
}

export function needsChoiceReview(messages:Message[],draft:string,version:number|undefined):boolean{
  return selectedProposal(briefHistory(messages,version).at(-1),draft)===''
}

export function conversationBrief(messages:Message[],draft:string,version:number|undefined,max:number){
  const relevant=briefHistory(messages,version)
  const parts:string[]=[]
  const add=(value:string)=>{const v=value.trim();if(v&&v!==parts.at(-1))parts.push(v)}
  const current=draft.trim()
  const addTurn=(text:string,prior?:Message,active=false)=>{
    if(prior?.role==='assistant'){
      const selected=selectedProposal(prior,text)
      if(selected)add(selected)
      else if(active&&selected===undefined&&(accepts(plain(text))||(!text&&prior.action==='plan'))){
        const proposal=proposalText(prior.text)
        if(proposal)add('Proposed design for review\n'+proposal)
      }
    }
    add(text)
  }
  // What an earlier message pointed at counts only for a yes to it. Any other request would become a change to that one thing.
  const last=relevant.findLastIndex(m=>m.role==='user'),yes=!current||!pinIn(current)&&accepts(plain(current))
  relevant.forEach((m,i)=>{if(m.role==='user')addTurn(yes&&i===last?m.text:saidIn(m.text),relevant[i-1])})
  addTurn(current,relevant.at(-1),true)
  const included:string[]=[]
  let available=max,omitted=0
  for(let i=parts.length-1;i>=0;i--){
    const size=parts[i].length+(included.length?2:0)
    if(size>available){omitted++;continue}
    included.unshift(parts[i]);available-=size
  }
  return {text:included.join('\n\n'),omitted,previous:Math.max(0,included.length-Number(!!current))}
}

// Private owner notes always take precedence over historical design choices.
// Do not treat old simulations as current, or turn proposal text into rules.
export function durableNotes(manual:string|undefined,memory?:DesignMemory){
  const notes=manual?.trim()||''
  if(!memory)return notes
  const lines=notes?[notes]:[]
  const previous=[memory.objective,...memory.decisions.slice().reverse()]
  for(const item of previous){
    if(!item||lines.includes(item))continue
    const line='Earlier design · '+item
    if([...lines,line].join('\n').length<=900)lines.push(line)
  }
  return lines.join('\n')
}

export const repairHint:Record<BuildRetry,string>={
  playtest_behavior:'The controls or outcome did not match the playtest. Retry from the same starting point.',
  playtest_presentation:'The scene or feedback failed a visual check. Retry the presentation while keeping the rules.',
  playtest_rules:'The rules could not run together. Retry with a smaller set of linked steps.',
  playtest_map:'The route or starting position failed. Retry the layout while keeping the goal.',
  playtest_brief:'The result missed a requirement. Review your brief or try a checked build.'
}

export function freeAlternative(idea:string,format:CreativeFormat){
  const s=plain(idea)
  if(format==='fps'||format==='arena')return
  if(format!=='2d'&&/\b(racing|racers?|race|hover ?cars?|canyon|curse|masina|car|vehicul\w*)\b/.test(s))return 'race'
  if(format!=='3d'&&/\b(pearls?|scafandru|diver|dive|perle|submarin|underwater|ocean|reef)\b/.test(s))return 'dive'
  return format==='3d'?'rescue':'forge'
}

export const seeds=[
  'Build a 2D rescue game. Steer a firefly with the arrows, lead three lost moths to a lantern and avoid rain. Show how many are home.',
  'Make a 3D sky courier game. Fly between floating gardens with WASD. Collect seeds and bring them back before the storm reaches the last island.',
  'Create a 2D workshop puzzle. Trade two stones for a bridge tile, build the missing crossing and lead a traveler home. Show the recipe on screen.',
  'Build a 3D rover game. Drive with the arrow keys, collect three solar cells and return to the landing pad before nightfall.'
]
