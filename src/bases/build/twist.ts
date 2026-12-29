import {amount} from '../amounts'
import {quote} from '../common'
import {fights} from './engine'
import type {BuildSpec,Effect,Trigger} from './types'

const indent=(lines:string[])=>lines.map(line=>'  '+line).join('\n')
const results=(spec:BuildSpec):Record<Effect,string>=>({
  money:'earn(30,atX(s.core),atY(s.core));',goods:`gain(${spec.goods.length-1},${spec.goods.length>1?3:20},atX(s.core),atY(s.core));`,
  slow:'slowAll(150);',freeze:'freezeAll(60);',blast:"hurtAll(30);s.shake=8;sound('boom');",repair:'repair(1);',boost:'haste(180);',
  bounty:'s.bounty=240;',discount:'s.sale=240;',
})
/** Effects that need enemies do something useful in a peaceful game too. */
export const fair=(spec:BuildSpec,effect:Effect):Effect=>fights(spec)?effect:({slow:'boost',freeze:'boost',blast:'money',repair:'money',bounty:'money'} as Partial<Record<Effect,Effect>>)[effect]??effect
/** The mechanic that belongs to one game only, or its simple rule when the code does not run. */
export function twistModule(spec:BuildSpec){
  const {name,hint,rule,code}=spec.twist,{on,every}=rule
  const head='// '+(name+'. '+hint).replace(/[\r\n]+/g,' ')+'\n// s.tw is its own memory. s.tw.fill (0 to 1) shows on the meter.\n'
  const part=(id:string,lines:string[])=>`function own${id}(){\n  let t=s.tw;\n${indent(lines)}\n}`
  if(code)return head+[`function ownInit(){\n  s.tw={fill:0,n:0,on:0};\n  let t=s.tw;\n${indent(code.init)}\n}`,
    part('Step',code.step),part('Kill',code.kill),part('Leak',code.leak),part('Build',code.build),part('Wave',code.wave),part('Make',code.make),part('Draw',code.draw)].join('\n')
  const timed=on==='time'||on==='button',ticks=every*30
  return head+`function ownInit(){
  s.tw={fill:0,n:0,on:0};
}
function ownStep(){
  let t=s.tw,go=0;
  ${timed?`if(t.n<${ticks})t.n++;\n  t.fill=t.n/${ticks};\n  if(t.n>=${ticks}${on==='button'?'&&s.push':''}){t.n=0;go=1;}`:
    `t.fill=min(1,t.n/${every});\n  if(t.n>=${every}){t.n-=${every};go=1;}`}
  if(go){
    note(${quote(name)});
    ${results(spec)[fair(spec,rule.effect)]}
    sound('power');
  }
}
${(['Kill','Leak','Build','Wave','Make'] as const).map(id=>`function own${id}(){${on===id.toLowerCase()?'\n  s.tw.n++;\n':''}}`).join('\n')}
function ownDraw(){}`
}
/** What a game's own code can use. The same text guides the model and a person. */
export const twistApi=[
  'State: s.built [{x,y,c,k,l,near}] buildings (k its place in the list of buildings, l level 1 to 3), s.foes [{x,y,hp,max,boss,slow,ice}] enemies, s.have[g] stock of good g (0 is the money), s.life core points, s.wave, s.waves, s.break (ticks to the next wave), s.folk residents, s.core (field number), s.count buildings placed, s.kills, s.lastX and s.lastY where the last enemy fell, s.clock (ticks, 30 per second), i.tap, s.px and s.py where the pointer is on the map.',
  'Places are in fields: the map is 15 wide and 9 high, x and y are numbers like 7.5. atX(c) and atY(c) give the middle of field c, cellAt(x,y) the field or -1.',
  'Memory: only t (also s.tw). Set every field in init. t.fill from 0 to 1 is the meter. s.push is 1 in the tick when the player taps the meter, use it for a button.',
  'Actions: earn(n,x,y), gain(good,n,x,y), hit(enemy,damage), blast(x,y,range,damage,color), hurtAll(damage), slowAll(ticks), freezeAll(ticks), repair(n), haste(ticks) speeds up all buildings, s.bounty=ticks doubles the pay for enemies, s.sale=ticks lowers prices, note(text,color), spark(1,x,y,range,color,16) ring, spark(0,x,y,range,color,18) burst, sound("coin"|"power"|"boom"|"zap"|"heal"|"alarm"|"glass"), luck() 0 to 1, dice(n). blast, hit and hurtAll exist only in games with enemies.',
  'draw may only use disc(x,y,range,color), ring(x,y,range,color), beam(x1,y1,x2,y2,color,width) and tag(text,x,y,size,color), all in fields, and must not change anything. Colours: s.look.accent, s.look.good, s.look.danger, s.look.ink or "#rrggbb". Loops need a fixed small limit. No recursion, no while, no text functions except + and .length.',
]
const say:Record<string,{on:Record<Trigger,string>;effect:Record<Effect,string>}>={
  en:{on:{kill:'Every # defeated enemies',leak:'After # hits on the core',build:'Every # new buildings',upgrade:'Every # upgrades',wave:'Every # waves',make:'Every # deliveries',time:'Every # seconds',button:'Tap the meter every # s'},
    effect:{money:'extra money',goods:'extra goods',slow:'enemies slow down',freeze:'enemies freeze',blast:'all enemies are hit',repair:'the core heals',boost:'all buildings speed up',bounty:'double pay for a while',discount:'lower prices for a while'}},
  ro:{on:{kill:'La fiecare # inamici învinși',leak:'După # lovituri în bază',build:'La fiecare # clădiri noi',upgrade:'La fiecare # îmbunătățiri',wave:'La fiecare # valuri',make:'La fiecare # livrări',time:'La fiecare # secunde',button:'Atinge indicatorul la # s'},
    effect:{money:'bani în plus',goods:'marfă în plus',slow:'inamicii încetinesc',freeze:'inamicii îngheață',blast:'toți inamicii sunt loviți',repair:'baza se repară',boost:'clădirile lucrează mai repede',bounty:'plată dublă un timp',discount:'prețuri mai mici un timp'}},
  es:{on:{kill:'Cada # enemigos vencidos',leak:'Tras # golpes a la base',build:'Cada # edificios nuevos',upgrade:'Cada # mejoras',wave:'Cada # oleadas',make:'Cada # entregas',time:'Cada # segundos',button:'Toca el medidor cada # s'},
    effect:{money:'dinero extra',goods:'bienes extra',slow:'los enemigos van lentos',freeze:'los enemigos se congelan',blast:'todos los enemigos reciben daño',repair:'la base se repara',boost:'los edificios se aceleran',bounty:'paga doble un rato',discount:'precios bajos un rato'}},
  fr:{on:{kill:'Tous les # ennemis vaincus',leak:'Après # coups sur la base',build:'Tous les # bâtiments',upgrade:'Toutes les # améliorations',wave:'Toutes les # vagues',make:'Toutes les # livraisons',time:'Toutes les # secondes',button:'Touche la jauge toutes les # s'},
    effect:{money:'de l’argent en plus',goods:'des biens en plus',slow:'les ennemis ralentissent',freeze:'les ennemis gèlent',blast:'tous les ennemis sont touchés',repair:'la base est réparée',boost:'les bâtiments accélèrent',bounty:'paie double un moment',discount:'prix réduits un moment'}},
  de:{on:{kill:'Alle # besiegten Gegner',leak:'Nach # Treffern auf die Basis',build:'Alle # neuen Gebäude',upgrade:'Alle # Verbesserungen',wave:'Alle # Wellen',make:'Alle # Lieferungen',time:'Alle # Sekunden',button:'Tippe alle # s auf die Anzeige'},
    effect:{money:'extra Geld',goods:'extra Waren',slow:'Gegner werden langsam',freeze:'Gegner frieren ein',blast:'alle Gegner werden getroffen',repair:'die Basis heilt',boost:'Gebäude arbeiten schneller',bounty:'eine Weile doppelter Lohn',discount:'eine Weile kleinere Preise'}},
}
export function ruleHint(spec:BuildSpec){
  const {locale,twist:{rule:{on,every,effect}}}=spec,text=say[locale]??say.en
  return amount(text.on[on],every)+': '+text.effect[fair(spec,effect)]+'.'
}
