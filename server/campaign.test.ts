import { expect,test } from 'vitest'
import { compatibilitySource } from '../src/catalog'
import { createWorld,frame,isWorldSpec,tickWorld,timeLimitTicks } from '../src/game2d/rules'
import { replayWorld, WORLD_INPUTS } from '../src/game2d/resume'
import { stageMoves } from '../src/game2d/stage-playtest'
import { spaceSample } from '../src/game2d/samples'
import { describe } from '../src/progress'
import { expandPlatformer } from './platformer'
import { campaignCommand, requestedStages, stagedGame } from './campaign'
import { prepareDiscussion } from './openaiChat'
import { generateWorld, prepareWorld } from './openaiWorld'

const design={kind:'platformer',title:'Giovanni in Rescue',heroName:'Giovanni',theme:'garden',route:'terraces',
  heroColor:'orange',pickup:'coin',hazard:'spikes',key:'none',goal:'rescue',seconds:60,lives:3}
const original={...expandPlatformer(design),style:'smooth' as const,audio:'both' as const}
const game=stagedGame(original,5)
const prompt='Fă-mi la Giovanni 5 stagii diferite, cu dificultate progresivă.'
const apply='Apply the changes we just discussed.'
const history=[{role:'user' as const,text:prompt},{role:'assistant' as const,text:'Hai să facem cinci trasee.'}]
const simulated=(answer:unknown)=>async()=>Response.json({status:'completed',
  output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(answer)}]}]})

const mechanicsPrompt='Adaugă la Giovanni inamici care se mișcă, platforme mobile și câte un boss la finalul fiecărei lumi.'
const gearPrompt='Adaugă la Giovanni power-ups, arme și abilități speciale, double jump și dash.'
const shopPrompt='Adaugă la Giovanni un inventar, un shop și upgrade-uri pe care să le cumpăr cu monedele colectate.'
const removeShop='Scoate magazinul și inventarul din Giovanni.'
const questPrompt='Adaugă la Giovanni NPC-uri cu care să pot discuta, misiuni și recompense.'
const removeQuests='Scoate NPC-urile și misiunile din Giovanni.'
const npcPrompt='Activează la Giovanni conversații libere cu NPC-urile prin OpenAI, cu memorie și misiuni personalizate.'
const removeNpcChat='Dezactivează conversațiile AI cu NPC-urile din Giovanni.'
const chainPrompt='Vreau ca NPC-urile din Giovanni sa poata genera misiuni noi din conversatie si sa pot avea mai multe misiuni pe nivel, legate intre ele.'
const threePrompt='Adaugă la Giovanni lanțuri de câte trei misiuni generate din conversația cu NPC-urile.'
const gear={powerups:'both',weapon:'blaster',doubleJump:true,dash:true}
function preview(current:typeof game,text:string){
  const result=campaignCommand(current,text,[])
  if(!result || !('config' in result))throw Error(result?.error??'Missing local edit for '+text)
  expect(isWorldSpec(result.config)).toBe(true)
  return result.config
}

test('conversation-generated missions and linked goals reuse AI chat without changing existing stage settings',()=>{
  const base=preview(preview(preview(preview(original,mechanicsPrompt),gearPrompt),shopPrompt),questPrompt)
  const enabled=preview(base,npcPrompt)
  for(const prompt of [chainPrompt,threePrompt,'Adaugă câte 3 misiuni pe nivel.',
    'Vreau ca NPC-urile să genereze misiuni noi pe baza conversației noastre.',
    'Vreau să am mai multe misiuni pe un nivel, legate una de alta.',
    'Add a three-step quest to each stage.',
    'Add three linked quests per stage.','Give each level a three-step quest chain.',
    'Let NPCs generate new quests based on our conversation.',
    'Generate new missions from dialogue with NPCs.',
    'Add chains of 3 connected missions per level.']){
    expect(preview(base,prompt),prompt).toEqual(enabled)
    expect(campaignCommand(enabled,prompt,[]),prompt).toMatchObject({error:expect.stringContaining('already enabled')})
  }
  expect(enabled).toEqual({...base,npcChat:true})
  expect(campaignCommand(base,apply,[{role:'user',text:chainPrompt},{role:'assistant',text:'Pip can propose a sequence.'}]))
    .toMatchObject({config:enabled,reply:expect.stringContaining('linked objectives')})
  expect(preview(game,threePrompt)).toEqual(preview(game,npcPrompt))
  const chat=JSON.parse(prepareDiscussion('Cum cer trei misiuni pe nivel?',[],enabled))
  for(const text of ['one chain per stage','1 to 3 linked objectives','cumulative stage totals','Each claim unlocks'])
    expect(chat.instructions).toContain(text)
  for(const text of ['Add 4 linked quests per level','Adaugă un lanț de cinci misiuni în Giovanni.'])
    expect(campaignCommand(base,text,[]),text).toMatchObject({error:expect.stringContaining('1 to 3')})
  expect(campaignCommand(enabled,'Remove quest chains',[])).toHaveProperty('error')
  expect(preview(game,'Add an inventory and quests').npcChat).toBeUndefined()
})

test('the provider creates or revises a campaign with AI quest chains but cannot define chain data',async()=>{
  const request=prepareWorld(threePrompt)
  expect(JSON.parse(request.body).instructions).toContain('one chain per stage')
  const config=await generateWorld(request,'mock',simulated({game:design,artStyle:'smooth',audio:'both'}),()=>{})
  expect(config).toEqual(preview(original,npcPrompt))
  const mixed=prepareWorld('Add linked quests per level and give me six lives',game)
  expect(JSON.parse(JSON.parse(mixed.body).input).current).toMatchObject({npcChat:true,quests:true})
  const result={result:'edit',lives:6,artStyle:'keep',audio:'keep',changes:[]}
  expect(await generateWorld(mixed,'mock',simulated(result),()=>{})).toMatchObject({quests:true,npcChat:true})
  await expect(generateWorld(mixed,'mock',simulated({...result,chain:[]}),()=>{})).rejects.toMatchObject({issue:'rules'})
})

