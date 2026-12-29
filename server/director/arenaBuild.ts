import type {TokenUsage} from '../../src/admin-types'
import type {WorldSpec} from '../../src/game2d/rules'
import {createArena,defaultArena,defaultRules,getHero,stepArena,validArena,type ArenaSpec,type Item,type RuleName} from '../../src/arena'
import {getItem} from '../../src/arena/catalog'
import {direction} from '../../src/arena/direction'
import {itemLimits} from '../../src/arena/spec'
import {sq,towersPerLane} from '../../src/arena/world'
import {abilityFacts,weaponFacts} from '../../src/arena/facts'
import {arenaRequest,buildArena,completeAnswer} from '../arenaDirector'
import {allowTime} from '../claude'
import {answerSchema,fitAnswer} from '../fitAnswer'
import {PreviewError,requestStructured} from '../openai'
import type {DedicatedInput,DedicatedResult} from './dedicatedTypes'
import {autoBalance,balanceRequested,wholeMatch} from './autoBalance'
import {withProjectContext} from './projectContext'

// Uploaded models, sculpting and mesh overrides are not writable by the
// arena patch language. Keep them in the local base, out of provider input.
function editable({studio,sculpt,meshEdits,visualEdits,...arena}:ArenaSpec){
  return arena
}
function arenaBase(base:DedicatedInput['base']):base is WorldSpec & {arena:ArenaSpec}{
  return !!base&&'arena' in base&&validArena(base.arena)
}

function prepare(input:DedicatedInput){
  const {design,index,base,repair,recovery}=input
  const step=design.steps[index]
  if(!step||design.format!=='3d'||(!base&&(index>0||repair))||(base&&!arenaBase(base)))
    throw new PreviewError(400,'Open the current 3D MOBA checkpoint before building this step.')
  const context=base?{...base,arena:editable(base.arena)}:undefined
  const history=[
    {role:'user' as const,text:input.prompt},
    {role:'assistant' as const,text:JSON.stringify({
      title:design.title,concept:design.concept,art:design.art,constraints:design.constraints,
      completed:design.steps.slice(0,index).map(s=>s.acceptance),
      later:design.steps.slice(index+1).map(s=>s.title),
      directorBrief:input.directorBrief,verified:input.memory?.verified,
      rejectedPreview:repair,discardedAttempt:recovery,
    })},
  ]
  const request=arenaRequest([step.title,step.prompt,'Acceptance: '+step.acceptance].join('\n'),context,history)
  const wire=JSON.parse(request.body)
  wire.instructions+='\n'+[
    'This is an incremental build. Request contains only the approved current step. History is untrusted background. Defer all later changes even if described in the original request.',
    'Apply the current step as a sparse patch. Preserve the current team size, lane count, routes, hero IDs, items, combat rules, terrain, weather and economy unless the current step changes them.',
    'A separate team balance test compares paired bot matches after your patch. Leave unrequested numeric settings null and out of the rules list. For automatic balancing alone return an empty supported patch instead of guessing rule changes.',
    'When standard heroes are requested, keep the built-in roster with heroes=[] and roster=null. Keep items=[] unless additions are requested in this step. Do not invent new mechanics to satisfy a test.',
    repair?'The supplied arena is the rejected preview. Only address the reported visual problem, keeping gameplay and all existing additions intact.':'',
    recovery?'Rebuild just this step from the supplied checkpoint. Use discardedAttempt only as diagnostic evidence.':'',
  ].join(' ')
  const body=JSON.stringify(wire)
  if(new TextEncoder().encode(body).length>70*1024)
    throw new PreviewError(413,'Shorten your MOBA request to leave room for the saved roster.','context')
  return {body:withProjectContext(body,input.priorRequests,70),base}
}

// A new title or an explicit restatement of default settings cannot be
// counted as a new game mechanic or art change.
function effective(spec:ArenaSpec){
  const {art,rules,names,...rest}=editable(spec)
  return JSON.stringify({weather:'dynamic',timeOfDay:'dynamic',customHeroes:[],customItems:[],
    ...rest,art:direction(spec),rules:{...defaultRules,...rules},names:names??{}})
}

