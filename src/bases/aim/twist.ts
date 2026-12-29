import {ownModule,ruleLine} from '../kit'
import {effects,events,triggers,type AimSpec} from './types'

const results:Record<typeof effects[number],string>={
  shot:'moreShots(1);',sight:'sight(300);',slow:'slowDown(300);',points:'gain(60,s.ball.x,s.ball.y-1);',time:'moreTime(15);',magnet:'magnet(260);',boom:'boom(s.ball.x,s.ball.y,3);',big:'grow(300);',
}
export const twistModule=(spec:AimSpec)=>ownModule(spec.twist,events,results)
/** What a game's own code can use. The same text guides the model and a person. */
export const twistApi=[
  'Places are units: the view is 24 wide and 13 high. Games seen from the side (topple, hoop, targets) have the ground at y 0 and up is NEGATIVE y, the ball starts near x 3, y -2. Games on a floor (golf, slide, pins, pocket) use x 0 to 24 and y 1 to 13, the ball starts on the left.',
  'State: s.ball the current ball {x,y,vx,vy,r,on}, s.balls [{x,y,vx,vy,r,k:0 thrown|1 pin or ball to hit|2 rival stone,on}], s.marks [{x,y,r,on}] targets, basket, hole, circle or pockets, s.things [{x,y,w,h,k:0 target|1 wood|2 stone|3 glass,on}] only in topple, s.walls [{x,y,w,h}] with half sizes, s.mode 0 aiming 1 moving 2 rival, s.aim angle, s.force 0 to 1, s.shots left, s.got and s.need of this stage, s.level from 0, s.hp tries, s.left ticks left, s.clock (ticks, 30 per second).',
  'Memory: only t (also s.tw). Set every field in init. t.fill from 0 to 1 is the meter. s.push is 1 in the tick when the player presses Q, use it for a button.',
  'Actions: moreShots(1) one more throw, sight(ticks) a longer aiming line, slowDown(ticks) moving things slow down, magnet(ticks) pulls the ball to what it should hit, grow(ticks) bigger targets, boom(x,y,range) pushes things away, moreTime(seconds), gain(points,x,y), note(text,color), spark(1,x,y,range,color,16) ring, spark(0,x,y,range,color,18) burst, sound("coin"|"power"|"boom"|"glass"|"heal"|"alarm"|"jump"|"spark"), luck() 0 to 1, dice(n) 0 to n-1.',
  'draw may only use disc(x,y,range,color), ring(x,y,range,color), orb(x,y,radius,color), beam(x1,y1,x2,y2,color,width) and tag(text,x,y,size,color), all in units, and must not change anything. Colours: s.look.accent, s.look.good, s.look.danger, s.look.ink or "#rrggbb". Loops need a fixed small limit. No recursion, no while, no text functions except + and .length.',
]
const say:Record<string,[string,string]>={
  en:['Every # throws|Every # hits|After # misses|Every # stages|Every # seconds|Press Q every # s','one more throw|a longer aiming line|moving things slow down|extra points|extra time|the ball is pulled to its goal|a push all around|bigger targets'],
  ro:['La fiecare # aruncări|La fiecare # lovituri|După # ratări|La fiecare # etape|La fiecare # secunde|Apasă Q la fiecare # s','încă o aruncare|o linie de țintire mai lungă|lucrurile mobile încetinesc|puncte în plus|timp în plus|mingea e atrasă spre țintă|un val împinge totul în jur|ținte mai mari'],
  es:['Cada # tiros|Cada # aciertos|Tras # fallos|Cada # etapas|Cada # segundos|Pulsa Q cada # s','un tiro más|una guía más larga|lo que se mueve va lento|puntos extra|tiempo extra|la bola va hacia su meta|un empujón alrededor|blancos más grandes'],
  fr:['Tous les # tirs|Toutes les # réussites|Après # échecs|Toutes les # étapes|Toutes les # secondes|Appuie sur Q toutes les # s','un tir de plus|une visée plus longue|tout ce qui bouge ralentit|des points en plus|du temps en plus|la balle est attirée|une poussée autour|des cibles plus grandes'],
  de:['Alle # Würfe|Alle # Treffer|Nach # Fehlwürfen|Alle # Runden|Alle # Sekunden|Drücke alle # s Q','ein Wurf mehr|eine längere Ziellinie|Bewegtes wird langsam|Extrapunkte|Extrazeit|der Ball wird angezogen|ein Stoß ringsum|größere Ziele'],
}
export const ruleHint=(spec:AimSpec)=>ruleLine(spec.twist,spec.locale,triggers,effects,say)