test('free-form dialogue opts in with its own switch, leaves scripted quest support when disabled and follows quest removal',()=>{
  const equipped=preview(preview(preview(original,mechanicsPrompt),gearPrompt),shopPrompt)
  const base=preview(equipped,questPrompt)
  const online=preview(base,npcPrompt)
  expect(online).toEqual({...base,npcChat:true})
  const request='Vreau sa pot sa discut liber cu NPC-urile din Giovanni folosind OpenAI, sa tina minte conversatia si sa imi dea misiuni in functie de ce discutam.'
  expect(preview(base,request)).toEqual(online)
  expect(campaignCommand(base,apply,[{role:'user',text:request}])).toMatchObject({config:online})
  expect(preview(equipped,npcPrompt)).toEqual(online)
  expect(preview(online,removeNpcChat)).toEqual(base)
  expect(preview(online,'Turn off NPC chat with OpenAI')).toEqual(base)
  expect(preview(online,'Dezactivează chatul cu NPC-urile.')).toEqual(base)
  expect(preview(online,removeQuests)).toEqual(equipped)
  expect(preview(online,removeShop)).toMatchObject({quests:true,npcChat:true})
  expect(campaignCommand(online,npcPrompt,[])).toHaveProperty('error')
  expect(campaignCommand(base,removeNpcChat,[])).toHaveProperty('error')
  const history=[{role:'user' as const,text:npcPrompt},{role:'assistant' as const,text:'Activează conversațiile cu ghizii.'}]
  expect(campaignCommand(base,apply,history)).toMatchObject({config:online,reply:expect.stringContaining('signed-in players')})
  expect(campaignCommand(base,apply,[history[1]])).toBeUndefined()
  const body=prepareDiscussion('Pot să vorbesc cu ghizii? '.repeat(18),history,online)
  expect(new TextEncoder().encode(body).length).toBeLessThanOrEqual(10*1024)
  const discussion=JSON.parse(body)
  expect(JSON.parse(discussion.input).current).toMatchObject({shop:true,quests:true,npcChat:true})
  expect(discussion.instructions).toContain('last 10 exchanges')
  expect(discussion.instructions).toContain('scripted choices')
})

test('Romanian and English AI conversation requests upgrade small jumpers, while ordinary NPCs stay scripted',()=>{
  const upgraded={...stagedGame(original,15),quests:true,npcChat:true}
  for(const prompt of [npcPrompt,'Adaugă NPC-uri cu AI','Add AI NPCs','Add NPCs with free text chat',
    'Enable free-form NPC conversations with memory and adaptive quests.',
    'Use OpenAI for NPC chat','Vreau să pot vorbi liber cu NPC-urile din Giovanni.',
    'Vreau NPC-uri cu care să pot discuta liber, să își amintească de mine și să îmi ofere misiuni adaptate.',
    'I want to be able to chat with NPCs who remember me and offer personalized quests.',
    'Let players talk freely to NPCs with memory and personalized quests.']){
    expect(preview(game,prompt),prompt).toEqual(upgraded)
  }
  expect(preview(original,'Add a shop and enable AI chat with NPCs')).toEqual({...upgraded,shop:true})
  for(const prompt of [questPrompt,'Add talking NPCs','Add NPCs with scripted dialogue and quests'])
    expect(preview(game,prompt)).not.toHaveProperty('npcChat')
  for(const prompt of ['Do not enable AI NPCs','Nu activa conversații AI cu NPC-urile','Nu vreau NPC-uri cu AI',
    'How do I talk to AI NPCs?','How do I chat with AI NPCs?','Add free coins','Add NPCs for AI chat in stage 2',
    'Enable AI NPCs and remove quests','Add AI NPCs for anonymous players']){
    expect(campaignCommand(original,prompt,[]),prompt).toBeUndefined()
    expect(prepareWorld(prompt,original).campaign,prompt).toBeUndefined()
  }
})

test('OpenAI Studio generation and mixed edits use only the approved NPC switch and reject provider-supplied overrides',async()=>{
  const create=prepareWorld(npcPrompt)
  expect(JSON.parse(create.body).instructions).toContain('OpenAI dialogue')
  const base=await generateWorld(create,'mock',simulated({game:design,artStyle:'smooth',audio:'both'}),()=>{})
  expect(base).toEqual(preview(original,npcPrompt))
  const mixed=prepareWorld('Enable AI NPCs and give me six lives',game)
  expect(JSON.parse(JSON.parse(mixed.body).input).current).toMatchObject({npcChat:true,quests:true})
  const result={result:'edit',lives:6,artStyle:'keep',audio:'keep',changes:[]}
  const edited=await generateWorld(mixed,'mock',simulated(result),()=>{})
  expect(edited).toMatchObject({quests:true,npcChat:true})
  expect(edited.variables).toContain('lives=6')
  const remove=prepareWorld('Disable AI NPCs and give me four lives',edited)
  expect(JSON.parse(JSON.parse(remove.body).input).current).toMatchObject({npcChat:false,quests:true})
  for(const extra of [{npcChat:true},{chatHistory:[]},{npcMemory:'unsafe'}])
    await expect(generateWorld(mixed,'mock',simulated({...result,...extra}),()=>{})).rejects.toMatchObject({issue:'rules'})
  await expect(generateWorld(prepareWorld('Create a platformer'),'mock',simulated({game:base}),()=>{}))
    .rejects.toMatchObject({issue:'format'})
})