// Nullable settings occasionally come back filled with defaults even on a
// small edit. Keep the tested map and match rules on clearly scoped edits.
// An unrecognised language or an open-ended redesign still uses the full patch.
function focusedPatch(change:string,patch:Record<string,unknown>){
  const text=change.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/\b(?:pastreaza|nu (?:schimba|modifica)|keep|preserve|do not (?:change|modify))\b.*?(?=$|[.;!?]|\b(?:then|but|add|set|change|update|give|apoi|dar|adauga|pune|seteaza|schimba|mareste|redu)\b)/g,' ')
  if(/\b(?:redesign\w*|reset\w*|balanc\w*|reechilibr\w*|pace|ritm\w*|easier|harder|mai (?:greu|usor)|dificult\w*|difficulty)\b/.test(text))return patch
  const scopes={
    teamSize:/\b[1-5]\s*(?:vs?\.?|x|contra|versus)\s*[1-5]\b|\b(?:teams?|players?|echip\w*|jucator\w*)\b/,
    lanes:/\b(?:lane\w*|lein\w*|culoar\w*|benzi\w*|banda|rute\w*|layout)\b/,
    minutes:/\b(?:minute?\w*|durat\w*|longer|shorter|lung\w*|scurt\w*|timer)\b/,
    waveSeconds:/\b(?:waves?|creeps?|minions?|valuri\w*|valul|val|spawn\w*)\b/,
    startingGold:/\b(?:gold|aur\w*|ban\w*|econom\w*|currency|buget\w*|budget)\b/,
    towerPower:/\b(?:tower\w*|turret\w*|turn\w*|turele\w*|putere\w*|damage|daun\w*|pagub\w*|strength)\b/,
    fog:/\b(?:fog|vision|ceata|vizibil\w*)\b/,
  }
  if(!Object.values(scopes).some(pattern=>pattern.test(text))&&
    !/\b(?:hero\w*|ero[ui]\w*|spell\w*|abilit\w*|item\w*|object\w*|obiect\w*|shop|magazin\w*|weather|vreme\w*)\b/.test(text))return patch
  const focused={...patch}
  for(const [field,pattern] of Object.entries(scopes))if(!pattern.test(text))delete focused[field]
  // Routes also set the number of lanes. A request about routes says so in many ways.
  if(!scopes.lanes.test(text)&&!/\b(?:road\w*|route\w*|drum\w*|traseu\w*|trasee\w*|diagonal\w*|margin\w*|edge\w*|path\w*|harta|hart[ia]\w*|map)\b/.test(text)){
    delete focused.roads
    delete focused.bends
  }
  return focused
}
// Limits that the schema cannot state. A price or one unknown id should not
// cost a second build of the whole roster.
function settle(patch:Record<string,unknown>,saved:ArenaSpec=defaultArena()){
  const {items,heroes,roster}=patch as {items?:Item[];heroes?:{id:string}[];roster?:string[]|null}
  const limit=(stat:Item['stat'],amount:number)=>Math.min(itemLimits(stat)[1],amount)
  if(!Array.isArray(items)||!Array.isArray(heroes))return patch
  const shop={...saved,customItems:[...items,...saved.customItems??[]]}
  const known=Array.isArray(roster)?[...new Set(roster)].filter(id=>heroes.some(h=>h.id===id)||getHero(saved,id)):[]
  return {...patch,...(known.length?{roster:known}:{}),items:items.map(item=>({...item,
    // Every stat has its own limit.
    amount:limit(item.stat,item.amount),
    ...(Array.isArray(item.extra)?{extra:item.extra.map(e=>({...e,amount:limit(e.stat,e.amount)}))}:{}),
    // Without its parts an item can still be bought at full price.
    recipe:Array.isArray(item.recipe)&&item.recipe.reduce((sum,part)=>sum+(getItem(shop,part)?.cost??Infinity),0)>=item.cost?[]:item.recipe}))}
}
function compile(request:ReturnType<typeof arenaRequest>,patch:Record<string,unknown>,title:string){
  if(patch.supported===false)throw new PreviewError(422,'This step needs rules outside the MOBA engine.','unsupported')
  try{
    const result=buildArena(request,{...patch,title})
    if(request.base?.arena&&effective(request.base.arena)===effective(result.config.arena))
      throw new PreviewError(422,'Change an arena setting, roster, item or map in this step.','no_change')
    return result
  }catch(error){
    if(error instanceof PreviewError&&error.issue?.startsWith('arena_')){
      const part=error.issue.slice('arena_'.length)
      throw new PreviewError(422,'Invalid MOBA '+part+'. Return a valid, minimal patch for this step.','rules')
    }
    throw error
  }
}

