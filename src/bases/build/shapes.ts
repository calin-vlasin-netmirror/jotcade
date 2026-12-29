import type {Figure} from '../action/types'

// Buildings and towers, drawn like the figures in action/figures.ts: a box from
// -1 to 1, up is negative y. `turn` marks a body seen from above whose barrel
// points at y -1, so it follows its target.
const f=(id:string,turn:boolean,...parts:string[]):Figure=>({id,turn,parts})
export const buildingCatalog:Figure[]=[
  f('turret',true,'line -.22 -.1 -.22 -.95 .2 dark','line .22 -.1 .22 -.95 .2 dark','circle 0 .1 .62 body','circle 0 .1 .36 trim','circle -.12 -.02 .12 light'),
  f('mortar',true,'line 0 0 0 -.85 .5 dark','line 0 -.7 0 -.95 .62 trim','circle 0 .15 .68 body','rect 0 .62 .9 .24 .08 trim','circle 0 .1 .28 dark'),
  f('ballista',true,'line -.85 -.25 0 -.6 .13 trim','line .85 -.25 0 -.6 .13 trim','line -.85 -.25 0 .3 .05 light','line .85 -.25 0 .3 .05 light','line 0 .75 0 -.7 .2 body','line 0 .4 0 -1.05 .08 light','circle 0 .45 .26 dark'),
  f('scope',true,'line 0 .1 0 -1.15 .16 dark','line 0 -.9 0 -1.15 .26 trim','rect 0 .3 .7 .8 .12 body','circle 0 .15 .26 light','circle .02 .15 .13 dark'),
  f('dish',true,'circle 0 0 .82 body','circle 0 -.08 .6 light','circle 0 -.14 .4 trim','line 0 -.1 0 -.8 .1 dark','circle 0 -.8 .17 trim pulse'),
  f('coil',false,'rect 0 .72 1.1 .44 .1 dark','rect 0 .1 .3 1 .06 trim','line -.4 .42 .4 .42 .14 body','line -.34 .12 .34 .12 .14 body','line -.28 -.18 .28 -.18 .14 body','circle 0 -.62 .38 light pulse'),
  f('obelisk',false,'rect 0 .8 1.2 .32 .06 dark','triangle -.44 .66 .44 .66 0 -1.1 body','triangle -.1 .66 .44 .66 0 -1.1 trim','circle 0 -.1 .18 light pulse'),
  f('spire',false,'rect 0 .3 .8 1.2 .08 body','rect -.32 -.42 .2 .26 0 body','rect 0 -.42 .2 .26 0 body','rect .32 -.42 .2 .26 0 body','rect 0 .62 .3 .52 .12 dark','circle 0 .02 .14 light','line 0 -.5 0 -1.1 .06 dark','triangle .02 -1.1 .02 -.78 .5 -.94 trim flap'),
  f('totem',false,'rect 0 .7 .8 .5 .1 body','rect 0 .2 .72 .5 .1 trim','rect 0 -.32 .8 .52 .1 body','triangle -.4 -.55 -.9 -.8 -.36 -.2 trim','triangle .4 -.55 .9 -.8 .36 -.2 trim','circle -.18 -.34 .1 light','circle .18 -.34 .1 light','rect 0 .22 .4 .12 .04 dark'),
  f('cauldron',false,'circle 0 .3 .7 body','rect 0 -.18 1.5 .2 .08 trim','circle -.2 -.35 .18 light bob','circle .18 -.5 .13 light bob','circle .05 -.8 .09 light bob','line -.5 .9 -.36 .7 .12 dark','line .5 .9 .36 .7 .12 dark'),
  f('spikes',false,'rect 0 .2 1.6 1.3 .1 dark','triangle -.65 .6 -.25 .6 -.45 -.3 light','triangle -.2 .6 .2 .6 0 -.4 body','triangle .25 .6 .65 .6 .45 -.3 light'),
  f('banner',false,'line -.4 .95 -.4 -1 .12 dark','triangle -.34 -.95 -.34 -.1 .85 -.5 body flap','circle -.02 -.52 .15 light','rect -.4 .85 .7 .24 .06 trim'),
  f('mill',false,'triangle -.6 .95 .6 .95 0 -.7 body','rect 0 .75 .28 .4 .08 dark','line -.8 -.75 .8 .15 .13 light','line .8 -.75 -.8 .15 .13 light','circle 0 -.3 .16 trim'),
  f('mine',false,'triangle -1 .8 1 .8 0 -.8 body','rect 0 .5 .74 .64 .1 dark','line -.42 .85 -.42 .1 .12 trim','line .42 .85 .42 .1 .12 trim','line -.5 .12 .5 .12 .14 trim','circle .1 .66 .15 light'),
  f('field',false,'rect 0 .1 1.7 1.5 .1 dark','line -.6 .7 -.6 -.5 .2 body','line -.2 .7 -.2 -.5 .2 trim','line .2 .7 .2 -.5 .2 body','line .6 .7 .6 -.5 .2 trim','circle -.6 -.5 .16 light bob','circle .2 -.5 .16 light bob'),
  f('factory',false,'rect 0 .4 1.6 1 .06 body','triangle -.8 -.1 -.8 -.55 -.27 -.1 trim','triangle -.27 -.1 -.27 -.55 .26 -.1 trim','rect .58 -.4 .26 .9 .04 dark','circle .58 -1 .2 light bob','rect -.4 .5 .3 .3 .03 light','rect .1 .5 .3 .3 .03 light'),
  f('hut',false,'rect 0 .4 1.2 .95 .06 light','triangle -.95 0 .95 0 0 -.95 body','rect -.2 .55 .34 .66 .08 dark','rect .32 .35 .26 .26 .04 trim','rect .45 -.65 .18 .4 .02 trim'),
  f('block',false,'rect 0 .15 1.1 1.6 .05 body','rect -.26 -.3 .26 .26 .03 light','rect .26 -.3 .26 .26 .03 light','rect -.26 .15 .26 .26 .03 light','rect .26 .15 .26 .26 .03 trim','rect 0 .72 .34 .42 .04 dark','rect 0 -.74 .7 .18 .03 trim'),
  f('dome',false,'circle 0 .1 .82 body','circle -.2 -.15 .4 light','rect 0 .62 1.8 .56 .08 trim','rect 0 .62 .36 .5 .1 dark'),
  f('tank2',false,'rect 0 .15 1 1.5 .4 body','line -.5 -.15 .5 -.15 .1 trim','line -.5 .4 .5 .4 .1 trim','circle -.22 -.4 .15 light','rect 0 .9 1.3 .2 .05 dark'),
  f('market',false,'rect 0 .5 1.5 .8 .05 light','rect -.6 -.15 .3 .5 .08 body','rect -.3 -.15 .3 .5 .08 trim','rect 0 -.15 .3 .5 .08 body','rect .3 -.15 .3 .5 .08 trim','rect .6 -.15 .3 .5 .08 body','rect 0 .55 1.1 .3 .04 dark'),
  f('oven',false,'circle 0 .15 .8 body','rect 0 .7 1.7 .5 .08 trim','rect 0 .35 .7 .5 .24 dark','circle 0 .45 .2 #ff9b3d pulse','rect .35 -.75 .26 .5 .04 trim'),
  f('castle',false,'rect 0 .35 1.3 1.1 .04 body','rect -.7 .1 .46 1.6 .04 trim','rect .7 .1 .46 1.6 .04 trim','triangle -1 -.68 -.4 -.68 -.7 -1.2 dark','triangle .4 -.68 1 -.68 .7 -1.2 dark','rect 0 .6 .4 .6 .16 dark','circle 0 -.02 .16 light pulse'),
  f('greattree',false,'rect 0 .6 .34 .8 .08 dark','circle -.4 -.05 .52 body','circle .4 -.05 .52 body','circle 0 -.45 .62 body','circle -.2 -.6 .2 trim pulse','circle .35 -.15 .16 light pulse'),
  f('rocket',false,'triangle -.75 .8 -.2 .8 -.3 .1 trim','triangle .75 .8 .2 .8 .3 .1 trim','rect 0 .1 .66 1.4 .3 body','triangle -.33 -.45 .33 -.45 0 -1.2 trim','circle 0 -.1 .2 light','triangle -.2 .85 .2 .85 0 1.2 #ffb347 flap'),
]
export const buildingNames=buildingCatalog.map(item=>item.id)