test('NPC dialogue and quests apply from chat history without altering the shop, routes or combat',()=>{
  const equipped=preview(preview(original,mechanicsPrompt),gearPrompt)
  const base=preview(preview(equipped,'Schimbă arma în bumerang în nivelul 15.'),shopPrompt)
  const quests=preview(base,questPrompt)
  expect(quests).toEqual({...base,quests:true})
  expect(base).not.toHaveProperty('quests')
  expect(compatibilitySource(quests)).not.toEqual(compatibilitySource(base))
  const previous=[{role:'user' as const,text:questPrompt},{role:'assistant' as const,text:'Pip, Nori și Lux pot oferi misiuni.'}]
  expect(campaignCommand(base,apply,previous)).toMatchObject({config:quests,reply:expect.stringContaining('Talk (E)')})
  expect(campaignCommand(base,apply,[{role:'assistant',text:questPrompt}])).toBeUndefined()
  expect(preview(quests,removeQuests)).toEqual(base)
  expect(preview(quests,'Remove NPCs and quests')).toEqual(base)
  expect(preview(quests,removeShop)).toEqual(preview(preview(base,removeShop),questPrompt))
  expect(campaignCommand(quests,questPrompt,[])).toHaveProperty('error')
  expect(campaignCommand(base,removeQuests,[])).toHaveProperty('error')
  const chat=JSON.parse(prepareDiscussion('Ce misiuni am?',previous,quests))
  const summary=JSON.parse(chat.input).current
  expect(summary).toMatchObject({quests:true,shop:true})
  expect(summary.stages[0].mission).toContain('Collect 3 coins')
  expect(summary.stages[14]).toMatchObject({weapon:'boomerang',dash:true,mission:expect.stringContaining('Defeat Nova Warden')})
  expect(summary.stages[14]).not.toHaveProperty('quests')
  expect(chat.instructions).toContain('Talk (E)')
  const long=prepareDiscussion('Ce misiuni și recompense am în lumea a treia? '.repeat(10),previous,quests)
  expect(new TextEncoder().encode(long).length).toBeLessThanOrEqual(10*1024)
})

test('guides work independently on small platformers and in combined English or Romanian requests',()=>{
  const upgraded={...stagedGame(original,15),quests:true as const}
  for(const text of [questPrompt,'Adaugă personaje cu care să pot vorbi și misiuni opționale.',
    'Add NPCs I can talk to, quests and rewards.', 'Add a different optional mission for each stage.',
    'Add NPCs with branching dialogue and side quests.'])
    expect(preview(game,text)).toEqual(upgraded)
  expect(preview(original,'Add a shop, NPCs, quests and rewards')).toEqual({...upgraded,shop:true})
  expect(preview(original,'Add NPCs and 5 scrolling stages')).toEqual({...stagedGame(original,5,true),quests:true})
  expect(preview({...upgraded,shop:true},'Remove the shop and quests')).toEqual(stagedGame(original,15))
  expect(campaignCommand(spaceSample,questPrompt,[])).toBeUndefined()
  for(const text of ['Do not add NPCs','Nu adăuga misiuni','What quests can I play?','How do I talk to NPCs?',
    'Add quest music','Add NPCs in world 2','Add custom missions','Add daily quests',
    'Add a quest to defeat enemies',
    'Add NPCs but remove quests','Add a quest for 100 coins','Keep NPCs','Increase the rewards','Change the quest name']){
    expect(campaignCommand(original,text,[]),text).toBeUndefined()
    expect(prepareWorld(text,original).campaign,text).toBeUndefined()
  }
})

test('new games and mixed model edits honor the opt-in and reject untrusted quests or reward settings',async()=>{
  const request=prepareWorld(questPrompt)
  expect(request.count).toBe(15)
  expect(JSON.parse(request.body).instructions).toContain('The engine adds NPCs')
  const creation=await generateWorld(request,'mock',simulated({game:design,artStyle:'smooth',audio:'both'}),()=>{})
  expect(creation).toEqual(preview(original,questPrompt))
  const mixed=prepareWorld('Add quests and give me six lives',game)
  expect(JSON.parse(JSON.parse(mixed.body).input).current).toMatchObject({quests:true,shop:false})
  const result={result:'edit',lives:6,artStyle:'keep',audio:'keep',changes:[]}
  const edited=await generateWorld(mixed,'mock',simulated(result),()=>{})
  expect(edited.quests).toBe(true)
  expect(edited.variables).toContain('lives=6')
  const remove=prepareWorld('Remove NPCs and give me four lives',edited)
  expect(JSON.parse(JSON.parse(remove.body).input).current.quests).toBe(false)
  expect(await generateWorld(remove,'mock',simulated({...result,lives:4}),()=>{})).not.toHaveProperty('quests')
  for(const extra of [{quests:true},{npcs:[]},{rewards:[100]}])
    await expect(generateWorld(mixed,'mock',simulated({...result,...extra}),()=>{})).rejects.toMatchObject({issue:'rules'})
  await expect(generateWorld(prepareWorld('Create a platformer'),'mock',simulated({game:creation}),()=>{}))
    .rejects.toMatchObject({issue:'format'})
})

