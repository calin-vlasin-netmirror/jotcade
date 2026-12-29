import {ownModule,ruleLine} from '../kit'
import {effects,events,triggers,type PlatformSpec} from './types'

const results:Record<typeof effects[number],string>={
  shield:'guard(150);',fast:'rush(130);',slow:'slowFoes(160);',pulse:'pulse(5);',points:'gain(60,s.p.x,s.p.y-1);',time:'moreTime(15);',spring:'hop(0.7);',heal:'heal(1);',magnet:'magnet(240);',
  bridge:'bridge(s.p.x+s.p.face*3.2,s.p.y,4,210);',
}
export const twistModule=(spec:PlatformSpec)=>ownModule(spec.twist,events,results)
/** What a game's own code can use. The same text guides the model and a person. */
export const twistApi=[
  'Places are units: x to the right, y DOWN, a body stands with its feet at y and is about 1.2 high, a jump is 3 high and 4 wide, the view is 24 wide and 13 high around s.cx, s.cy.',
  'State: s.p the player {x,y,vx,vy,face 1 or -1,on 1 on the ground,safe,ward,fast,dash}, s.foes [{n,x,y,face,off}] (off 1 is beaten, s.kinds[f.n].kind), s.prizes [{x,y,on}], s.solids [{k:0 block|1 ledge|2 crumbling|3 moving|4 bridge,x,y,w,h,off}] (x is the left edge, y the top), s.traps [{k:"spikes"|"saw"|"spring",x,y}], s.door {x,y,open}, s.level from 0, s.got collected in this level, s.hp hearts, s.left ticks left, s.fuel 0 to 1 of the action on E, s.clock (ticks, 30 per second).',
  'Memory: only t (also s.tw). Set every field in init. t.fill from 0 to 1 is the meter. s.push is 1 in the tick when the player presses Q or taps the meter, use it for a button.',
  'Actions: guard(ticks) shield, rush(ticks) faster, hop(0.5 to 0.8) up, bridge(x,y,w,ticks) a platform for a while, slowFoes(ticks), pulse(range) beats enemies nearby, beat(f) one enemy, magnet(ticks), heal(1), harm(1) a hit, moreTime(seconds), gain(points,x,y), note(text,color), spark(1,x,y,range,color,16) ring, spark(0,x,y,range,color,18) burst, sound("coin"|"power"|"boom"|"glass"|"heal"|"alarm"|"jump"|"spark"), luck() 0 to 1, dice(n) 0 to n-1.',
  'draw may only use disc(x,y,range,color), ring(x,y,range,color), orb(x,y,radius,color), beam(x1,y1,x2,y2,color,width) and tag(text,x,y,size,color), all in units, and must not change anything. Colours: s.look.accent, s.look.good, s.look.danger, s.look.ink or "#rrggbb". Loops need a fixed small limit. No recursion, no while, no text functions except + and .length.',
]
const say:Record<string,[string,string]>={
  en:['Every # jumps|Every # things you collect|Every # enemies beaten|After # hits|Every # checkpoints|Every # seconds|Press Q every # s','a shield|you run faster|enemies slow down|enemies near you fall|extra points|extra time|a high jump|extra help|a magnet for treasures|a bridge ahead of you'],
  ro:['La fiecare # sărituri|La fiecare # lucruri adunate|La fiecare # inamici învinși|După # lovituri|La fiecare # steaguri|La fiecare # secunde|Apasă Q la fiecare # s','un scut|alergi mai repede|inamicii încetinesc|inamicii din jur cad|puncte în plus|timp în plus|o săritură înaltă|ajutor în plus|un magnet pentru comori|un pod în fața ta'],
  es:['Cada # saltos|Cada # cosas recogidas|Cada # enemigos vencidos|Tras # golpes|Cada # banderas|Cada # segundos|Pulsa Q cada # s','un escudo|corres más rápido|los enemigos van lentos|caen los enemigos cercanos|puntos extra|tiempo extra|un gran salto|ayuda extra|un imán de tesoros|un puente delante de ti'],
  fr:['Tous les # sauts|Tous les # objets|Tous les # ennemis battus|Après # chocs|Tous les # drapeaux|Toutes les # secondes|Appuie sur Q toutes les # s','un bouclier|tu cours plus vite|les ennemis ralentissent|les ennemis proches tombent|des points en plus|du temps en plus|un grand saut|une aide en plus|un aimant à trésors|un pont devant toi'],
  de:['Alle # Sprünge|Alle # Fundstücke|Alle # besiegten Gegner|Nach # Treffern|Alle # Flaggen|Alle # Sekunden|Drücke alle # s Q','ein Schild|du läufst schneller|Gegner werden langsam|Gegner in der Nähe fallen|Extrapunkte|Extrazeit|ein hoher Sprung|extra Hilfe|ein Magnet für Schätze|eine Brücke vor dir'],
}
export const ruleHint=(spec:PlatformSpec)=>ruleLine(spec.twist,spec.locale,triggers,effects,say)
