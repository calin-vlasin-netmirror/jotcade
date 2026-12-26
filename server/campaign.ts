import { bossInfo, campaignStages, minStageSeconds, stageWorld, validStages, worldName, type StageSpec } from '../src/game2d/stages'
import { MAX_WORLD_BYTES, type WorldSpec } from '../src/game2d/rules'
import { SHOP } from '../src/game2d/shop'
import { questFor } from '../src/game2d/quests'
import { requestedChange } from './artDirection'
import { applyFeatures, featureRequest, mechanics, mentionsQuests, mentionsShop, requestsQuestChain, switchFeatures } from './campaignFeatures'

type History=readonly {role:string;text:string}[]
export const shopGuide=[
  'Scrolling campaigns can enable Shop (B) and Inventory (I) for the whole run. Buy while paused with collected coins. Goal count and score stay intact.',
  ...SHOP.map(({name,prices,description})=>name+' ('+[...new Set(prices)].join(' then ')+' coins) '+description),
  'Wing boots stack with double jump. Upgrades carry across stages and saves for this run only. No real money, custom items or price changes.',
].join(' ')
export const questGuide=[
  'Scrolling campaigns have one optional scripted quest per stage. Talk (E) by radio or open the quest log (Q).',
  'Worlds 1/2/3 have Pip the woodland owl, Nori the sea otter and Lux the star robot. Read each stage mission for its goal. Progress counts even before acceptance.',
  'Claim each finished objective once for 50/75/100 points by world plus 3/4/5 spendable coins only with the shop on.',
].join(' ')
export const npcChatGuide=[
  'Story paths let players help villagers or scout routes instead of accepting a guide quest. Each completed stage mission earns trust, the dominant path and skipped missions determine one of four endings.',
  'Only npcChat=true enables free-form OpenAI dialogue for signed-in players. Guests and offline play use scripted choices.',
  'Memory keeps the last 10 exchanges per account, game and guide and can be cleared.',
  'AI chat automatically supports one chain per stage. Before accepting, ask the guide to generate 1 to 3 linked objectives from the conversation. Use cumulative stage totals for coins, flags or patrols, or an existing boss last. Each claim unlocks the next objective. Rewards stay fixed.',
].join(' ')
const campaignFlags=['shop','quests','npcChat'] as const
const counts=new Map(Object.entries({two:2,doi:2,doua:2,three:3,trei:3,four:4,patru:4,five:5,cinci:5,
  six:6,sase:6,seven:7,sapte:7,eight:8,opt:8,nine:9,noua:9,ten:10,zece:10,eleven:11,unsprezece:11,
  twelve:12,doisprezece:12,douasprezece:12,thirteen:13,treisprezece:13,fourteen:14,paisprezece:14,fifteen:15,cincisprezece:15}))
const numberPattern='(\\d+|'+[...counts.keys()].join('|')+')'
const chainSize=new RegExp('\\b'+numberPattern+'[ -]+(?:(?:linked|connected|sequential|de) )?(?:quests?|missions?|misiuni|objectives?|obiective|steps?|pasi)\\b')
const stagePattern=new RegExp('\\b'+numberPattern+'[ -]+(?:de |different |distinct |progressive |unique |playable |noi |new |scrolling |large )*(?:levels?|stages?|stagii(?:le)?|stadii|nivel(?:uri|e|ele)|etape)\\b')
const worldPattern=new RegExp('\\b'+numberPattern+' +(?:lumi|worlds?)\\b')
const numeric=(word:string)=>counts.get(word)??Number(word)
// A single stage can be spelled out casually. Apply this on creation only.
// "Adaugă misiuni pe un nivel" must never truncate a saved campaign.
const singleStage=/\b(?:(?:1|un|un singur|singurul) (?:stagiu|nivel|stadiu)|(?:o|o singura|1) etapa|(?:1|one|a|a single|single)[ -](?:(?:short|scrolling|playable|2d|platformer)[ -])*(?:stage|level))\b/
export function wantsScrolling(text:string){
  return /\b(?:scroll(?:ing)?|derulare|harti (?:mari|lungi)|(?:large|big|long) maps?)\b/.test(text)
}