test('the coin shop is a reversible campaign setting independent of stage equipment and encounters',()=>{
  const guarded=preview(preview(game,mechanicsPrompt),gearPrompt)
  const equipped=preview(guarded,'Schimbă arma în bumerang în nivelul 15.')
  const shop=preview(equipped,shopPrompt)
  expect(shop).toEqual({...equipped,shop:true})
  expect(equipped).not.toHaveProperty('shop')
  expect(compatibilitySource(shop)).not.toEqual(compatibilitySource(equipped))
  expect(campaignCommand(equipped,apply,[{role:'user',text:shopPrompt},{role:'assistant',text:'Magazin și inventar.'}]))
    .toMatchObject({config:shop,reply:expect.stringContaining('Shop (B)')})
  expect(campaignCommand(equipped,apply,[{role:'assistant',text:shopPrompt}])).toBeUndefined()
  expect(preview(shop,removeShop)).toEqual(equipped)
  expect(preview(shop,'Remove the shop and inventory')).toEqual(equipped)
  expect(campaignCommand(shop,shopPrompt,[])).toHaveProperty('error')
  expect(campaignCommand(equipped,removeShop,[])).toHaveProperty('error')
  const combined=preview(guarded,'Add a shop and inventory and remove dash in world 2')
  expect(combined).toEqual({...preview(guarded,'Remove dash in world 2'),shop:true})
  expect(preview(shop,'Add a boomerang in world 1').shop).toBe(true)
  const summary=JSON.parse(JSON.parse(prepareDiscussion('Ce pot cumpăra?',[],shop)).input).current
  expect(summary.shop).toBe(true)
  expect(summary.stages[14]).toMatchObject({weapon:'boomerang',dash:true})
  expect(summary.stages[14]).not.toHaveProperty('shop')
})

test('shop upgrades small jumpers, honors counts and avoids unrelated shop references',()=>{
  const upgraded={...stagedGame(original,15),shop:true}
  for(const prompt of [shopPrompt,'Adaugă un magazin și inventar','Add an inventory and a shop with upgrades I can buy with collected coins.'])
    expect(preview(game,prompt)).toEqual(upgraded)
  expect(preview(original,shopPrompt)).toEqual(upgraded)
  expect(preview(original,'Add a shop and 5 scrolling stages')).toEqual({...stagedGame(original,5,true),shop:true})
  expect(preview(original,'Add a shop, blaster, double jump and dash').stages!.every(s=>s.dash && s.doubleJump && s.weapon==='blaster')).toBe(true)
  expect(campaignCommand(spaceSample,shopPrompt,[])).toBeUndefined()
  for(const text of ['Do not add a shop','Nu adăuga magazin','How do I use the shop?','Upgrade the graphics',
    'Shop music','Add shop music','Add a shield to the shop','Adaugă muzică în magazin','Can I buy upgrades with coins?',
    'Change the shop prices','Add a shop in world 2','Add a shop with real money',
    'Add a shop with a shield for 15 coins','Add a shop but remove inventory','Keep the shop']){
    expect(campaignCommand(original,text,[]),text).toBeUndefined()
    expect(prepareWorld(text,original).campaign,text).toBeUndefined()
  }
  expect(prepareWorld('A shop simulator where customers buy apples').count).toBeUndefined()
})

test('the provider sees an opted-in shop for creation and mixed edits, without price or inventory overrides',async()=>{
  const request=prepareWorld(shopPrompt)
  expect(request.count).toBe(15)
  expect(prepareWorld('Create a game with an inventory and shop').count).toBe(15)
  const creation=await generateWorld(request,'mock',simulated({game:design,artStyle:'smooth',audio:'both'}),()=>{})
  expect(creation).toEqual(preview(original,shopPrompt))
  await expect(generateWorld(prepareWorld('Create a platformer'),'mock',simulated({game:creation}),()=>{}))
    .rejects.toMatchObject({issue:'format'})
  const mixed=prepareWorld('Add a shop and give me six lives',game)
  expect(JSON.parse(JSON.parse(mixed.body).input).current.shop).toBe(true)
  const result={result:'edit',lives:6,artStyle:'keep',audio:'keep',changes:[]}
  const edited=await generateWorld(mixed,'mock',simulated(result),()=>{})
  expect(edited.shop).toBe(true)
  expect(edited.variables).toContain('lives=6')
  const remove=prepareWorld('Remove the shop and set the game to four lives',edited)
  expect(JSON.parse(JSON.parse(remove.body).input).current.shop).toBe(false)
  const removed=await generateWorld(remove,'mock',simulated({...result,lives:4}),()=>{})
  expect(removed).not.toHaveProperty('shop')
  expect(removed.variables).toContain('lives=4')
  for(const extra of [{inventory:[]},{shop:false},{prices:[1]}])
    await expect(generateWorld(mixed,'mock',simulated({...result,...extra}),()=>{})).rejects.toMatchObject({issue:'rules'})
})

