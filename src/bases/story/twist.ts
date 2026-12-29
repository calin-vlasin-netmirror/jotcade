import {ownModule,ruleLine} from '../kit'
import {effects,events,triggers,type StorySpec} from './types'

const results:Record<typeof effects[number],string>={
  shield:'shield(180);',fast:'rush(210);',slow:'slowFoes(210);',pulse:'pulse(4);',points:'gain(80,s.p.x,s.p.y-1);',heal:'heal(1);',magnet:'magnet(300);',power:'might(240);',
}
export const twistModule=(spec:StorySpec)=>ownModule(spec.twist,events,results)
/** What a game's own code can use. The same text guides the model and a person. */
export const twistApi=[
  'Places are units: x to the right, y DOWN, a person is about 1.3 high, the view is 24 wide and 13 high around s.cx, s.cy, the field of a place is s.at.w by s.at.h.',
  'State: s.p the hero {x,y,vx,vy,ang where it looks,hp,max,safe,guard,fast,might ticks left}, s.here the number of the place, s.at.folk [[person,x,y]], s.at.things [[item,x,y,t]] (t 0 lies there), s.at.wells [[item,x,y,hits,left]], s.foes [{n kind or -1 the boss,x,y,hp,max,r}], s.people [{n name}], s.items [{n name}], s.bag [how many of every item, by number], s.met [1 when talked to, by person], s.quests [{n title,who,main,need}], s.q [0 not yet, 1 running, 2 done, by quest], s.done main quests done, s.by the person who is near or -1, s.wrong wrong answers, s.falls how often the hero fainted, s.ticks and s.clock (30 per second).',
  'Memory: only t (also s.tw). Set every field in init. t.fill from 0 to 1 is the meter. s.push is 1 in the tick when the player presses Q or taps the meter, use it for a button.',
  'Actions: give(item,n) adds or with a negative n takes things, say(person,[["one line","a second line"]],-1) opens a talk (at most 3 lines of 60 characters on a page), shield(ticks), rush(ticks) faster, might(ticks) double strength, slowFoes(ticks), magnet(ticks), pulse(range) hurts enemies nearby, wound(f,n,0.3), heal(n), harm(1) a hit, gain(points,x,y), note(text,color), spark(1,x,y,range,color,16) ring, spark(0,x,y,range,color,18) burst, spark(2,x,y,text,color,28), sound("coin"|"power"|"boom"|"glass"|"heal"|"alarm"|"click"|"spark"), luck() 0 to 1, dice(n) 0 to n-1. Conversations and the bag stop the world, own code does not run then. Never change s.q, s.done, s.talk or s.menu directly.',
  'draw may only use disc(x,y,range,color), ring(x,y,range,color), orb(x,y,radius,color), beam(x1,y1,x2,y2,color,width) and tag(text,x,y,size,color), all in units, and must not change anything. Colours: s.look.accent, s.look.good, s.look.danger, s.look.ink or "#rrggbb". Loops need a fixed small limit. No recursion, no while, no text functions except + and .length.',
]
const say:Record<string,[string,string]>={
  en:['Every # talks|Every # things you find|Every # enemies beaten|After # hits|After # quests|Every # places you enter|Every # things you make|Every # seconds|Press Q every # s','a shield|you run faster|enemies slow down|enemies near you are hurt|extra points|a heart back|things come to you|double strength'],
  ro:['La fiecare # discuții|La fiecare # lucruri găsite|La fiecare # inamici învinși|După # lovituri|După # misiuni|La fiecare # locuri în care intri|La fiecare # lucruri făcute|La fiecare # secunde|Apasă Q la fiecare # s','un scut|alergi mai repede|inamicii încetinesc|inamicii din jur sunt răniți|puncte în plus|o inimă înapoi|lucrurile vin la tine|putere dublă'],
  es:['Cada # charlas|Cada # cosas halladas|Cada # enemigos vencidos|Tras # golpes|Tras # misiones|Cada # lugares|Cada # cosas hechas|Cada # segundos|Pulsa Q cada # s','un escudo|corres más rápido|los enemigos van lentos|hiere a los enemigos cercanos|puntos extra|recuperas un corazón|las cosas vienen a ti|fuerza doble'],
  fr:['Toutes les # discussions|Tous les # objets trouvés|Tous les # ennemis battus|Après # chocs|Après # missions|Tous les # lieux|Tous les # objets fabriqués|Toutes les # secondes|Appuie sur Q toutes les # s','un bouclier|tu cours plus vite|les ennemis ralentissent|les ennemis proches sont blessés|des points en plus|un cœur en retour|les objets viennent à toi|force double'],
  de:['Alle # Gespräche|Alle # Fundstücke|Alle # besiegten Gegner|Nach # Treffern|Nach # Aufgaben|Alle # Orte|Alle # gemachten Dinge|Alle # Sekunden|Drücke alle # s Q','ein Schild|du läufst schneller|Gegner werden langsam|Gegner in der Nähe werden verletzt|Extrapunkte|ein Herz zurück|Dinge kommen zu dir|doppelte Kraft'],
}
export const ruleHint=(spec:StorySpec)=>ruleLine(spec.twist,spec.locale,triggers,effects,say)
