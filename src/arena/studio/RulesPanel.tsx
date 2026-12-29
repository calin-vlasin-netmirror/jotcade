import {ruleLimits,rule,type ArenaSpec,type RuleName} from '../types'
import {defaultArena,matchLimits} from '../spec'
import {Group,NumberField,TextField} from './controls'

type MatchName=keyof typeof matchLimits
type Row=readonly [RuleName|MatchName,string]
const groups:readonly {title:string;about:string;rows:readonly Row[]}[]=[
  {title:'Towers and cores',about:'Outer towers fall first. A side opens the enemy core by destroying every tower of one lane.',rows:[
    ['towersPerLane','Towers on each lane'],['towerHp','Tower HP'],['towerArmor','Tower armor'],['towerPower','Tower damage (%)'],['towerSpeed','Tower attack speed (%)'],
    ['towerRange','Tower range'],['backdoor','Hero damage without soldiers nearby (%)'],['coreHp','Core HP'],['coreArmor','Core armor'],['coreDamage','Core damage']]},
  {title:'Soldiers',about:'Waves grow stronger during the match. Siege soldiers join near the end.',rows:[
    ['creeps','Units per wave'],['waveSeconds','Wave interval (s)'],['creepHp','Soldier health (%)'],['creepDamage','Soldier damage (%)'],['creepArmor','Soldier armor'],
    ['creepSpeed','Soldier speed'],['rangedCreeps','Shooters in every four'],['creepGrowth','Growth during the match (%)'],['siegePower','Siege strength (%)']]},
  {title:'Camps and boss',about:'The boss needs Neutral boss switched on in Art direction.',rows:[
    ['neutralPower','Neutral power (%)'],['neutralRespawn','Camp returns after (s)'],['campGold','Gold for a camp'],['bossHp','Boss health (%)'],['bossDamage','Boss damage (%)'],
    ['bossSpawn','Boss arrives after (s)'],['bossRespawn','Boss returns after (s)'],['bossGold','Gold for the boss'],['bossShield','Shield for the winners']]},
  {title:'Gold',about:'The gold rate multiplies every reward.',rows:[
    ['startingGold','Starting gold'],['goldRate','Gold (%)'],['passiveGold','Gold every second'],['creepGold','Gold for a soldier'],['killGold','Gold for a hero'],
    ['towerGold','Gold for a tower'],['deathGold','Gold lost when defeated'],['sellBack','Selling returns (%)']]},
  {title:'Levels and fights',about:'Armor 100 halves the damage a hero takes.',rows:[
    ['xpRate','Experience (%)'],['maxLevel','Highest level'],['ultimateLevel','Fourth ability opens at level'],['respawnSeconds','Base respawn (s)'],
    ['respawnPerLevel','More respawn for each level (s)'],['critPower','Critical hit damage (%)'],['spellPierce','Armor ignored by abilities (%)'],['itemCooldown','Item cooldown (s)']]},
]
const usualMatch=defaultArena()
const isRule=(key:RuleName|MatchName):key is RuleName=>key in ruleLimits

export function RulesPanel({spec,edit}:{spec:ArenaSpec;edit:(s:ArenaSpec)=>void}){
  const usual=(key:RuleName|MatchName)=>isRule(key)?ruleLimits[key][0]:usualMatch[key]
  const current=(key:RuleName|MatchName)=>isRule(key)?rule(spec,key):spec[key]
  function set(changes:Partial<Record<RuleName|MatchName,number>>){
    const next={...spec},rules={...spec.rules}
    for(const [key,value] of Object.entries(changes) as [RuleName|MatchName,number][]){
      if(!isRule(key))next[key]=value
      else if(value===usual(key))delete rules[key]
      else rules[key]=value
    }
    if(Object.keys(rules).length)next.rules=rules
    else delete next.rules
    edit(next)
  }
  function rename(which:'blue'|'red'|'boss',name:string){
    const names={...spec.names,[which]:name}
    if(!name)delete names[which]
    const next={...spec,names}
    if(!Object.keys(names).length)delete (next as ArenaSpec).names
    edit(next)
  }
  return <div className="rd-stack">
    <p>Change any number and press Enter. The lime mark shows what differs from an ordinary match.</p>
    {groups.map(({title,about,rows},i)=>{
      const own=rows.filter(([key])=>current(key)!==usual(key))
      return <Group key={title} title={title} open={!i||own.length>0} changed={own.length}
        reset={()=>set(Object.fromEntries(own.map(([key])=>[key,usual(key)])))}>
        <p>{about}</p>
        <div className="rd-grid">{rows.map(([key,label])=><NumberField key={key} label={label} value={current(key)} usual={usual(key)}
          range={isRule(key)?[ruleLimits[key][1],ruleLimits[key][2]]:matchLimits[key]} change={value=>set({[key]:value})}/>)}</div>
      </Group>
    })}
    <Group title="Names" changed={Object.keys(spec.names??{}).length} open={!!spec.names}>
      <p>Shown on the score, in messages and in the results. Leave a field empty for the usual name.</p>
      <div className="rd-grid">
        <TextField label="Blue side" value={spec.names?.blue??''} max={18} empty change={name=>rename('blue',name)}/>
        <TextField label="Red side" value={spec.names?.red??''} max={18} empty change={name=>rename('red',name)}/>
        <TextField label="Boss" value={spec.names?.boss??''} max={18} empty change={name=>rename('boss',name)}/>
      </div>
    </Group>
  </div>
}
