import {matchLimits} from './spec'
import type {RuleName} from './types'

export type MatchName=keyof typeof matchLimits
/** What a creator reads for every match rule, in the editor and in the answer to a change. */
export const ruleNames:Record<MatchName|RuleName,string>={
  towersPerLane:'Towers on each lane',towerHp:'Tower HP',towerArmor:'Tower armor',towerPower:'Tower damage (%)',
  towerSpeed:'Tower attack speed (%)',towerRange:'Tower range',backdoor:'Hero damage without soldiers nearby (%)',coreHp:'Core HP',
  coreArmor:'Core armor',coreDamage:'Core damage',creeps:'Units per wave',waveSeconds:'Wave interval (s)',creepHp:'Soldier health (%)',
  creepDamage:'Soldier damage (%)',creepArmor:'Soldier armor',creepSpeed:'Soldier speed',rangedCreeps:'Shooters in every four',
  creepGrowth:'Growth during the match (%)',siegePower:'Siege strength (%)',neutralPower:'Neutral power (%)',
  neutralRespawn:'Camp returns after (s)',campGold:'Gold for a camp',bossHp:'Boss health (%)',bossDamage:'Boss damage (%)',
  bossSpawn:'Boss arrives after (s)',bossRespawn:'Boss returns after (s)',bossGold:'Gold for the boss',bossShield:'Shield for the winners',
  startingGold:'Starting gold',goldRate:'Gold (%)',passiveGold:'Gold every second',creepGold:'Gold for a soldier',killGold:'Gold for a hero',
  towerGold:'Gold for a tower',deathGold:'Gold lost when defeated',sellBack:'Selling returns (%)',xpRate:'Experience (%)',
  maxLevel:'Highest level',ultimateLevel:'Fourth ability opens at level',respawnSeconds:'Base respawn (s)',
  respawnPerLevel:'More respawn for each level (s)',critPower:'Critical hit damage (%)',spellPierce:'Armor ignored by abilities (%)',
  itemCooldown:'Item cooldown (s)',minutes:'Match limit (min)',
}
