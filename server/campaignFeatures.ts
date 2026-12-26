import { minStageSeconds, type StageSpec } from '../src/game2d/stages'

export const mechanics = ['enemies','moving','boss','doubleJump','dash'] as const
type Mechanic = typeof mechanics[number]
type Switches = Partial<Record<Mechanic|'shield'|'magnet',boolean>> & {
  weapon?:StageSpec['weapon']|false
  blaster?:false
  boomerang?:false
  powerups?:StageSpec['powerups']|false
}
type Target={kind:'stage'|'world';index:number}
type Instruction = {switches:Switches;target?:Target;finalBoss:boolean}
const enemy=/\b(?:(?:patrolling|moving|walking|roaming) )?(?:enem(?:y|ies)|inamic(?:ul|ii?)?|dusman(?:ul|ii?)?)(?: (?:care (?:se misca|patruleaza)|mobili|miscatori))?\b/g
const moving=/\b(?:(?:moving|mobile) (?:platforms?|ledges?)|platform(?:e(?:le)?|a) (?:mobil[ae]|miscatoare|care se misca))\b/g
const boss=/\b(?:final )?(?:boss(?:es|ul|ii?)?|bosi(?:i)?)(?: final)?\b/g
const doubleJump=/\b(?:double[ -]?jump(?:ing)?|double leaps?|saritura dubla|sarituri duble|salt(?:ul)? dublu|a doua saritura)\b/g
const dash=/\b(?:dash(?:ing|es|(?:-| )?ul)?|sprint(?:ul)? rapid)\b/g
const abilities=/\b(?:special abilities|special ability|abilitat(?:i(?:le)?|e) special[ae])\b/g
const powerups=/\b(?:power[ -]?ups?(?:-?uri(?:le)?)?|bonusuri(?:le)?)\b/g
const shield=/\b(?:shield(?:s)?|scut(?:ul|uri(?:le)?)?)\b/g
const magnet=/\b(?:coin magnet(?:s)?|magnet(?:ul|i|ii|s)?(?: (?:de |pentru )?monede)?)\b/g
const weapon=/\b(?:weapons?|arm[ae](?:le)?)\b/g
const blaster=/\b(?:blaster(?:ul|s)?|laser gun)\b/g
const boomerang=/\b(?:boomerang(?:s)?|bumerang(?:ul)?)\b/g
const target=/\b(stage|level|nivel(?:ul)?|stagiul|etapa|world|lumea|lume) *(?:# *)?(\d+)\b/g
const on='add|enable|include|put|activate|introduce|equip|set|change|turn on|switch(?: on)?|use|adauga|introdu|pune|activeaza|porneste|vreau|schimba|seteaza|foloseste|echipeaza'
const off='remove|disable|delete|turn off|switch off|without|no|scoate|elimina|dezactiveaza|opreste|sterge|fara|renunta la|nu (?:mai )?vreau'
const action=new RegExp('\\b('+off+'|'+on+')\\b','g')
const disable=new RegExp('^(?:'+off+')$')
const featurePatterns={enemies:enemy,moving,boss,doubleJump,dash,abilities,powerups,shield,magnet,weapon,blaster,boomerang}
const lastStage=/\b(?:(?:last|final) (?:level|stage)|ultimul (?:nivel|stagiu)|ultima etapa)\b/
const lastWorld=/\b(?:(?:last|final) world|ultima lume)\b/
const shopTerm=/\b(?:shop(?:-?ul)?|magazin(?:ul)?|inventar(?:ul)?|inventory|(?:coin|item|upgrade|in-game|a|the) store)\b/g
const questTerm=/\b(?:npcs?(?:-?(?:uri(?:le)?|ul))?|(?:side[ -]?)?quests?(?:-?uri(?:le)?)?|missions?|misiun(?:ea?|i(?:le)?)|talking (?:guides?|characters?)|personaje cu care (?:sa )?(?:pot )?(?:discuta|vorbi))\b/g
const guideTerm=/\b(?:npcs?(?:-?(?:uri(?:le)?|ul))?|guides?|ghid(?:ul|ii?)?|personaj(?:e(?:le)?|ul))\b/g
const dialogue=/\b(?:chat(?:ting)?|chat-?ul|conversations?|dialogues?|talk(?:ing)?|speak(?:ing)?|conversati(?:a|e|ei|i(?:le)?)|discut(?:a|i[ae]|iei|ii(?:le)?)?|dialog(?:ul|uri(?:le)?)?|vorb(?:i|esc|easca))\b/
const goalTerm=/\b(?:(?:side[ -]?)?quests?(?:-?uri(?:le)?)?|missions?|misiun(?:ea?|i(?:le)?)|objectives?|obiective)\b/g
const linked=/\b(?:chains?|chained|linked|connected|sequential(?:ly)?|multi[ -]?step|(?:two|three|\d+)[ -]steps?|(?:doi|trei|\d+) pasi|lant(?:uri(?:le)?|ul)?|legate|conectate|inlantuite|succesive|consecutive|una dupa alta)\b/g
const perLevel=/\b(?:per|each|every|in a|pe(?: un)?|in fiecare|la fiecare) (?:level|stage|nivel|stagiu|etapa)\b/

// Scripted tasks are the default. A request for conversational generation
// or several linked goals uses the existing AI chat setting, never a new map.
export function requestsQuestChain(text:string){
  if(text.search(goalTerm)<0)return false
  if(text.search(linked)>=0 || (perLevel.test(text) && /\b(?:[2-9]|\d{2,}|multiple|several|more than one|two|three|four|five|mai multe|doua|trei|patru|cinci) (?:quests?|missions?|misiuni|objectives?|obiective)\b/.test(text)))return true
  const chat=dialogue.test(text) || /\b(?:discutam|vorbim|what i say)\b/.test(text)
  return (chat || text.search(guideTerm)>=0) && /\b(?:genera|generat(?:a|e|ed|ing)?|genereaza|genereze|invent(?:eaza)?|creeze|create (?:new )?(?:missions?|quests?))\b/.test(text) ||
    chat && /\b(?:based on|from our|from the|din conversati[ae]|din discutie|pe baza|in functie de)\b/.test(text)
}

function stripChainWords(text:string){
  return text.replace(goalTerm,' ').replace(linked,' ')
    .replace(/\b(?:ca|genera|genereaza|genereze|generate[ds]?|generat[ae]?|generating|creeze|inventeaza|invent|new|brand|noi|noua|based|our|between|them|am|avea|have|are|mai multe|multiple|several|more than one|intre ele|una de alta|in ordine|pe rand|two|three|doua|trei|[123]|steps?|pasi|each|other|up to|pana la|in a)\b/g,' ')
    .replace(/\b(?:pe baza|in functie de(?: ce)?|noastr[ae]|dupa ce|discutam|vorbim)\b/g,' ')
}
function requestsNpcChat(text:string){
  if(requestsQuestChain(text))return true
  if(text.search(guideTerm)<0)return false
  if(/\b(?:ai(?:[ -]powered)? (?:npcs?|guides?)|(?:npcs?|npc-?uri(?:le)?|guides?) (?:cu|with|prin|powered by) (?:openai|ai))\b/.test(text))return true
  // Turning chat off leaves the scripted dialogue and quest log available.
  if(/\b(?:disable|turn off|switch off|opreste|dezactiveaza)\b/.test(text) && /\bchat(?:-?ul)?\b/.test(text))return true
  if(!dialogue.test(text))return false
  // “ai” is also a common Romanian verb. A reference to NPCs alone
  // selects scripted dialogue and never opts the game into live calls.
  return /\b(?:open[ -]?ai|chatgpt|ai[ -]powered|free[ -](?:form|text)|freely|open[ -]ended|liber[ae]?|ai (?:npc|chat|conversation|dialog|talk)\w*|(?:cu|prin|with|using|via|chat|dialog|conversatii(?:le)?|conversations?) ai)\b/.test(text) ||
    /\b(?:memory|memorie|remember|aminteasca|tina minte)\b/.test(text) && /\b(?:adaptive|adaptate|personalized|personalised|personalizat[ae]|in functie de ce (?:discutam|vorbim))\b/.test(text)
}
const upgrades=/\b(?:upgrades|upgrade-?uri(?:le)?|imbunatatiri(?:le)?)\b/g
const buying=/\b(?:buy(?:ing)?|purchase|spend(?:ing)?|sells?|cumpar[a-z]*|cheltui[a-z]*|vinde)\b/
const coins=/\b(?:coins?|monede(?:le)?)\b/

// The shop, inventory and upgrade catalog are one campaign setting. An
// ordinary request to upgrade the graphics or a weapon must not enable it.
export function mentionsShop(text:string){
  return text.search(shopTerm)>=0 || (text.search(upgrades)>=0 && coins.test(text) && buying.test(text))
}
export function mentionsQuests(text:string){
  return text.search(questTerm)>=0 || requestsNpcChat(text)
}

// A campaign-wide option can have several names in one request. Resolve
// their verbs separately, rejecting conflicting instructions as a group.
type Toggle={enabled:boolean;explicit:boolean}
function campaignToggle(clause:string,terms:RegExp,prior?:Toggle,allowUse=false){
  let toggle=prior
  for(const item of clause.matchAll(terms)){
    const before=clause.slice(0,item.index)
    if(/\b(?:in|into|to|at|for|din|la|pentru) (?:the )?$/.test(before) && /\b(?:music|muzica|sunet\w*|sound\w*|item\w*|shield|scut|magnet|weapon|arm[ae]|blaster|boomerang|bumerang)\b/.test(before))return
    const verb=[...before.matchAll(action)].at(-1)?.[0]
    if(verb && /^(?:use|foloseste|change|schimba|set|seteaza|switch)$/.test(verb) &&
      !(allowUse && /^(?:use|foloseste)$/.test(verb)))return
    const enabled=!verb || !disable.test(verb)
    if(toggle && toggle.enabled!==enabled)return
    toggle={enabled,explicit:!!(toggle?.explicit || verb || /\b(?:with|cu|want)\b/.test(before))}
  }
  return toggle
}

// Only handle unambiguous commands locally. A list can share a target ("add
// enemies and moving platforms in world 2") or use a new verb for a new scope.
// More complex edits go to the bounded, per-stage structured editor.
export function featureRequest(text:string,creating=false) {
  // A visual, sound or balance adjustment is not permission to add a boss.
  if(/\b(?:boss|enemy|moving platform|dash|weapon|shield|magnet|blaster|boomerang) (?:music|sounds?|theme|color|speed|health|art|name|animation|damage|duration|cooldown)\b/.test(text))return
  const instructions:Instruction[]=[]
  let storeToggle:Toggle|undefined,questToggle:Toggle|undefined,chatToggle:Toggle|undefined
  let simple=true
  const perWorld=/\b(?:each world|every world|per world|all worlds|fiecare (?:lume|din lumi)|fiecarei lumi|pe lume|toate lumile)\b/.test(text)
  const clauses=text.split(new RegExp('(?:[,;.] *| (?:and|si|but|dar) +)(?=(?:'+on+'|'+off+')\\b)'))
  for(const clause of clauses){
    const switches:Switches={}
    const refs=[...clause.matchAll(target)]
    // In a new design, "keep it short" describes the requested result.
    // During edits, preservation clauses still require a structured edit.
    if(refs.length>1 || (!creating && /\b(?:keep|pastreaza)\b/.test(clause)) ||
      /\b(?:don't|do not|nu (?:adauga|scoate|pune|elimina)|instead of|in loc de|except|mai putin)\b/.test(clause))return
    const ref=refs[0]
    const scope:Target|undefined=ref ? {kind:/^(world|lume)/.test(ref[1])?'world':'stage',index:Number(ref[2])} :
      lastWorld.test(clause)?{kind:'world',index:-1} : lastStage.test(clause) && !perWorld?{kind:'stage',index:-1}:undefined
    let rest=clause
    const store=mentionsShop(clause),missions=mentionsQuests(clause)
    if(store || missions){
      if(scope || /\b(?:price\w*|pret\w*|cost\w*|discount\w*|real money|bani reali|plati|dollars?|euros?|usd|ron)\b|[$€]|\b\d+ (?:coins?|monede)\b/.test(clause))return
      if(/\b(?:shop|inventory|store|npc|mission|quest) (?:music|sounds?|theme|color|background|name|art|sign|simulator)\b|\bnu (?:mai )?(?:activa|dezactiva|sterge|introduce|modifica|schimba)\b/.test(clause))return
      rest=rest.replace(/\b(?:create|build|creeaza|construieste)\b/g,' ')
    }
    if(store){
      storeToggle=campaignToggle(clause,clause.search(shopTerm)>=0?shopTerm:upgrades,storeToggle)
      if(!storeToggle)return
      rest=rest.replace(shopTerm,' ').replace(upgrades,' ')
        .replace(/\b(?:pe care|care|sa le|le|unde|cumpar[a-z]*|cheltui[a-z]*|monede(?:le)?|colectate|stranse|buy(?:ing)?|purchase|spend(?:ing)?|coins?|collect(?:ed)?|earn(?:ed)?|using|that|can|where|players?|they|in-game|campaign|campanie)\b/g,' ')
    }
    if(missions){
      const chain=requestsQuestChain(clause)
      if(/\b(?:custom|daily|zilnic\w*|rename|numit\w*|named|\d+ npcs?)\b/.test(clause) ||
        (!chain && /\b\d+ (?:quests?|missions?|misiuni)\b/.test(clause)))return
      // A custom goal mentioning an enemy must not populate the map with enemies.
      if(/\b(?:defeat|kill|beat|hunt|reach|inving\w*|omoar\w*|ucid\w*)\b/.test(clause.slice(clause.search(questTerm))))return
      if(requestsNpcChat(clause)){
        if(/^(?:how|what|why|where|when|does|is|are|cum|ce|unde|cand|de ce)\b/.test(clause.trim()))return
        if(/\bnu (?:mai )?(?:vreau|folosi|foloseasca|tina minte)\b/.test(clause))return
        if(/\b(?:scripted|scriptat\w*|offline|anonymous|guests?|anonim\w*|without (?:login|ai|openai)|fara (?:cont|autentificare|ai|openai))\b/.test(clause))return
        chatToggle=campaignToggle(clause,clause.search(guideTerm)>=0?guideTerm:goalTerm,chatToggle,true)
        if(!chatToggle)return
        if(chain)rest=stripChainWords(rest)
        rest=rest.replace(guideTerm,' ').replace(dialogue,' ')
          .replace(/\b(?:folosind|tina minte|conversatia|discutia|in functie de ce (?:discutam|vorbim)|pe baza (?:discutiei|conversatiei))\b/g,' ')
          .replace(/\b(?:open[ -]?ai|chatgpt|ai(?:[ -]powered)?|powered by|live|prin|via|using|liber[ae]?|free[ -](?:form|text)|freely|open[ -]ended|memory|memorie|adaptive|adaptate?|personalizat[ae]|personali[sz]ed)\b/g,' ')
          .replace(/\b(?:jucatorii?|poata|permite|isi|aminteasca|mine|ofere|dea|allow|let|where|remember(?:ing)?|me|offer|be able|them)\b/g,' ')
      }else{
        if(/\b(?:free[ -]text|openai|chatgpt|ai[ -]powered|ai npcs?|(?:with|cu) ai|(?:live|ai) chat|personalizat\w*|zilnic\w*|liber)\b/.test(clause))return
        questToggle=campaignToggle(clause,questTerm,questToggle)
        if(!questToggle)return
      }
      rest=rest.replace(questTerm,' ')
        .replace(/\b(?:care|pot|vorbi|vorbesc|discuta|discut|interactiona|dialog(?:ul|uri(?:le)?)?|conversatii(?:le)?|recompens[ae](?:le)?|ghid(?:ul|ii?)?|optionale?|diferite?|pe fiecare|nivel|stagiu|talk(?:ing)?|speak|chat|interact|rewards?|dialogues?|conversations?|branching|scripted|optional|guides?|different|stage|level|that|who|players?|they|can|campaign|campanie)\b/g,' ')
    }
    const enabled:Partial<Record<keyof typeof featurePatterns,boolean>>={}
    for(const key of Object.keys(featurePatterns) as (keyof typeof featurePatterns)[]){
      const matches=[...clause.matchAll(featurePatterns[key])]
      if(!matches.length)continue
      if(matches.length>1)return
      // Buying a shield is distinct from adding shield pickups to a stage.
      if(store && buying.test(clause.slice(0,matches[0].index)))continue
      const verb=[...clause.slice(0,matches[0].index).matchAll(action)].at(-1)?.[0]
      enabled[key]=!verb || !disable.test(verb)
      rest=rest.replace(featurePatterns[key],' ')
    }
    for(const key of mechanics)if(enabled[key]!==undefined)switches[key]=enabled[key]
    // An explicit list overrides the category default, e.g. "special
    // abilities like dash" must not also enable double jump.
    if(enabled.abilities!==undefined && enabled.doubleJump===undefined && enabled.dash===undefined)
      switches.doubleJump=switches.dash=enabled.abilities
    if(enabled.blaster!==undefined && enabled.boomerang!==undefined)return
    if(enabled.boomerang===false)switches.boomerang=false
    else if(enabled.blaster===false)switches.blaster=false
    else if(enabled.boomerang)switches.weapon='boomerang'
    else if(enabled.blaster)switches.weapon='blaster'
    else if(enabled.weapon!==undefined)switches.weapon=enabled.weapon?'blaster':false
    if(enabled.shield!==undefined || enabled.magnet!==undefined){
      if(/\b(?:change|switch to|set|schimba|seteaza|only|doar)\b/.test(clause) && (enabled.shield || enabled.magnet))
        switches.powerups=enabled.shield && enabled.magnet?'both':enabled.shield?'shield':'magnet'
      else {
        switches.shield=enabled.shield
        switches.magnet=enabled.magnet
      }
    }else if(enabled.powerups!==undefined){
      // A single unspecified pickup should work even on a peaceful level.
      const one=/\b(?:un(?: singur)?|one|a(?: single)?|1) power[ -]?up\b/.test(clause)
      switches.powerups=enabled.powerups ? one?'magnet':'both' : false
    }
    const finalBoss=!scope && !perWorld && /\b(?:final boss|boss(?:ul)? final|at the end|la final|la sfarsit)\b/.test(clause)
    if(Object.keys(switches).length)instructions.push({switches,target:scope,finalBoss})
    rest=rest.replace(target,' ').replace(lastWorld,' ').replace(lastStage,' ').replace(action,' ')
      .replace(/\b\d+ (?:de |scrolling )?(?:levels?|stages?|worlds?|niveluri|nivele|stagii|lumi)\b/g,' ')
      .replace(/\b(?:please|te rog|can|could|we|you|putem|poti|sa|imi|mi|i|want|make|fa|give|me|la|in|pe|pentru|for|giovanni|joc(?:ul)?|game|my|the|a|an|un|o|one|cate|cu|si|and|dar|but|also|plus|with|to|all|toate|from|de|din|across|on|at|end|of|final(?:ul)?|sfarsit(?:ul)?|fiecarei|fiecare|lumi|lume|lumile|every|each|worlds?|per|stages|levels|nivelurile|stagiile|scrolling|harti|mari|large|maps|dificultate|progresiva|progressive|difficulty)\b/g,' ')
    if(rest.replace(/\b(?:gen|like|such as|cum ar fi|precum|doar|only|tip|de tip|lui|pe toate|pentru toate)\b/g,'').replace(/[\s,;:.!?()+-]/g,''))simple=false
  }
  if(!instructions.length && !storeToggle && !questToggle && !chatToggle)return
  if((!simple || text.includes('?')) && [storeToggle,questToggle,chatToggle].some(t=>t && !t.explicit))return
  // A new design brief often enumerates mechanics without an edit verb.
  // On existing games retain the explicit-action requirement.
  const design=creating && /\b(?:genereaza|creeaza|construieste|generate|build|create|design|platformer)\b/.test(text)
  if(!simple && !design && text.search(action)<0 && !/\b(?:with|cu|vreau|want)\b/.test(text))return
  if(chatToggle?.enabled && questToggle?.enabled===false)return
  const shop=storeToggle?.enabled,quests=questToggle?.enabled??(chatToggle?.enabled?true:undefined)
  const npcChat=quests===false?false:chatToggle?.enabled
  const adds=shop===true || quests===true || instructions.some(({switches})=>Object.values(switches).some(Boolean))
  const worldBoss=perWorld && instructions.some(({switches})=>switches.boss)
  const addedPlatforms=instructions.some(({switches})=>switches.moving)
  const fullKit=instructions.some(({switches:s})=>s.weapon && (s.powerups||s.shield||s.magnet) && s.doubleJump && s.dash)
  return {instructions,shop,quests,npcChat,adds,worldBoss,addedPlatforms,fullKit,simple}
}

export function switchFeatures(stage:StageSpec,changes:Switches) {
  const next={...stage}
  for(const key of mechanics){
    if(changes[key])next[key]=true
    if(changes[key]===false)delete next[key]
  }
  if(changes.weapon===false || (next.weapon && changes[next.weapon]===false))delete next.weapon
  else if(changes.weapon)next.weapon=changes.weapon
  if(changes.powerups===false)delete next.powerups
  else if(changes.powerups)next.powerups=changes.powerups
  if(changes.shield!==undefined || changes.magnet!==undefined){
    const ward=changes.shield??(next.powerups==='both'||next.powerups==='shield')
    const attract=changes.magnet??(next.powerups==='both'||next.powerups==='magnet')
    if(!ward && !attract)delete next.powerups
    else next.powerups=ward&&attract?'both':ward?'shield':'magnet'
  }
  if(next.boss)next.seconds=Math.max(minStageSeconds(next),next.seconds)
  return next
}

export function applyFeatures(stages:StageSpec[],request:NonNullable<ReturnType<typeof featureRequest>>) {
  let result=stages
  for(const {target,switches,finalBoss} of request.instructions){
    const index=target?.index===-1 ? (target.kind==='world'?stages.at(-1)?.world:stages.length) : target?.index
    const selected=(s:StageSpec,i:number)=>!target || (target.kind==='world'?s.world:i+1)===index
    const finale=(s:StageSpec,i:number)=>finalBoss ? i===stages.length-1 : s.world!==result[i+1]?.world
    if(!result.some(selected))return {error:'Choose a stage or world in this campaign.'}
    if(switches.boss!==undefined && !result.some((s,i)=>selected(s,i)&&finale(s,i)))
      return {error:'Bosses belong on the final stage of a world. Choose stage '+result.flatMap((s,i)=>finale(s,i)?[i+1]:[]).join(', ')+'.'}
    result=result.map((s,i)=>selected(s,i) ? switchFeatures(s,{...switches,boss:finale(s,i)?switches.boss:undefined}) : s)
  }
  return {stages:result}
}
