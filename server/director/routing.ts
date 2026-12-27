import {nativeSuggestion,needsRunnerScripts,type DedicatedEngine} from '../../src/director/engines'

// A route suggestion is a tie-breaker for the planner, never permission to
// replace a brief with a template. Unrecognized languages still get the same
// semantic choice. Exclude incompatible settings *before* asking the planner.
const negative=/\b(?:without|no|not|never|fara|nu)\b/
const incompatible=/\b(?:sandbox|endless|infinit\w*|open.world|vr|puzzle|custom controls|turn.based|pe ture|crafting|tower defen[cs]e|platformer|deck.builder|dialogue|dialoguri|racing|racer|vehicles?|vehicul\w*)\b/
const overhead=/\b(?:top.down|overhead|isometric|de sus|izometric\w*)\b/
const firstPerson=/\b(?:first.person|persoana (?:intai|i|1)|fps|maze|labirint\w*)\b/
const sideView=/\b(?:side.view|side.scroll\w*|din lateral)\b/

// Only strip exclusions that the respective engine can actually honor.
// Keep the full text, including these exclusions, in the provider request.
function exclusions(text:string,supported:RegExp){
  return negative.test(text.replace(supported,' '))
}

function runner(t:string){
  if(/\b(?:3[ -]?d|moba|multi.?player|co.?op|shop|magazin|invent\w*|power.ups?|triple.jump|salt triplu|saritura tripla|slide|duck|glide|shoot\w*|fly|zbor\w*|dash|checkpoints?|levels|niveluri|nivele)\b/.test(t)||
    firstPerson.test(t)||overhead.test(t)||needsRunnerScripts(t)||
    exclusions(t,/\b(?:no|without|fara|nu vreau)\s+(?:any\s+)?(?:enemies|inamici|dusmani|wolves|lupi|pursuers?|urmaritori|weapons?|arme|combat|lane[- ](?:changes?|switching)|schimbari de banda|double jump|saritura dubla)\b/g))return false
  const times=t.matchAll(/\b(\d+(?:[.,]\d+)?)[ -]*(?:de )?(s|sec|seconds?|secund[ea]|min|minutes?|minut)\b/g)
  for(const [,amount,unit] of times)
    if(![30,45,60,90,120].includes(Number(amount.replace(',','.'))*(unit.startsWith('min')?60:1)))return false
  for(const [,amount] of t.matchAll(/\b(\d+)[ -]+(?:de )?(?:points?|puncte) (?:per|pe|pentru fiecare) (?:coin|moneda)\b/g))
    if(![5,10,15,20].includes(+amount))return false
  return !/\b(?:[3-9]|\d{2,})[ -]+(?:jumps?|sarituri|salturi)\b/.test(t)
}

function arena(t:string){
  if(firstPerson.test(t)||sideView.test(t)||
    exclusions(t,/\b(?:no|without|fara|nu vreau)\s+(?:(?:a|un|neutral|neutru) )?(?:boss|fog(?: of war)?|ceata|wildlife|bridges|poduri)\b/g))return false
  for(const [,left,right] of t.matchAll(/\b(\d+)\s*(?:vs?\.?|contra|versus)\s*(\d+)\b/g))
    if(+left!==+right||+left<1||+left>5)return false
  for(const [,count] of t.matchAll(/\b(\d+)[ -]+(?:lanes?|lane-uri|culoare|alei|benzi)\b/g))
    if(+count<1||+count>3)return false
  for(const [,minutes] of t.matchAll(/\b(\d+)[ -]*(?:de )?(?:min|minutes?|minut)\b/g))
    if(+minutes<5||+minutes>45)return false
  return !/\b(?:knockback|push(?:es)? (?:back )?enemies|imping\w* inamic\w*|capture the flag|deathmatch)\b/.test(t)
}

function fps(t:string){
  if(overhead.test(t)||sideView.test(t)||
    exclusions(t,/\b(?:no|without|fara|nu vreau)\s+(?:any )?(?:guards?|enemies|gardieni|paznici|inamici|garzi|patrols?|patrule)\b/g)||
    /\b(?:moba|third.person|persoana a treia|multi.?player|co.?op|boss|levels|nivele|niveluri|health|viata|medkits?|truse|documents?|documente\w*|weapons|arme|mitralier\w*|machine.?gun|shotguns?|grenades?|grenade|drones?|sniper|portals?|portaluri|switches|consoles?|rooms?|camere|quests?|jump\w*|stealth)\b/.test(t))return false
  for(const [,width,height] of t.matchAll(/\b(\d+)\s*[x×]\s*(\d+)\b/g))
    if(+width!==+height||+width<11||+width>25||+width%2===0)return false
  for(const [,count,kind] of t.matchAll(/\b(\d+)[ -]+(?:de )?(keys?|key[ -]?cards?|doors?|chei|usi|cartele|guards?|enemies|gardieni|paznici|inamici|garzi|rounds?|bullets?|gloante|cartuse)\b/g)){
    const [min,max]=/^(?:keys?|key[ -]?cards?|doors?|chei|usi|cartele)$/.test(kind)?[1,3]:
      /^(?:rounds?|bullets?|gloante|cartuse)$/.test(kind)?[12,96]:[0,8]
    if(+count<min||+count>max)return false
  }
  return true
}

export function nativeOptions(normalized:string){
  // In “15 × 15 FPS maze” the second 15 is a side length, not a frame rate.
  const t=normalized.replace(/(?<![x×] ?)\b\d+\s*fps\b/g,'')
  const engines:DedicatedEngine[]=[]
  if(!incompatible.test(t)){
    if(!/\b2[ -]?d\b/.test(t)){
      if(arena(t))engines.push('arena')
      if(fps(t))engines.push('fps')
    }
    if(runner(t))engines.push('runner')
  }
  const hint=nativeSuggestion(t)??(
    /\b(?:heroes|eroi\w*)\b/.test(t)&&/\b(?:core|baza advers\w*|nucleu\w*)\b/.test(t)?'arena':
    /\b(?:key[ -]?cards?|cartele\w*)\b/.test(t)&&/\b(?:exit|escape|iesire\w*|evad\w*)\b/.test(t)?'fps':
    /\b(?:roof(?:top)?s?|acoperis\w*)\b/.test(t)&&/\b(?:fox|vulpe\w*|coins?|monede\w*)\b/.test(t)?'runner':
    undefined)
  return {engines,suggested:hint&&engines.includes(hint)?hint:undefined}
}