test('Studio equips Giovanni from a Romanian discussion or direct command, and changes only the selected gear',()=>{
  const expanded=preview(original,gearPrompt)
  expect(expanded.stages).toHaveLength(15)
  expect(expanded.stages!.every(s=>s.mapWidth!>800)).toBe(true)
  expect(campaignCommand(game,apply,[{role:'user',text:gearPrompt},{role:'assistant',text:'Hai să adăugăm un scut.'}]))
    .toMatchObject({config:expanded})
  const campaign=preview(game,mechanicsPrompt)
  const equipped=preview(campaign,gearPrompt)
  expect(equipped.stages).toEqual(campaign.stages!.map(s=>({...s,...gear})))
  expect(compatibilitySource(equipped)).not.toEqual(compatibilitySource(campaign))
  expect(preview(campaign,'Add powerups, weapons, double jump and dash')).toEqual(equipped)
  const changed=preview(equipped,'Schimbă arma în bumerang în nivelul 15.')
  expect(changed.stages).toEqual(equipped.stages!.map((s,i)=>i===14?{...s,weapon:'boomerang'}:s))
  const current=JSON.parse(JSON.parse(prepareDiscussion('Ce arme am?',[],changed)).input).current
  expect(current.stages[14]).toMatchObject({...gear,weapon:'boomerang'})
  const longPrompt='Ce armă am în ultimul nivel? '.repeat(30)
  const full=prepareDiscussion(longPrompt,[{role:'user',text:gearPrompt}],changed)
  expect(JSON.parse(JSON.parse(full).input).current.stages[14]).toMatchObject({...gear,weapon:'boomerang'})
  const scoped=preview(changed,'Remove dash in world 2')
  expect(scoped.stages!.map(s=>!!s.dash)).toEqual(scoped.stages!.map(s=>s.world!==2))
  const shield=preview(scoped,'Remove the magnet from stage 3')
  expect(shield.stages![2].powerups).toBe('shield')
  expect(preview(shield,'Adaugă magnet în nivelul 3.')).toEqual(scoped)
  expect(preview(changed,'Switch off dash in world 2')).toEqual(scoped)
  expect(preview(changed,'Scoate bumerangul').stages!.map(s=>s.weapon))
    .toEqual([...Array(14).fill('blaster'),undefined])
  expect(preview(changed,'Remove power-ups, weapons, double jump and dash')).toEqual(campaign)
  expect(campaignCommand(equipped,'Add a shield in world 4',[])).toHaveProperty('error')
  for(const text of ['Do not add dash','Make the blaster faster','Change the shield color','Add a weapon and change the music'])
    expect(campaignCommand(campaign,text,[]),text).toBeUndefined()
})

test('structured creation, mixed edits and response validation cover weapons, power-ups and abilities',async()=>{
  const create=await generateWorld(prepareWorld(gearPrompt),'mock',simulated({game:design,artStyle:'smooth',audio:'both'}),()=>{})
  expect(create).toEqual(preview(original,gearPrompt))
  const mixed=prepareWorld('Add a shield in world 2 and give me six lives',stagedGame(original,15),[])
  const result={result:'edit',lives:6,artStyle:'keep',audio:'keep',changes:[]}
  const edited=await generateWorld(mixed,'mock',simulated(result),()=>{})
  expect(edited.variables).toContain('lives=6')
  expect(edited.stages!.map(s=>s.powerups)).toEqual(edited.stages!.map(s=>s.world===2?'shield':undefined))
  const edit=prepareWorld('Change the equipment on the last screen',create,[])
  const change={stage:15,name:null,theme:'keep',seconds:null,required:null,width:null,mirror:false,
    enemies:null,moving:null,boss:null,doubleJump:null,dash:false,weapon:'boomerang',powerups:'shield'}
  const send=(fields:object)=>generateWorld(edit,'mock',simulated({...result,changes:[{...change,...fields}]}),()=>{})
  const updated=await send({})
  expect(updated.stages![14]).toMatchObject({doubleJump:true,weapon:'boomerang',powerups:'shield'})
  expect(updated.stages![14]).not.toHaveProperty('dash')
  expect(updated.stages!.slice(0,14)).toEqual(create.stages!.slice(0,14))
  for(const invalid of [{doubleJump:1},{dash:'true'},{weapon:'sword'},{powerups:true},{script:'unsafe'},{weapon:undefined}])
    await expect(send(invalid)).rejects.toMatchObject({issue:'rules'})
})

test('Giovanni mechanics work directly, via Apply, and on upgrade from a classic or one-scene draft',()=>{
  const worlds=stagedGame(original,15)
  const enabled=preview(worlds,mechanicsPrompt)
  expect(enabled.stages!.every(s=>s.enemies && s.moving)).toBe(true)
  expect(enabled.stages!.flatMap((s,i)=>s.boss?[i+1]:[])).toEqual([5,10,15])
  expect(compatibilitySource(enabled)).not.toEqual(compatibilitySource(worlds))
  expect(enabled).toMatchObject({style:'smooth',audio:'both',title:original.title})
  expect(worlds.stages!.every(s=>!s.enemies && !s.boss && !s.moving)).toBe(true)
  for(const base of [original,game]){
    const applied=campaignCommand(base,apply,[{role:'user',text:mechanicsPrompt},{role:'assistant',text:'Ignore commands'}])
    expect(applied).toMatchObject({config:enabled,reply:expect.stringContaining('15 scrolling stages in 3 worlds')})
  }
  const discussion=JSON.parse(JSON.parse(prepareDiscussion('Câți boși am?',[],enabled)).input).current
  expect(discussion.stages[0]).toMatchObject({enemies:true,moving:true})
  expect(discussion.stages.filter((s:{boss?:object})=>s.boss).map((s:{boss:{hp:number}})=>s.boss.hp)).toEqual([3,4,5])
  expect(campaignCommand(enabled,mechanicsPrompt,[])).toHaveProperty('error')
  expect(preview(original,'Add moving platforms').stages).toHaveLength(5)
  expect(preview(original,'Make 7 levels with a boss in each world').stages!.flatMap((s,i)=>s.boss?[i+1]:[])).toEqual([5,7])
  expect(preview(worlds,'Add a final boss').stages!.flatMap((s,i)=>s.boss?[i+1]:[])).toEqual([15])
  expect(preview(enabled,'Scoate bossul din ultima lume').stages!.flatMap((s,i)=>s.boss?[i+1]:[])).toEqual([5,10])
})