export function requestedStages(prompt:string,history?:History) {
  const text=requestedChange(prompt,history)
  if(/\b(?:nu (?:mai )?vreau|nu adauga|do not|don't|fara|without|pastreaza|keep)\b[^.,!?]{0,24}\b(?:\d+|cinci|five)\b/.test(text))return
  if(/\b(?:stage|level|stagiul|nivelul|etapa)\s+\d+\s+(?:of|din)\s+\d+/.test(text))return
  const count=text.replace(/\b(?:world|lumea|level|stage|nivelul|stagiul) \d+\b/g,' ').match(stagePattern)?.[1]
  const worlds=text.match(worldPattern)?.[1]
  if(worlds && (!count || (numeric(count)===5 && (text.search(worldPattern)<text.search(stagePattern) || /\b(?:each|per world|in fiecare|cate)\b/.test(text)))))return numeric(worlds)*5
  if(count)return numeric(count)
}

export function isJumper(spec:WorldSpec) {
  return !!spec.stages || (spec.objects.some(o=>o.shape==='bar' && o.start) &&
    spec.rules.some(r=>/\b(?:up|pressUp|action|pressAction)\b/.test(r)) &&
    spec.rules.some(r=>/\bvy\b/.test(r) || /\b(?:jump|gravity)\w*\b/i.test(r)))
}

export function stagedGame(base:WorldSpec,count:number,scroll=count>5||!!base.stages?.[0].world):WorldSpec{
  const stages=campaignStages(base.theme,count,scroll).map((stage,i)=>{
    const current=base.stages?.[i]
    const selected=current && current.world===stage.world?current:stage
    // Resizing a partial world moves its boss to its new final gate.
    const hasBoss=stage.world && base.stages?.some(s=>s.world===stage.world && s.boss)
    if(hasBoss)return switchFeatures(selected,{boss:i===count-1 || (i+1)%5===0})
    return selected
  })
  const config={...base,stages,
    description:count===1?'Jump between ledges, gather coins and reach the heart beyond the two checkpoint flags.':
      stages[0].world?'Explore '+count+' scrolling stages. Reach the flags, gather coins and cross the gates to rescue the final heart.':
      'Cross '+count+' stages, gather coins and dodge spikes to reach the heart.',
    instructions:count===1?'Move left or right. Jump with Up or Action. Collect the required coins and reach the heart.':
      'Move left or right. Jump with Up or Action. Collect the required coins in each stage, then reach the gate or the final heart. Lives carry over.'}
  return compactCampaign(config)
}

// The campaign uses only the original hero and life count. Do not let
// unused template rules crowd the new maps out of a complex draft.
function compactCampaign(config:WorldSpec) {
  if(config.mapWidth || new TextEncoder().encode(JSON.stringify(config)).length>MAX_WORLD_BYTES){
    const template=stageWorld({...config,stages:campaignStages(config.theme,2)},0)
    delete config.mapWidth
    delete config.mapHeight
    config.objects=template.objects
    config.variables=template.variables
    config.rules=template.rules
  }
  return config
}

export function stageSummary(spec:WorldSpec) {
  return spec.stages?.map((s,index)=>{
    const {name,theme,platforms,spikes,width,required,seconds,world,mapWidth,mapHeight}=s
    const mission=spec.quests?questFor(s,index+1,spec.shop):undefined
    return {
      ...(mission?{mission:mission.title+' / '+mission.objective}:{}),
      ...(world?{world,region:worldName(world),mapWidth,mapHeight,minSeconds:minStageSeconds(s),
        ...(s.enemies?{enemies:true}:{}),...(s.moving?{moving:true}:{}),
        ...(s.doubleJump?{doubleJump:true}:{}),...(s.dash?{dash:true}:{}),
        ...(s.weapon?{weapon:s.weapon}:{}),...(s.powerups?{powerups:s.powerups}:{}),
        ...(spec.stages?.[index+1]?.world!==world?{finale:true}:{}),
        ...(s.boss?{boss:bossInfo(world)}:{})}:{}),
      stage:index+1,name,theme,platforms:platforms.length,width,spikes:spikes.length,coins:platforms.length-2,required,seconds,
    }
  })
}

// Changes to the generated route go through the same bounds as published
// stages. The provider can tune the challenge without rewriting the physics.
export function tune(stage:StageSpec,harder:boolean):StageSpec {
  const step=harder?1:-1
  return {...stage,
    seconds:Math.max(minStageSeconds(stage),Math.min(stage.world?90:45,stage.seconds-step*5)),
    required:Math.max(1,Math.min(stage.platforms.length-2,stage.required+step)),
    width:Math.max(60,Math.min(128,stage.width-step*6))}
}

type Change={config:WorldSpec;reply:string}|{error:string}
const countError='Platform campaigns support 2 to 15 stages in up to three worlds. Use Versions to restore an earlier single-stage draft.'

// Local previews, mixed AI edits and new games all use the same map upgrade.
// Ordinary enemies in a shooter or an arena do not imply a platform campaign.
export function campaignPlan(base:WorldSpec|undefined,prompt:string,history?:History) {
  const text=requestedChange(prompt,history)
  const requested=requestedStages(prompt,history)
  const single=!base && (requested===1 || (requested===undefined && singleStage.test(text)))
  // Use an ordinary game for a single screen. Scrolling abilities, enemies
  // and moving platforms need a map, but never imply four extra levels.
  const explicit=single?undefined:requested
  const feature=featureRequest(text,!base)
  const chain=feature && requestsQuestChain(text)
  const size=chain && text.match(chainSize)?.[1]
  const regions=text.match(worldPattern)?.[1]
  const jumper=base?isJumper(base):explicit!==undefined || feature?.worldBoss || feature?.addedPlatforms || feature?.fullKit || ((feature?.shop || feature?.quests) && feature.simple) ||
    /\b(?:platformer|jumper|platforme|giovanni|jumping game)\b/.test(text) ||
    (single && /\b(?:sarituri|jumping|platform|mario)\b/.test(text))
  const features=jumper ? feature : undefined
  const upgrading=features?.adds && !base?.stages?.[0].world
  const scrolling=wantsScrolling(text) && !/\b(?:without|fara|nu|no) (?:scrolling|harti|large maps)\b/.test(text)
  const scroll=!!(scrolling || upgrading || regions || base?.stages?.[0].world || (explicit && explicit>5))
  const count=single && scroll && jumper?1:explicit??(upgrading ? features.worldBoss||features.fullKit||features.shop||features.quests?15:base?.stages?.length??5 :
    scrolling && base && jumper && !base.stages?.[0].world ? base.stages?.length??5 : undefined)
  const error=chain && feature?.npcChat===false ? 'Quest chains are part of AI chat. Disable AI NPC chat to return to scripted quests.' :
    size && numeric(size)>3 ? 'Each stage supports one chain of 1 to 3 objectives. Try three linked quests per stage.' :
    count!==undefined && (count<(single?1:2) || count>15) ? countError :
    count!==undefined && regions && Math.ceil(count/5)!==numeric(regions) ? 'Worlds contain five stages each. Try 15 stages in 3 worlds.' :
    count!==undefined && !jumper ? 'Stage campaigns need a platform game with jumps and ledges. This draft has not been converted.' : undefined
  return {count,scroll,features,error}
}

export function plannedCampaign(base:WorldSpec,plan:ReturnType<typeof campaignPlan>) {
  const {count,scroll,features}=plan
  const campaign=count && (base.stages?.length!==count || (scroll && !base.stages[0].world))
    ? stagedGame(base,count,scroll) : base
  if(!features || !campaign.stages?.[0].world)return {config:campaign}
  const applied=applyFeatures(campaign.stages,features)
  if(!applied.stages)return {error:applied.error}
  if(!validStages(applied.stages))return {error:'These mechanics need a continuous path of spaced ledges in each selected stage.'}
  const config={...campaign,stages:applied.stages}
  for(const key of campaignFlags){
    if(features[key])config[key]=true
    else if(features[key]===false)delete config[key]
  }
  return {config:compactCampaign(config)}
}

function featureReply(base:WorldSpec,config:WorldSpec) {
  const stages=config.stages!
  const changes:string[]=[]
  if(!base.stages?.[0].world || base.stages.length!==stages.length)
    changes.push('Preview upgraded to '+stages.length+' scrolling stages in '+Math.ceil(stages.length/5)+' '+(stages.length>5?'worlds.':'world.'))
  if(base.shop!==config.shop)changes.push(config.shop
    ?'Shop and inventory enabled across the campaign. Open Shop (B) or Inventory (I) to pause. Spend coins on upgrades for this run without losing score or progress toward the gate.'
    :'Shop and inventory removed from all stages.')
  if(base.quests!==config.quests)changes.push(config.quests
    ?'NPC guides and optional quests enabled. Use Talk (E) anywhere or open the quest log (Q). Accept a quest and complete it to earn points'+(config.shop?' and shop coins':'')+'. Claim once in dialogue or at the gate.'
    :'NPC guides and quests removed from all stages.')
  if(base.npcChat!==config.npcChat)changes.push(config.npcChat
    ?'OpenAI conversations enabled for signed-in players. After saving, open Talk (E) and choose AI chat. Before accepting, ask the guide for up to three linked objectives. Claim each reward to unlock the next step. Guests use scripted dialogue.'
    :config.quests?'OpenAI conversations disabled. Scripted guides and quests remain available.':'OpenAI conversations disabled.')
  const labels={enemies:'patrolling enemies',moving:'moving platforms',boss:'bosses',doubleJump:'double jump',dash:'dash'}
  for(const key of mechanics){
    for(const on of [true,false]){
      const affected=stages.flatMap((s,i)=>!!s[key]===on && !!base.stages?.[i]?.[key]!==on?[i+1]:[])
      if(!affected.length)continue
      const where=affected.length===stages.length?'all stages':(affected.length===1?'stage ':'stages ')+affected.join(', ')
      changes.push((on?'Enabled ':'Disabled ')+labels[key]+' on '+where+'.')
    }
  }
  const gear={weapon:{off:'No weapon',blaster:'Blaster',boomerang:'Boomerang'},
    powerups:{off:'No power-ups',both:'Shield and magnet',shield:'Shield',magnet:'Magnet'}}
  for(const key of ['weapon','powerups'] as const){
    const values=new Map<string,number[]>()
    stages.forEach((s,i)=>{
      if(s[key]===base.stages?.[i]?.[key])return
      const label=key==='weapon'?gear.weapon[s.weapon??'off']:gear.powerups[s.powerups??'off']
      const ids=values.get(label)??[]
      ids.push(i+1)
      values.set(label,ids)
    })
    for(const [name,ids] of values)
      changes.push(name+' on '+(ids.length===stages.length?'all stages':(ids.length===1?'stage ':'stages ')+ids.join(', '))+'.')
  }
  if(stages.some(s=>s.doubleJump||s.dash||s.weapon)){
    const help=[]
    if(stages.some(s=>s.doubleJump))help.push('Jump again in midair.')
    if(stages.some(s=>s.dash))help.push('Dash with Shift or X.')
    if(stages.some(s=>s.weapon))help.push('Hold F or Fire to hit enemies or collect coins.')
    changes.push(...help)
  }else if(stages.some(s=>s.boss))changes.push('Stomp each boss and meet the coin target to unlock the exit.')
  return changes.join(' ')
}

export function campaignCommand(base:WorldSpec,prompt:string,history:History):Change|undefined {
  const text=requestedChange(prompt,history)
  const plan=campaignPlan(base,prompt,history)
  const {scroll,count,features}=plan
  if(plan.error)return {error:plan.error}
  if(features){
    if(!features.simple)return
    const result=plannedCampaign(base,plan)
    if(!result.config)return {error:result.error}
    const {config}=result
    if(!config.stages || (campaignFlags.every(key=>config[key]===base[key]) && JSON.stringify(config.stages)===JSON.stringify(base.stages))){
      if(features.npcChat && base.npcChat)
        return {error:'AI quest chains are already enabled. Open Talk (E) and choose AI chat before accepting a quest. Ask for 1 to 3 linked objectives in this stage. Claim each reward to unlock the next step.'}
      return {error:'These stage settings are already in place. Try changing another stage or world.'}
    }
    return {config,reply:featureReply(base,config)}
  }
  if(count!==undefined) {
    // Let the structured editor handle additional preferences in one pass.
    if(mentionsShop(text) || mentionsQuests(text))return
    if(/\b(?:music|muzic\w*|audio|sunet\w*|seconds|secunde|lives|vieti|spikes|spini|boss\w*|enemy|enemies|inamic\w*|multiplayer|3d|hd|pixel\w*|ocean|garden|neon|dusk|space|tema|teme|theme|themes|nume\w*|rename|primul|ultimul|first|last|dash|double[ -]?jump|weapons?|arm[ae]|blaster|boomerang|bumerang|power[ -]?ups?|shield|scut|magnet)\b/.test(text))return
    if(base.stages?.length===count && !(scroll && !base.stages[0].world))return {error:'This game already has '+count+' playable stages. Try “Make stage 3 easier” or adjust its coin target in Game settings.'}
    const config=stagedGame(base,count,scroll)
    if(config.stages?.[0].world){
      const names=[...new Set(config.stages.map(s=>worldName(s.world!)))]
      return {config,reply:count+' scrolling stages are ready across '+names.join(', ')+'. Each route has two checkpoint flags. Ledges narrow and coin targets rise. Choose a world or stage to try it before applying.'}
    }
    return {config,reply:count+' playable stages are ready. Each has a different route. Platforms narrow, coin targets rise and time gets shorter. Collect the coins, enter each gate and reach the final heart. Select a stage to try it.'}
  }
  if(!base.stages)return
  // Apply unambiguous one-stage adjustments without spending an AI request.
  const match=/^(?:(?:please |te rog )?(?:make |fa |set |pune |schimba )?(?:the )?)(?:stag(?:e|iul)|nivel(?:ul)?|level|etapa) (\d+) (?:to |la |cu |sa fie )?(easier|harder|mai (?:usor|greu|dificil)|\d+ (?:seconds|secunde|monede|coins?))[.! ]*$/.exec(text)
  if(!match)return
  const index=Number(match[1])-1,level=base.stages[index]
  if(!level)return {error:'Choose a stage from 1 to '+base.stages.length+'.'}
  const value=match[2]
  const next=/^\d/.test(value) ? {...level,[/seconds|secunde/.test(value)?'seconds':'required']:parseInt(value,10)} :
    tune(level,/harder|greu|dificil/.test(value))
  const stages=base.stages.map((s,i)=>i===index?next:s)
  if(!validStages(stages))return {error:'Use '+minStageSeconds(level)+'–'+(level.world?90:45)+' seconds and a coin target between 1 and '+(level.platforms.length-2)+' for this stage.'}
  if(JSON.stringify(level)===JSON.stringify(next))return {error:'This stage already has those settings.'}
  return {config:{...base,stages},reply:'Stage '+(index+1)+' now requires '+next.required+' coins in '+next.seconds+' seconds. The platforms are '+next.width+' pixels wide. Other stages are unchanged.'}
}