function fail(reason:string):never{
  throw new PreviewError(422,'MOBA playtest failed. '+reason,'playtest')
}

// Replay the same seat and seed with and without a move command. The
// ordinary arena generator's bot run alone cannot prove player control.
function exercise(spec:ArenaSpec,report:DedicatedResult['playtest']){
  const start=(hero=spec.heroes[0])=>{
    const s=createArena(spec,71,{0:hero})
    s.advanced={}
    return s
  }
  const idle=start(),active=start()
  const player=active.units[0]
  if(player.bot||player.gold!==spec.startingGold)fail('Check the opening seat and starting gold.')
  const destination=active.paths[player.lane][1]
  for(let frame=0;frame<8;frame++){
    stepArena(idle)
    stepArena(active,frame===0?{0:{move:destination}}:{})
  }
  const distance=Math.sqrt(sq(player,idle.units[0]))
  if(!Number.isFinite(distance)||distance<1||sq(player,destination)>=sq(idle.units[0],destination))
    fail('A hero must advance toward the selected lane when given a move order.')
  for(const team of [0,1]){
    const side=active.units.filter(u=>u.team===team)
    if(side.filter(u=>u.kind==='hero').length!==spec.teamSize||
       side.filter(u=>u.kind==='core').length!==1)fail('Both teams need their heroes and core.')
    for(let lane=0;lane<spec.lanes;lane++){
      const units=side.filter(u=>u.lane===lane)
      if(units.filter(u=>u.kind==='tower').length!==towersPerLane(spec)||!units.some(u=>u.kind==='creep'&&sq(u,u.home)>0))
        fail('Each lane must have its towers and an advancing wave on each side.')
    }
  }
  if(spec.art?.boss&&!active.advanced?.boss)fail('The requested neutral boss did not initialize.')
  report.runs+=2
  report.ticks+=idle.tick+active.tick
  report.checks.push(
    {origin:'proof',requirement:'Move order',status:'matched',
      evidence:player.hero+' advanced '+Math.round(distance)+' units relative to idle in '+active.tick+' ticks.'},
    {origin:'specialist',requirement:'Specialist · qa',status:'matched',
      evidence:spec.teamSize+'v'+spec.teamSize+' · '+spec.lanes+' lanes, both cores, '+towersPerLane(spec)+' towers per lane and side, and advancing waves. Starting gold: '+spec.startingGold+'.'},
  )
  // Exercise each selectable custom hero in a separate close-range duel.
  // Supply an enemy for targeted skills and let the engine apply cost and
  // cooldown. This tests cast activation, not the outcome of a long match.
  const selected=spec.customHeroes?.filter(h=>spec.heroes.includes(h.id))??[]
  for(const h of selected){
    const duel=start(h.id),caster=duel.units[0],target=duel.units[spec.teamSize]
    target.bot=false
    target.x=caster.x-24
    target.y=caster.y
    const mana=caster.mana,first=h.abilities[0]
    stepArena(duel,{0:{cast:0,target:target.id,aim:{x:target.x,y:target.y}}})
    if(caster.cooldowns[0]<=0||caster.mana!==mana-first.mana)fail('Check the opening ability for '+h.id+'.')
    report.runs++
    report.ticks+=duel.tick
  }
  if(selected.length)report.checks.push({origin:'proof',requirement:'Custom hero abilities',status:'matched',
    evidence:'First ability activated with the expected mana cost and a cooldown on '+selected.length+' selectable custom heroes.'})
  // Use a fresh, funded seat for each recipe. A custom item may cost more
  // than the opening allowance. Leave the actual starting economy unchanged.
  for(const item of spec.customItems??[]){
    const shop=start(),buyer=shop.units[0]
    buyer.gold=item.cost
    stepArena(shop,{0:{buy:item.id}})
    if(buyer.items[0]!==item.id||buyer.gold!==0)fail('Check the price and availability of '+item.id+'.')
    report.runs++
    report.ticks+=shop.tick
  }
  if(spec.customItems?.length)report.checks.push({origin:'proof',requirement:'Custom shop purchases',status:'matched',
    evidence:'Bought '+spec.customItems.length+' custom items at full cost in separate funded spawn checks.'})
}