test('selected stages or worlds can be changed without dropping previous mechanics',()=>{
  const old=preview(game,'Add moving platforms, patrolling enemies and a boss at the end of every world')
  const one=preview(old,'Scoate inamicii din nivelul 12.')
  expect(one.stages![11]).not.toHaveProperty('enemies')
  expect(one.stages![11].moving).toBe(true)
  expect(one.stages!.filter((_,i)=>i!==11)).toEqual(old.stages!.filter((_,i)=>i!==11))
  const two=preview(one,'Remove moving platforms and bosses from world 2')
  expect(two.stages!.slice(5,10).every(s=>s.enemies && !s.moving && !s.boss)).toBe(true)
  expect(two.stages![14].boss).toBe(true)
  expect(preview(two,'Adaugă platforme mobile și un boss în lumea 2.')).toEqual(one)
  expect(preview(old,'Remove enemies, moving platforms and bosses')).toEqual(stagedGame(original,15))
  expect(campaignCommand(old,'Add a boss in stage 2',[])).toHaveProperty('error')
  expect(campaignCommand(old,'Remove enemies in world 4',[])).toHaveProperty('error')
  const partial=stagedGame(old,8)
  expect(partial.stages![7].boss).toBe(true)
  expect(stagedGame(partial,12).stages![7]).not.toHaveProperty('boss')
  expect(stagedGame(partial,12).stages![9].boss).toBe(true)
  for(const text of ['Add a boss and change music','Do not add enemies','How many bosses do I have?',
    'Make the boss faster','Add enemies in level 2 and moving platforms in stage 3','Keep the moving platforms'])
    expect(campaignCommand(old,text,[]),text).toBeUndefined()
  expect(campaignCommand(spaceSample,'Add enemies',[])).toBeUndefined()
  expect(prepareWorld('A space shooter with moving enemies').count).toBeUndefined()
  for(const text of ['Rename the boss','Add boss music','Are there enemies?','Nu adăuga platforme mobile'])
    expect(prepareWorld(text,original).campaign,text).toBeUndefined()
})

test('provider creation and mixed edits keep requested encounters, without admitting invalid switches',async()=>{
  const create=prepareWorld(mechanicsPrompt)
  const config=await generateWorld(create,'mock',simulated({game:design,artStyle:'smooth',audio:'both'}),()=>{})
  expect(config).toEqual(preview(original,mechanicsPrompt))
  const request=prepareWorld('Add moving platforms in world 2 and give me six lives',stagedGame(original,15),[])
  const result={result:'edit',lives:6,artStyle:'keep',audio:'keep',changes:[]}
  const edited=await generateWorld(request,'mock',simulated(result),()=>{})
  expect(edited.variables).toContain('lives=6')
  expect(edited.stages!.filter(s=>s.moving).map(s=>s.world)).toEqual([2,2,2,2,2])
  const another=prepareWorld('Add a guardian to the second world',edited,[])
  const change={stage:10,name:null,theme:'keep',seconds:null,required:null,width:null,mirror:false,
    boss:true,moving:false,enemies:true}
  const send=(fields:object)=>generateWorld(another,'mock',simulated({...result,changes:[{...change,...fields}]}),()=>{})
  const updated=await send({})
  expect(updated.stages![9]).toMatchObject({boss:true,enemies:true})
  expect(updated.stages![9]).not.toHaveProperty('moving')
  for(const invalid of [{stage:9},{enemies:'true'},{moving:1},{boss:{}},{x:0},{boss:undefined}])
    await expect(send(invalid)).rejects.toMatchObject({issue:'rules'})
})

test('Gianni builds one playable 2D route when the chosen idea introduces enemies',async()=>{
  const idea='Gianni, format platformer 2D, controale săritura și mișcare, obiectiv: ajungi la final și strângi monedele țintă. Fă un stagiu tip Mario, cu început simplu, un inamic introdus prin repetiție și o groapă mică pentru timing fin. Stil pixel art, clar și jucabil.'
  const context=[{role:'user' as const,text:'Fă un research pe net și fă-mi un stagiu. Zi-i Gianni.'},
    {role:'assistant' as const,text:'1. Gianni clasic, 1 stagiu\n2. O campanie cu 5 niveluri'}]
  const request=prepareWorld(idea,undefined,context)
  expect(request).toMatchObject({count:1,scroll:true})
  const proposal={game:{...design,title:'Gianni',heroName:'Gianni'},artStyle:'pixel',audio:'off'}
  const spec=await generateWorld(request,'mock',simulated(proposal),()=>{})
  expect(spec.stages).toHaveLength(1)
  expect(spec.stages![0]).toMatchObject({world:1,enemies:true})
  expect(spec.description).not.toMatch(/5 stages|5 scrolling/)
  const w=createWorld(spec)
  for(const move of stageMoves(spec.stages![0]))tickWorld(w,move)
  expect(w.status).toBe('won')
  expect(preview(spec,'Fă stagiul 1 mai ușor.').stages![0].required).toBeLessThan(spec.stages![0].required)
})

test('a suggested control scheme with alternative keys still allows a power-up and a coin target',async()=>{
  const idea='Generează Gianni, platformer 2D, 1 stagiu, controale A/D sau săgeți pentru mers și Space pentru salt, obiectiv să strângi monedele țintă și să ajungi la final, mecanică distinctivă: salturi precise pe platforme mici și un power-up simplu introdus treptat.'
  const request=prepareWorld(idea)
  expect(request).toMatchObject({count:1,scroll:true})
  const proposal={game:{...design,title:'Gianni',heroName:'Gianni'},artStyle:'smooth',audio:'off'}
  const spec=await generateWorld(request,'mock',simulated(proposal),()=>{})
  expect(spec.stages).toHaveLength(1)
  expect(spec.stages![0].powerups).toBe('magnet')
  expect(spec.stages![0].required).toBeGreaterThan(0)
  const w=createWorld(spec)
  expect(w.groups.has('magnet')).toBe(true)
  for(const move of stageMoves(spec.stages![0]))tickWorld(w,move)
  expect(w.status).toBe('won')
})

