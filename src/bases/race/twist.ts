import {ownModule,ruleLine} from '../kit'
import {effects,events,triggers,type RaceSpec} from './types'

const results:Record<typeof effects[number],string>={
  turbo:'turbo(60);',shield:'guard(150);',slow:'slowRivals(120);pulse(9);',pulse:'pulse(20);',points:'gain(60,s.p.x,s.p.y);',time:'moreTime(4);',jump:'hop(26);',heal:'heal(1);',
}
export const twistModule=(spec:RaceSpec)=>ownModule(spec.twist,events,results)
/** What a game's own code can use. The same text guides the model and a person. */
export const twistApi=[
  'State: s.p the player {x,y,a angle,v speed (s.top is normal top speed),o side of the road from -s.wide/2 to s.wide/2,d way along the track,run whole way,boost,ward,air,slick,spin}, s.rivals [{x,y,d,o,run,v,spin,slow,boost}], s.cars traffic [{x,y,d,o,off}], s.things [{k:"boost"|"slick"|"ramp"|"block"|"prize"|"box",d,o,x,y,on}] (on above 0 means gone for that many ticks), s.long length of the track, s.lap, s.laps, s.got things collected, s.count wanted, s.hp hearts, s.left ticks left, s.fuel 0 to 1 of the Space power, s.clock (ticks, 30 per second).',
  'Places are world units: the road is 8 to 14 wide, a vehicle is 3 long. spot(d,o) gives {x,y,a} for a place on the track, apart(d1-d2) the signed distance along it, turnTo(a,b) the angle between two directions.',
  'Memory: only t (also s.tw). Set every field in init. t.fill from 0 to 1 is the meter. s.push is 1 in the tick when the player presses E or taps the meter, use it for a button.',
  'Actions: turbo(ticks), guard(ticks) shield, hop(ticks) jump, harm(1) a hit, heal(1), moreTime(seconds), pulse(range) rivals nearby spin out, spin(rival,ticks), slowRivals(ticks), gain(points,x,y), note(text,color), spark(1,x,y,range,color,16) ring, spark(0,x,y,range,color,18) burst, sound("coin"|"power"|"boom"|"glass"|"heal"|"alarm"|"jump"|"spark"), luck() 0 to 1, dice(n) 0 to n-1.',
  'draw may only use disc(x,y,range,color), ring(x,y,range,color), orb(x,y,radius,color,lift), beam(x1,y1,x2,y2,color,width) and tag(text,x,y,size,color), all in world units, and must not change anything. Colours: s.look.accent, s.look.good, s.look.danger, s.look.ink or "#rrggbb". Loops need a fixed small limit. No recursion, no while, no text functions except + and .length.',
]
/** What a second step may know about a cup. */
export const cupApi=[
  'This game is a cup, and the base already runs all of it: s.round is the present race from 0, s.names the names of the tracks, s.total and s.sums the points of the player and of each rival, s.table the standings after a race, s.shop the garage with {name,part,got}, s.money the money. The next race replaces s.p, s.rivals, s.cars and s.things, and t stays. Compare s.round with a field of t in step to notice a new race. Never write another garage, table or track.',
]
const say:Record<string,[string,string]>={
  en:['Every # laps|Every # things you collect|Every # overtakes|After # hits|Every # jumps|Every # seconds|Press E every # s','a long turbo|a shield|rivals slow down|everyone near you spins out|extra points|extra time|a big jump|extra help'],
  ro:['La fiecare # ture|La fiecare # lucruri adunate|La fiecare # depășiri|După # lovituri|La fiecare # sărituri|La fiecare # secunde|Apasă E la fiecare # s','un turbo lung|un scut|adversarii încetinesc|cei din jur derapează|puncte în plus|timp în plus|o săritură mare|ajutor în plus'],
  es:['Cada # vueltas|Cada # cosas recogidas|Cada # adelantamientos|Tras # golpes|Cada # saltos|Cada # segundos|Pulsa E cada # s','un turbo largo|un escudo|los rivales van lentos|los cercanos derrapan|puntos extra|tiempo extra|un gran salto|ayuda extra'],
  fr:['Tous les # tours|Tous les # objets|Tous les # dépassements|Après # chocs|Tous les # sauts|Toutes les # secondes|Appuie sur E toutes les # s','un long turbo|un bouclier|les rivaux ralentissent|les voisins dérapent|des points en plus|du temps en plus|un grand saut|une aide en plus'],
  de:['Alle # Runden|Alle # Fundstücke|Alle # Überholungen|Nach # Treffern|Alle # Sprünge|Alle # Sekunden|Drücke alle # s E','ein langer Turbo|ein Schild|Gegner werden langsam|alle in der Nähe drehen sich|Extrapunkte|Extrazeit|ein großer Sprung|extra Hilfe'],
}
export const ruleHint=(spec:RaceSpec)=>ruleLine(spec.twist,spec.locale,triggers,effects,say)
