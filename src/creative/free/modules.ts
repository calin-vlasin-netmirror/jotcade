import type {ScriptFile} from '../types'

export const maxModules=32
export const sourceBudget=120000
// Leave space for metadata, URL and version envelopes in a 144 KiB game save.
export const projectBytes=136000
export const coreScripts=['init','update','draw']
const forbidden=new Set([...coreScripts,'memory','title','objective','modules','version','result','format','scripts','scenes','constructor','prototype'])
export function moduleId(id:unknown):id is string{
  return typeof id==='string'&&/^[a-z][a-z0-9_]{0,23}$/.test(id)&&!forbidden.has(id)
}
export function sourceSize(files:ScriptFile[]){
  return files.reduce((sum,f)=>sum+f.source.length,0)
}
export const moduleTemplates=[
  {id:'motion',name:'Motion',use:'s.player = moveActor(s.player, i, 160)',
    source:`function moveActor(p, controls, speed) {
  const x = (controls.right ? 1 : 0) - (controls.left ? 1 : 0)
  const y = (controls.down ? 1 : 0) - (controls.up ? 1 : 0)
  p.x = clamp(p.x + x * dt * speed, 16, W - 16)
  p.y = clamp(p.y + y * dt * speed, 16, H - 16)
  return p
}`},
  {id:'streak',name:'Score streak',use:'Connect the hooks to show a streak when you score twice within three seconds.',
    source:`// @jotcade-hook init startStreak
// @jotcade-hook update countStreak
// @jotcade-hook draw showStreak
function startStreak(){
  s.streakMeter={last:0,count:0,until:0}
}
function countStreak(){
  const m=s.streakMeter
  if(tick>=m.until)m.count=0
  if(score()>m.last){m.count++;m.until=tick+90}
  m.last=score()
}
function showStreak(){
  const m=s.streakMeter
  if(m.count<2)return
  rect(26,84,152,40,'#102645',12)
  rect(38,116,128*(m.until-tick)/90,4,'#60fdd3',2)
  text('Streak ×'+m.count,102,102,18,'#f3ffb0','center')
}`},
  {id:'guild',name:'Guild standing',use:'Connect the hooks to earn trust with Sol as you score. Three gains unlock a guild pass. Use s.guildLedger.pass in your own rules.',
    source:`// @jotcade-hook init openGuild
// @jotcade-hook update earnStanding
// @jotcade-hook draw showStanding
function openGuild(){
  const book={}
  s.guildLedger=worldData(book,'guild','reef',{pass:false,previous:0,until:0})
  s.guildBook=book
}
function earnStanding(){
  const ledger=s.guildLedger
  const points=score()
  if(points<=ledger.previous)return
  ledger.previous=points
  const sol=worldData(s.guildBook,'npc','sol',{trust:0})
  if(worldRule([[sol,'trust','<',3]],[[sol,'trust','+',1]])){
    ledger.until=tick+75
    worldRule([[sol,'trust','==',3]],[[ledger,'pass','=',true]])
  }
}
function showStanding(){
  if(tick>=s.guildLedger.until)return
  const trust=worldValue(s.guildBook,'npc','sol','trust',0)
  rect(338,88,284,42,'#102645',12)
  text(s.guildLedger.pass?'Guild pass earned':'Sol • Trust '+trust+' / 3',480,109,19,'#8fffd4','center')
}`},
  {id:'alchemy',name:'Crafting',use:"forgeShield('pilot', 2)",
    source:`function forgeShield(id, price) {
  if (!ecsHas(id, 'inventory')) return false
  if (!ecsCraft(id, {ore: price}, {shield: 1})) return false
  ecsEmit('shieldReady', id, ecsStock(id, 'shield'))
  return true
}`},
  {id:'duel',name:'Combat',use:"strikeTarget('pilot', 'rival', 48, 2)",
    source:`function strikeTarget(attacker, target, radius, power) {
  if (!ecsHas(attacker, 'cooldown') || !ecsHas(target, 'health')) return false
  if (!ecsNear(attacker, target, radius) || !ecsUse(attacker, 'strike', .6)) return false
  const hp = ecsDamage(target, power)
  ecsEmit(hp > 0 ? 'hit' : 'defeated', target, hp)
  return true
}`},
  {id:'pursuit',name:'Pursuit',use:"if (chaseRival(s.guard, s.hero, 85)) sound('hit')",
    source:`function chaseRival(guard, hero, speed) {
  // Both have x, y and hp. In a maze use a waypoint for the next open cell.
  if (guard.hp <= 0 || hero.hp <= 0) return false
  if (!seekPoint(guard, hero.x, hero.y, speed, 12)) return false
  return strike(guard, hero, 1, 16, 30)
}`},
  {id:'driver',name:'Driving',use:"driveRover(s.rover, i, s.walls)",
    source:`function driveRover(car, keys, walls) {
  // Init s.rover = body(120, 240, 32, 48); s.walls = []
  const throttle = (keys.up ? 1 : 0) - (keys.down ? 1 : 0)
  const steer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0)
  drive(car, throttle, steer, 240, 320, .7)
  if (moveBody(car, walls, 0, 0)) car.speed *= .3
  return car.speed
}`},
  {id:'boarding',name:'Board & drive',use:"controlRide(s.p, s.car, s.walls, i, 40, 220)",
    source:`function controlRide(p, car, walls, keys, reach, speed) {
  // Init s.p={id:'pilot',x:40,y:40}; s.car={id:'buggy',x:45,y:40,w:32,h:48}; s.walls=[]
  // For 3D add z to both, replace h by d. Draw the player only when !p.vehicle.
  if (keys.pressB) {
    if (p.vehicle) return leaveVehicle(p, car, walls)
    return boardVehicle(p, car, reach)
  }
  if (!p.vehicle) return false
  return pilotVehicle(p, car, keys.up-keys.down, keys.right-keys.left, speed, walls)
}`},
  {id:'outpost',name:'Harvest & defend',use:"tendCamp(s.p, s.rock, s.camp, s.bag, s.foes, i, 50)",
    source:`function tendCamp(p, rock, camp, bag, foes, keys, range) {
  // Init s.p={x:10,y:10,hp:10}; s.rock={x:10,y:10,stock:9}; s.bag={}
  // s.camp={x:25,y:10,hp:0,maxHp:10}; s.foes=[{x:50,y:10,hp:2}]
  if (keys.a && harvestNode(p,rock,bag,'ore',1,range,20)) sound('coin')
  if (keys.pressC && fortify(p,camp,bag,{ore:2},5,range)) sound('power')
  for (let foe of foes) {
    if (dayPhase(600)==='night' && strike(foe,camp,1,range,30)) sound('hit')
    if (strike(camp,foe,1,range,10)) sound('shot')
  }
  return camp.hp
}`},
  {id:'turns',name:'Turn strategy',use:"if(i.pressA) playTurn(s.turn, s.picks, 0, 3)",
    source:`function playTurn(turn, picks, player, cell) {
  // Init s.turn={seat:0}; s.picks=Array(9).fill(0)
  if (picks[cell] !== 0 || !advanceTurn(turn, player, 2, 1)) return false
  picks[cell] = player + 1
  return true
}`},
  {id:'market',name:'Trading',use:"if (i.pressA && buyPlank(s.bag, s.shop)) sound('coin')",
    source:`function buyPlank(bag, shop) {
  // Init s.bag = {gold:4}; s.shop = {wood:2}
  if (!trade(bag, shop, {gold:2}, {wood:1})) return false
  emitEvent('stock', resource(shop, 'wood'))
  return true
}`},
  {id:'builder',name:'Building',use:"if (i.pressB) buildOutpost(s.rows, 1, 1, s.bag, s.flags)",
    source:`function buildOutpost(rows, col, row, bag, flags) {
  // Init s.rows = ['...', '...', '...']; s.bag = {wood:1}; s.flags = {}
  if (!placeTile(rows, col, row, '#', bag, {wood:1})) return false
  if (completeQuest(flags, 'firstWall', bag, {}, {gold:1})) sound('power')
  emitEvent('mapChanged', true)
  return true
}`},
  {id:'conversation',name:'Dialogue',use:"askScout(s.talk, i)",
    source:`function askScout(talk, keys) {
  // Init s.talk = {line:0}. Draw text(s.talk.text || 'Talk to scout', 30, 60, 18, 'white')
  const lines = [['A: Take the pass   B: Leave', 1, -1], ['A: Close  •  Head north', -1]]
  if (keys.pressA || keys.pressB) dialogueChoice(talk, lines, keys.pressA ? 0 : 1)
  if (talk.line === 1) talk.hasPass = true
  talk.text = dialogueText(talk, lines)
  return talk.line
}`},
  {id:'exposure',name:'Survival',use:"s.sky = braveWeather(s.hero, s.bag, i.pressC)",
    source:`function braveWeather(hero, bag, eat) {
  // Init s.hero = {hp:10, hunger:3}; s.bag = {food:2}
  const sky = weatherAt(0, 300, ['sun', 'snow', 'fog'])
  if (eat && hero.hunger < 5 && exchange(bag, {food:1}, {})) hero.hunger++
  survivalTick(hero, 90, sky === 'snow' ? 2 : 1)
  if (hero.hp <= 0) lose()
  return sky
}`},
  {id:'scenes',name:'Progression',use:'s.level = nextStage(s.level, 3)',
    source:`function nextStage(level, total) {
  if (level >= total) { win(); return level }
  sound('power')
  return level + 1
}`},
  {id:'meters',name:'HUD',use:"showMeter(24, 28, s.hp, 100, '#daff45')",
    source:`function showMeter(x, y, value, maximum, color) {
  const fill = clamp(value / max(1, maximum), 0, 1)
  rect(x, y, 184, 16, '#101729', 8)
  if (fill > 0) rect(x + 2, y + 2, 180 * fill, 12, color, 6)
}`},
  {id:'audio_pack',name:'Soundtrack',use:"scoreTide(s.danger, i.pressA)",
    source:`function scoreTide(danger, boost) {
  const pressure = clamp(danger, 0, 1)
  music(pressure > .7 ? 'battle' : pressure > .3 ? 'drive' : 'calm', pressure)
  if (boost) sound('spark')
}`},
  {id:'texture_pack',name:'Textures',use:"tileHarbor(80, 400, 6, '#375474')",
    source:`function tileHarbor(x, y, count, color) {
  for (let k = 0; k < min(16, count); k++) {
    const left = x + k * 48
    rect(left, y, 47, 32, color, 4)
    rect(left, y, 47, 4, '#75d7cd', 2)
    line(left + 6, y + 26, left + 41, y + 8, '#192940', 3)
    circle(left + 8, y + 10, 2, '#fcedbc')
    circle(left + 39, y + 24, 2, '#fcedbc')
  }
}`},
  {id:'animation_pack',name:'Animation',use:"signalFlare(480, 270, stageTime() % 2)",
    source:`function signalFlare(x, y, age) {
  const lift = timeline(age, [[0, 0], [.55, 86], [1.2, 80], [2, 0]])
  circle(x, y - lift, 18 + 2 * sin(8 * age), '#143557')
  sprite('star', x, y - lift, 26, '#ffdf87', age * PI)
  burst(x, y - 86, age - .55, '#7bf5dd', 48, 10)
}`},
]