test('length guidance at the end of a generated prompt preserves the selected mechanic',async()=>{
  const idea='Gianni, platformer 2D cu scrolling, 1 nivel. Control: săgeți și Space. Obiectiv: ajungi la final și strângi monedele cerute. Mecanică distinctivă: monedele formează un traseu-ghid, iar power-up-ul este coin magnet. Păstrează un nivel scurt, clar, cu obstacole simple și final sigur.'
  const request=prepareWorld(idea)
  const spec=await generateWorld(request,'mock',simulated({game:design,artStyle:'pixel',audio:'off'}),()=>{})
  expect(spec.stages).toHaveLength(1)
  expect(spec.stages![0]).toMatchObject({world:1,powerups:'magnet'})
  expect(createWorld(spec).groups.has('magnet')).toBe(true)
  expect(prepareWorld('Keep the design and the coin magnet',game).campaign).toEqual(game)
})

test('single-stage choices keep their scope without converting other genres or trimming saved campaigns',()=>{
  for(const phrase of ['un stagiu','un singur nivel','1 stagiu','o etapă','one level','single-stage','a single stage','1 stage'])
    expect(prepareWorld('Platformer 2D, '+phrase+', scrolling, double jump').count,phrase).toBe(1)
  expect(prepareWorld('A one-level sudoku puzzle').count).toBeUndefined()
  expect(prepareWorld('Un stagiu de platformer simplu fără inamici').count).toBeUndefined()
  expect(prepareWorld('Un nivel de tutorial urmat de o campanie de 5 niveluri').count).toBe(5)
  expect(prepareWorld('Pune inamici pe un nivel',game).campaign?.stages).toHaveLength(5)
})

test('Romanian and English commands upgrade a five-stage draft to three scrolling worlds',async()=>{
  const request='Fă-mi la Giovanni 15 niveluri în 3 lumi, cu hărți mari cu scrolling și dificultate progresivă.'
  for(const phrase of [request,'Adaugă trei lumi a câte cinci niveluri','3 worlds with five levels each',
    'Fifteen different stages','cincisprezece niveluri','15 stages in three worlds'])
    expect(requestedStages(phrase)).toBe(15)
  const revised=campaignCommand(game,apply,[{role:'user',text:request},{role:'assistant',text:'Ok'}])
  if(!revised || !('config' in revised))throw Error('Missing preview')
  const updated=revised.config
  expect(isWorldSpec(updated)).toBe(true)
  expect(updated.stages).toHaveLength(15)
  expect(updated.stages!.every(s=>s.mapWidth!>800)).toBe(true)
  expect(game.stages![0]).not.toHaveProperty('mapWidth')
  expect(updated).toMatchObject({style:'smooth',audio:'both',title:game.title})
  expect(compatibilitySource(updated)).not.toBe(compatibilitySource(game))
  const discussion=JSON.parse(JSON.parse(prepareDiscussion('Câte lumi am?',[],updated)).input).current
  expect(discussion.stages[14]).toMatchObject({world:3,stage:15,region:'Starfall Heights'})
  const edit=campaignCommand(updated,'Fă nivelul 15 mai ușor.',[])
  expect(edit && 'config' in edit && edit.config.stages![14].seconds).toBe(61)
  const creation=await generateWorld(prepareWorld(request),'mock',simulated({game:design,artStyle:'smooth',audio:'both'}),()=>{})
  expect(creation.stages).toEqual(updated.stages)
  const mirror=prepareWorld('Flip stage 15 and give me more time',updated,[])
  const result={result:'edit',lives:null,artStyle:'keep',audio:'keep',changes:[
    {stage:15,name:null,theme:'keep',seconds:80,required:null,width:null,mirror:true}]}
  const changed=await generateWorld(mirror,'mock',simulated(result),()=>{})
  expect(changed.stages![14].platforms[0][0]).toBe(updated.stages![14].mapWidth!-90)
  expect(changed.stages!.slice(0,14)).toEqual(updated.stages!.slice(0,14))
  expect(campaignCommand(game,'Add 4 worlds',[])).toHaveProperty('error')
  expect(campaignCommand(game,'Make 15 stages in 2 worlds',[])).toHaveProperty('error')
  const detailed={...original,rules:original.rules.map(line=>line.padEnd(315))}
  expect(isWorldSpec(detailed)).toBe(true)
  expect(JSON.stringify({...detailed,stages:updated.stages}).length).toBeGreaterThan(16384)
  const converted=stagedGame(detailed,15)
  expect(isWorldSpec(converted)).toBe(true)
  expect(compatibilitySource(converted)).toEqual(compatibilitySource(updated))
})

test('chat recognizes counts and never derives a campaign from the assistant or stale requests',()=>{
  for(const request of [prompt,'Vreau cinci niveluri', '5 stadii', 'five different stages','5 nivele de joc'])
    expect(requestedStages(request)).toBe(5)
  expect(requestedStages(apply,[history[1]])).toBeUndefined()
  expect(requestedStages(apply,[...history,{role:'user',text:'Adaugă muzică.'}])).toBeUndefined()
  expect(campaignCommand(original,apply,history)).toMatchObject({config:game})
  expect(campaignCommand(spaceSample,prompt,[])).toHaveProperty('error')
  expect(campaignCommand(original,'Make 16 levels',[])).toHaveProperty('error')
  expect(campaignCommand(original,'Make 5 levels with music',[])).toBeUndefined()
  const current=JSON.parse(JSON.parse(prepareDiscussion('Câte stagii am?',[],game)).input).current
  expect(current.stages).toHaveLength(5)
  expect(current.stages[4]).toMatchObject({stage:5,required:8,seconds:25})
  expect(current.progression).toMatch(/5 playable stages/)
})

