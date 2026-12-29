import type {Figure} from '../action/types'
import type {Solid} from '../kit'

// Vehicles and things on the track. The flat figures are drawn from above with
// the nose at y -1, see action/figures.ts. The solid ones are seen from behind.
const f=(id:string,turn:boolean,...parts:string[]):Figure=>({id,turn,parts})
export const vehicleCatalog:Figure[]=[
  f('racer',true,'rect -.52 -.55 .26 .46 .08 dark','rect .52 -.55 .26 .46 .08 dark','rect -.55 .6 .3 .5 .08 dark','rect .55 .6 .3 .5 .08 dark','rect 0 .1 .7 1.6 .2 body','triangle -.3 -.6 .3 -.6 0 -1.1 body','rect 0 -.85 1.1 .16 .05 trim','rect 0 .92 1.1 .2 .05 trim','circle 0 .12 .24 light','rect 0 -.4 .16 .6 .05 trim'),
  f('kart',true,'rect -.6 -.5 .3 .5 .1 dark','rect .6 -.5 .3 .5 .1 dark','rect -.62 .55 .34 .56 .1 dark','rect .62 .55 .34 .56 .1 dark','rect 0 .05 .9 1.7 .3 body','rect 0 -.72 .95 .28 .12 trim','circle 0 .2 .36 light','circle 0 .12 .27 trim','rect 0 .78 .8 .2 .06 dark'),
  f('sedan',true,'rect 0 0 1.05 1.8 .3 body','rect 0 -.35 .84 .42 .12 dark','rect 0 .2 .86 .66 .14 trim','rect 0 .66 .8 .26 .1 dark','circle -.36 -.9 .12 light','circle .36 -.9 .12 light','rect -.36 .95 .22 .1 .03 #e5383b','rect .36 .95 .22 .1 .03 #e5383b'),
  f('patrol',true,'rect 0 0 1.05 1.8 .3 body','rect 0 -.35 .84 .4 .12 dark','rect 0 .22 .9 .7 .14 light','rect -.22 .1 .36 .24 .05 #ff3b4e pulse','rect .22 .1 .36 .24 .05 #3b8bff pulse','rect 0 .7 .8 .24 .1 dark','circle -.36 -.9 .12 light','circle .36 -.9 .12 light'),
  f('truck',true,'rect 0 .3 1.2 1.5 .06 trim','rect 0 .3 1 1.3 .04 body','rect 0 -.72 1.05 .55 .14 body','rect 0 -.8 .8 .2 .06 dark','line -.3 -.2 -.3 .9 .05 dark','line .3 -.2 .3 .9 .05 dark'),
  f('bus',true,'rect 0 0 1.1 1.8 .14 body','rect 0 -.86 .9 .2 .06 dark','rect 0 .05 .66 1.5 .08 trim','rect 0 -.3 .3 .3 .05 light','rect 0 .4 .3 .3 .05 light'),
  f('buggy',true,'rect -.7 -.55 .4 .6 .12 dark','rect .7 -.55 .4 .6 .12 dark','rect -.7 .55 .4 .6 .12 dark','rect .7 .55 .4 .6 .12 dark','rect 0 0 .8 1.7 .24 body','line -.4 -.2 .4 -.2 .12 trim','line -.4 .45 .4 .45 .12 trim','circle 0 .1 .28 light'),
  f('bike',true,'rect 0 -.68 .2 .6 .1 dark','rect 0 .65 .24 .6 .1 dark','rect 0 0 .34 1 .16 body','line -.42 -.36 .42 -.36 .12 trim','circle 0 .18 .32 trim','circle 0 .02 .24 light'),
  f('boat2',true,'triangle -.6 -.1 .6 -.1 0 -1.2 body','rect 0 .4 1.2 1.1 .18 body','rect 0 .35 .8 .85 .12 light','rect 0 .15 .7 .2 .06 trim','circle 0 .5 .24 trim','line -.5 1.05 -.7 1.5 .1 light flap','line .5 1.05 .7 1.5 .1 light flap'),
  f('hover',true,'circle -.62 .1 .4 trim','circle .62 .1 .4 trim','triangle -.55 .8 .55 .8 0 -1.15 body','circle -.62 .1 .22 light pulse','circle .62 .1 .22 light pulse','circle 0 .15 .28 light','rect 0 .86 .7 .2 .06 dark','triangle -.2 .95 .2 .95 0 1.4 #7de8ff flap'),
  f('sled',true,'line -.5 -.7 -.5 1 .12 dark','line .5 -.7 .5 1 .12 dark','line -.5 -.7 0 -1.05 .12 dark','line .5 -.7 0 -1.05 .12 dark','rect 0 .15 .9 1.3 .1 body','line -.4 -.2 .4 -.2 .08 trim','line -.4 .5 .4 .5 .08 trim','circle 0 .2 .32 trim','circle 0 .1 .22 light'),
  f('dogsled',true,'line -.28 -.5 -.2 .3 .05 #8a5a34','line .28 -.5 .2 .3 .05 #8a5a34','line -.4 .1 -.4 1.15 .1 dark','line .4 .1 .4 1.15 .1 dark','rect 0 .6 .74 .9 .1 body','circle 0 .75 .28 trim','circle 0 .66 .18 light','rect -.28 -.68 .3 .7 .14 light step','rect .28 -.68 .3 .7 .14 dark step','circle -.28 -1.08 .18 light','circle .28 -1.08 .18 dark','line -.28 -.35 -.34 -.1 .1 light flap','line .28 -.35 .34 -.1 .1 dark flap'),
  f('tractor',true,'rect -.68 .45 .4 .95 .1 dark','rect .68 .45 .4 .95 .1 dark','rect -.5 -.75 .26 .42 .08 dark','rect .5 -.75 .26 .42 .08 dark','rect 0 -.3 .6 1.4 .12 body','rect 0 .45 .8 .7 .1 trim','circle .18 -.6 .1 dark'),
  f('snail',true,'line -.2 -.8 -.4 -1.15 .1 body flap','line .2 -.8 .4 -1.15 .1 body flap','line 0 1 0 -.75 .5 body','circle 0 .15 .66 trim','circle 0 .15 .42 dark','circle 0 .15 .22 trim'),
  f('pony',true,'line -.3 -.4 -.34 -.75 .16 dark step','line .3 -.4 .34 -.75 .16 dark step','line -.3 .6 -.34 .95 .16 dark step','line .3 .6 .34 .95 .16 dark step','rect 0 .1 .66 1.4 .32 body','circle 0 -.85 .3 body','line 0 -.8 0 -.2 .16 trim','circle 0 .15 .28 trim','line 0 .8 0 1.2 .16 trim flap'),
  f('broom',true,'line 0 -1.1 0 .7 .12 #8a5a34','triangle -.4 1.2 .4 1.2 0 .5 #d9a441 flap','triangle -.5 .5 .5 .5 0 -.35 body','circle 0 -.05 .3 trim','circle 0 -.15 .16 dark'),
  f('cone',false,'rect 0 .8 1.5 .26 .06 dark','triangle -.55 .7 .55 .7 0 -1 body','line -.32 .25 .32 .25 .2 light'),
  f('barrel',false,'rect 0 .1 1.2 1.6 .3 body','line -.58 -.3 .58 -.3 .14 trim','line -.58 .5 .58 .5 .14 trim'),
  f('tyres',false,'circle -.45 .45 .5 dark','circle .45 .45 .5 dark','circle 0 -.3 .5 dark','circle -.45 .45 .22 body','circle .45 .45 .22 body','circle 0 -.3 .22 trim'),
  f('parcel',false,'rect 0 .1 1.5 1.3 .06 body','rect 0 .1 .3 1.3 0 trim','rect 0 -.35 1.5 .24 0 trim','circle -.2 -.7 .2 trim','circle .2 -.7 .2 trim'),
  f('fuel',false,'rect 0 .15 1.2 1.5 .12 body','rect -.2 -.8 .5 .2 .04 dark','line .3 -.7 .7 -.95 .16 dark','line -.4 -.2 .4 .7 .12 trim','line .4 -.2 -.4 .7 .12 trim'),
]
export const vehicleNames=vehicleCatalog.map(item=>item.id)