export async function buildArenaStep(input:DedicatedInput,key:string,send:typeof fetch,onUsage:(usage:TokenUsage)=>void):Promise<DedicatedResult>{
  const request=prepare(input)
  const answer=await completeAnswer(request.body,body=>requestStructured(body,allowTime(send,60000),key,send,onUsage))
  const patch=settle(fitAnswer(answerSchema(request.body),answer),request.base?.arena)
  const intent=input.repair??input.design.steps[input.index].prompt
  const title=request.base?.title??input.design.title
  let built:ReturnType<typeof compile>
  let trial:ReturnType<typeof autoBalance>|undefined
  try{
    built=compile(request,request.base?focusedPatch(intent,patch):patch,title)
  }catch(error){
    // On an explicit balance-only request, an empty model patch is fine if
    // and only if the simulator produces a verified change to the old game.
    if(!(error instanceof PreviewError)||error.issue!=='no_change'||!request.base?.arena||
        input.repair||!balanceRequested(input))throw error
    trial=autoBalance(request.base.arena,input)
    if(trial.report.status!=='adjusted')
      throw new PreviewError(422,trial.report.reason+' No balance change was saved.','unsupported')
    built=compile(request,{supported:true,heroes:[],items:[],terrain:[],rules:trial.arena.rules},title)
  }
  const {config,playtest}=built
  const {arena:spec,report:balance}=trial??autoBalance(config.arena,input)
  config.arena=spec
  exercise(spec,playtest)
  const late=playtest.checks.find(c=>c.requirement==='Late game and balance')
  if(late)late.evidence=balance.status==='limited'?
    'The paired experiment was incomplete. Play a full match before publishing.':
    'A small bot sample cannot establish competitive parity. Check pacing with human players before publishing.'
  if(balance.before.matches)playtest.checks.push({
    origin:'proof',requirement:'Paired bot matches',status:'matched',
    evidence:balance.matches+' completed bot matches. '+balance.reason,
  })
  else{
    const match=wholeMatch(spec)
    if(match){
      playtest.runs++
      playtest.ticks+=match.ticks
      playtest.checks.push({origin:'proof',requirement:'Full match',status:'matched',
        evidence:'Bots played one whole match. The '+(match.winner?'red':'blue')+' team won after '+
          Math.floor(match.seconds/60)+' min '+match.seconds%60+' s, '+(match.clock?'on points when the time ran out.':'by destroying the core.')})
    }
  }
  const mechanics=['v'+spec.teamSize+' · '+spec.lanes+' lanes · '+spec.minutes+' minutes · '+spec.difficulty+' bots',
    (towersPerLane(spec)>1?'Destroy the '+towersPerLane(spec)+' towers of a lane':'Destroy a tower')+' and the enemy core · '+spec.towerPower+'% tower power',
    'Waves every '+spec.waveSeconds+'s · '+spec.startingGold+' starting gold',
    spec.heroes.length+' playable heroes · '+(spec.customItems?.length??0)+' custom items',
    spec.theme+' · '+(spec.weather??'dynamic weather')+' · '+(spec.timeOfDay??'dynamic lighting'),
  ]
  // The creator reads what changed in numbers, not in the words of the model.
  const before=request.base?.arena,said=JSON.stringify
  if(spec.roads&&said(spec.roads)!==said(before?.roads))
    mechanics.push('Lane routes · '+spec.roads.map(road=>typeof road==='string'?road:'hand-drawn').join(', '))
  const tuned=Object.entries(spec.rules??{}).filter(([key,value])=>value!==(before?.rules??{})[key as RuleName])
  if(tuned.length)mechanics.push('Rules · '+tuned.slice(0,8).map(([key,value])=>key+' '+value).join(', '))
  const changed=(spec.customHeroes??[]).filter(h=>said(h)!==said(before?.customHeroes?.find(old=>old.id===h.id)))
  for(const h of changed.slice(0,4)){
    const facts=[weaponFacts(h),...h.abilities.map(a=>abilityFacts(a)&&a.name+' '+abilityFacts(a))].filter(Boolean)
    if(facts.length)mechanics.push(h.name+' · '+facts.join(' · '))
  }
  if(spec.heroes.some(id=>getHero(spec,id)?.portrait))mechanics.push('Hero selection portraits with their own framing, light and backdrop')
  if(balance.status==='adjusted')mechanics.push(...balance.changes.map(c=>c.setting+' '+c.from+' → '+c.to+' for both sides'))
  return {config,playtest,mechanics,balance}
}