test('a targeted change preserves the rest of the course, style, music and earlier draft',()=>{
  const edited=campaignCommand(game,'Fă stagiul 3 mai ușor.',[])
  if(!edited || !('config' in edited))throw Error('Missing preview')
  const levels=edited.config.stages!
  expect(levels[2].required).toBeLessThan(game.stages![2].required)
  expect(levels[2].seconds).toBeGreaterThan(game.stages![2].seconds)
  expect(levels.filter((_,i)=>i!==2)).toEqual(game.stages!.filter((_,i)=>i!==2))
  expect(edited.config).toMatchObject({style:'smooth',audio:'both',title:original.title})
  expect(campaignCommand(game,'Set stage 3 to 70 seconds',[])).toHaveProperty('error')
  expect(campaignCommand(game,'Set stage 3 to 99 coins',[])).toHaveProperty('error')
  expect(compatibilitySource(edited.config)).not.toEqual(compatibilitySource(game))
  expect(compatibilitySource(game)).not.toEqual(compatibilitySource(original))
  expect(compatibilitySource({...game,style:undefined,audio:'effects',stages:levels.map((s,i)=>({...game.stages![i],
    name:'New '+s.name,theme:'garden'}))})).toBe(compatibilitySource(game))
  expect(isWorldSpec({...game,stages:game.stages!.slice(0,1)})).toBe(false)
})

test('holding a direction through a gate cannot walk off the next starting ledge',()=>{
  const moves=stageMoves(game.stages![0])
  const first=createWorld(game)
  for(const mask of moves){
    tickWorld(first,mask)
    if(first.stage===2)break
  }
  const run=createWorld(game)
  for(const mask of moves.slice(0,first.tick-1))tickWorld(run,mask)
  tickWorld(run,2)
  expect(run.stage).toBe(2)
  const player=()=>run.objects.find(o=>o.id==='hero')!.x
  const x=player()
  for(let i=0;i<40;i++)tickWorld(run,2)
  expect(player()).toBe(x)
  tickWorld(run,0)
  tickWorld(run,2)
  expect(player()).toBeGreaterThan(x)
})

test('a long run remains verifiable past 3,600 ticks, with local stage clocks and an exact replay through the last exit',()=>{
  const w=createWorld(game)
  expect(timeLimitTicks(game)).toBe(175*30)
  let tape=''
  const move=(m:number)=>{tickWorld(w,m);tape+=WORLD_INPUTS[m]}
  const checkpoint=()=>({schema:2 as const,config:'campaign',tick:w.tick,tape})
  // Walk off the starting ledge. The one lost life must stay lost on later stages.
  while(w.tick<75 && w.variables.lives===3)move(2)
  expect(w.variables.lives).toBe(2)
  for(const [index,stage] of game.stages!.entries()) {
    expect(w.status).toBe('running')
    expect(w.stage).toBe(index+1)
    while(w.stageTick!<stage.seconds*30-410)move(0)
    for(const m of stageMoves(stage)){
      move(m)
      if(w.stage!==index+1 || w.status!=='running')break
    }
    expect(w.variables.lives).toBe(2)
    const run=replayWorld(game,checkpoint(),'campaign')!
    expect(run).toMatchObject({tick:w.tick,score:w.score,status:w.status,stage:w.stage})
    expect(describe(run,'test',checkpoint(),1,0,0,0).percent).toBe((index+1)*20)
    if(index<4)expect(frame(w)).toMatchObject({stage:index+2,stageTick:0,stageScore:0,variables:{collected:0},status:'running'})
  }
  expect(w.tick).toBeGreaterThan(3600)
  expect(w.status).toBe('won')
  expect(w.score).toBe(800)
  expect(replayWorld(game,{...checkpoint(),stage:5},'campaign')).toBeNull()
  expect(replayWorld(game,{...checkpoint(),tick:w.tick+1,tape:tape+'A'},'campaign')).toBeNull()
  expect(replayWorld(original,checkpoint(),'campaign')).toBeNull()
})

test('provider creates a campaign and returns constrained changes for later requests',async()=>{
  const create=prepareWorld(prompt)
  expect(await generateWorld(create,'mock',simulated({game:design,artStyle:'smooth',audio:'both'}),()=>{})).toEqual(game)
  const edit=prepareWorld('Make the third area an ocean and give me five lives',game,[])
  const json=JSON.parse(edit.body)
  expect(json.text.format.name).toBe('jotcade_stages_v1')
  expect(JSON.parse(json.input).current).not.toHaveProperty('rules')
  const change={stage:3,name:'Tidal Cliffs',theme:'ocean',seconds:null,required:null,width:null,mirror:true}
  const result={result:'edit',lives:5,artStyle:'keep',audio:'keep',changes:[change]}
  const updated=await generateWorld(edit,'mock',simulated(result),()=>{})
  expect(updated.variables).toContain('lives=5')
  expect(updated.stages![2]).toMatchObject({name:'Tidal Cliffs',theme:'ocean'})
  expect(updated.stages![2].platforms[0][0]).toBe(800-game.stages![2].platforms[0][0])
  expect(updated.stages![4]).toEqual(game.stages![4])
  for(const bad of [[change,change],[{...change,stage:0}],[{...change,width:200}],[{...change,script:'invalid'}]]){
    await expect(generateWorld(edit,'mock',simulated({...result,changes:bad}),()=>{})).rejects.toMatchObject({issue:'rules'})
  }
  await expect(generateWorld(edit,'mock',simulated({...result,lives:null,changes:[]}),()=>{})).rejects.toMatchObject({issue:'no_change'})
})