const wheels=(x:number,z:number,r:number,w:number)=>[[-x,-z],[x,-z],[-x,z],[x,z]].map(([a,b])=>`wheel ${a} ${r} ${b} ${r} ${w} dark`)
/** box x y z w h d, ball x y z r, wheel x y z r w, nose x y z r h (points ahead), post x y z r h. */
export const vehicleSolids:Solid={
  racer:[...wheels(.62,.6,.3,.3),'box 0 .3 .05 .62 .26 1.7 body','nose 0 .28 -1.05 .26 .7 body','box 0 .2 -1.2 1.3 .06 .28 trim','box 0 .75 .9 1.2 .07 .3 trim','box -.45 .55 .9 .06 .36 .24 dark','box .45 .55 .9 .06 .36 .24 dark','ball 0 .55 .1 .24 light','box 0 .48 .5 .3 .3 .6 trim'],
  kart:[...wheels(.68,.55,.27,.32),'box 0 .28 0 .95 .22 1.7 body','box 0 .34 -.85 1.1 .2 .3 trim','box 0 .55 .55 .8 .5 .22 trim','ball 0 .72 .2 .3 light','ball 0 1.06 .16 .28 body','box 0 1.06 -.05 .34 .13 .2 dark','box 0 .3 .95 1.1 .22 .16 dark'],
  sedan:[...wheels(.56,.6,.25,.2),'box 0 .42 0 1.15 .36 2.1 body','box 0 .78 .12 .96 .36 1.05 dark','box 0 .98 .12 .9 .08 .95 body','box -.38 .46 1.04 .24 .12 .06 #ff3b4e','box .38 .46 1.04 .24 .12 .06 #ff3b4e','box 0 .3 1.05 1.1 .1 .08 trim','box 0 .46 -1.05 .9 .1 .06 light'],
  patrol:[...wheels(.56,.6,.25,.2),'box 0 .42 0 1.15 .36 2.1 body','box 0 .78 .12 .96 .36 1.05 dark','box 0 .98 .12 .9 .08 .95 light','box -.24 1.08 .1 .4 .14 .22 #ff3b4e','box .24 1.08 .1 .4 .14 .22 #3b8bff','box 0 .44 .15 1.18 .2 .8 light','box -.38 .46 1.04 .24 .12 .06 #ff3b4e','box .38 .46 1.04 .24 .12 .06 #ff3b4e'],
  truck:[...wheels(.6,.72,.27,.24),'box 0 .85 .3 1.25 1.05 1.55 trim','box 0 .85 .32 1.27 .3 1.4 body','box 0 .65 -.85 1.15 .7 .6 body','box 0 .82 -1.1 1 .28 .14 dark','box 0 .3 1.08 1.2 .12 .08 dark','box 0 .85 1.09 .05 .9 .04 dark','box -.48 .42 1.1 .22 .14 .05 #ff3b4e','box .48 .42 1.1 .22 .14 .05 #ff3b4e','box 0 1.2 1.09 1.1 .1 .04 body'],
  bus:[...wheels(.58,.75,.25,.2),'box 0 .8 0 1.2 1.1 2.3 body','box 0 1 0 1.23 .3 2 dark','box 0 1 1.13 .9 .34 .08 dark','box 0 .5 0 1.22 .1 2.31 trim'],
  buggy:[...wheels(.75,.62,.36,.38),'box 0 .5 0 .8 .3 1.7 body','post -.36 .95 .1 .05 .7 trim','post .36 .95 .1 .05 .7 trim','post -.36 .95 .6 .05 .7 trim','post .36 .95 .6 .05 .7 trim','box 0 1.3 .35 .84 .07 .7 trim','ball 0 .92 .3 .24 light'],
  bike:['wheel 0 .33 -.75 .33 .14 dark','wheel 0 .33 .75 .33 .18 dark','box 0 .55 0 .26 .3 1.1 body','box 0 .82 -.5 .8 .07 .08 dark','box 0 .95 .2 .4 .6 .32 trim','ball 0 1.4 .08 .25 light','box 0 .68 .8 .24 .1 .4 body','box 0 .62 1.02 .2 .1 .05 #ff3b4e'],
  boat2:['box 0 .25 .3 1.2 .5 1.4 body','nose 0 .27 -.9 .5 1.1 body','box 0 .52 .3 1 .08 1.2 light','box 0 .75 -.15 .9 .36 .08 trim','ball 0 .85 .35 .24 trim','box 0 .5 1.08 .34 .5 .2 dark'],
  hover:['ball -.68 .32 .15 .36 trim','ball .68 .32 .15 .36 trim','box 0 .4 .1 .8 .26 1.5 body','nose 0 .4 -1 .36 .8 body','ball 0 .6 .1 .28 light','box -.3 .42 .95 .22 .2 .3 #7de8ff','box .3 .42 .95 .22 .2 .3 #7de8ff','box 0 .75 .75 .9 .06 .24 trim'],
  sled:['box -.48 .1 .1 .1 .1 2.1 dark','box .48 .1 .1 .1 .1 2.1 dark','box 0 .32 .15 1 .14 1.5 body','box 0 .6 .8 1 .5 .12 body','box 0 .62 .3 .5 .5 .4 trim','ball 0 1.02 .28 .25 light','box 0 .3 -.85 .9 .1 .12 dark'],
  dogsled:['box -.4 .1 .55 .1 .1 1.3 dark','box .4 .1 .55 .1 .1 1.3 dark','box 0 .3 .6 .8 .14 1 body','box 0 .58 1.05 .8 .5 .1 body','box 0 .62 .6 .44 .5 .36 trim','ball 0 1.02 .58 .23 light','box 0 .38 -.2 .05 .05 .9 #8a5a34','box -.3 .44 -.85 .26 .28 .7 light','box .3 .44 -.85 .26 .28 .7 dark','box -.3 .15 -.85 .18 .3 .5 light','box .3 .15 -.85 .18 .3 .5 dark','ball -.3 .68 -1.22 .18 light','ball .3 .68 -1.22 .18 dark'],
  tractor:['wheel -.7 .52 .5 .52 .32 dark','wheel .7 .52 .5 .52 .32 dark','wheel -.52 .28 -.75 .28 .22 dark','wheel .52 .28 -.75 .28 .22 dark','box 0 .62 -.45 .56 .46 1.2 body','box 0 .75 .45 .84 .5 .7 body','box 0 1.45 .45 .95 .08 .85 trim','post -.4 1.1 .75 .04 .7 dark','post .4 1.1 .75 .04 .7 dark','post .15 1.1 -.7 .06 .5 dark','ball 0 1.12 .45 .2 light'],
  snail:['box 0 .16 0 .6 .3 2 body','ball 0 .3 -1 .32 body','post -.16 .75 -1.05 .05 .5 body','post .16 .75 -1.05 .05 .5 body','ball -.16 1.02 -1.05 .1 light','ball .16 1.02 -1.05 .1 light','ball 0 .8 .2 .66 trim','wheel 0 .8 .2 .5 1.36 dark','wheel 0 .8 .2 .26 1.4 trim'],
  pony:['post -.22 .3 -.5 .1 .6 dark','post .22 .3 -.5 .1 .6 dark','post -.22 .3 .5 .1 .6 dark','post .22 .3 .5 .1 .6 dark','box 0 .78 0 .6 .52 1.4 body','box 0 1.2 -.75 .3 .7 .34 body','box 0 1.45 -1 .28 .3 .56 body','box 0 1.35 -.55 .1 .6 .16 trim','box 0 .85 .8 .14 .5 .14 trim','box 0 1.25 .1 .36 .5 .3 trim','ball 0 1.65 .1 .2 light'],
  broom:['nose 0 .5 0 .06 2.2 #8a5a34','nose 0 .5 1.1 .3 .7 #d9a441','box 0 .8 .1 .5 .6 .4 body','ball 0 1.25 .08 .24 trim','box 0 1.42 .08 .7 .06 .7 dark','post 0 1.65 .08 .16 .44 dark'],
}
