import type {Figure} from '../action/types'
import {platformCatalog} from '../platform/shapes'

// Things that are thrown, rolled, hit and aimed at, in a box from -1 to 1. The
// front is to the right, or up for turn. People and animals come from platform.
const f=(id:string,...parts:string[]):Figure=>({id,turn:false,parts})
const top=(id:string,...parts:string[]):Figure=>({id,turn:true,parts})
const own:Figure[]=[
  f('slinger','line 0 1 0 .1 .26 body','line 0 .15 -.42 -.75 .2 body','line 0 .15 .42 -.75 .2 body','circle -.42 -.78 .14 trim','circle .42 -.78 .14 trim','rect 0 .92 .8 .18 .08 dark'),
  f('cannon','rect -.1 .68 1.2 .34 .1 trim','line -.35 .3 .85 -.35 .56 body','circle -.4 .32 .36 body','circle .85 -.36 .2 dark','circle -.5 .74 .3 dark','circle -.5 .74 .12 trim','circle .35 .78 .24 dark'),
  f('archer','rect -.15 .75 .24 .5 .1 dark','rect .2 .75 .24 .5 .1 dark','rect 0 .22 .66 .8 .2 body','circle 0 -.42 .4 #f2c9a5','triangle -.48 -.5 .48 -.5 -.15 -1.05 trim','circle .16 -.4 .07 dark','line .6 -.55 .85 .1 .1 trim','line .85 .1 .6 .7 .1 trim','line .2 .05 .8 .08 .1 #f2c9a5'),
  f('athlete','rect -.2 .75 .24 .5 .1 #f2c9a5 step','rect .22 .75 .24 .5 .1 #f2c9a5 step','rect 0 .5 .72 .3 .1 trim','rect 0 .12 .7 .64 .18 body','circle 0 -.48 .4 #f2c9a5','rect 0 -.72 .82 .16 .06 trim','circle .16 -.44 .07 dark','line .3 0 .78 -.45 .18 #f2c9a5'),
  f('golfer','rect -.15 .75 .24 .5 .08 dark','rect .2 .75 .24 .5 .08 dark','rect 0 .22 .7 .76 .2 body','circle 0 -.4 .38 #f2c9a5','rect .1 -.62 .9 .18 .08 trim','circle .16 -.38 .06 dark','line .2 .2 .7 .85 .07 light','rect .78 .9 .26 .12 .04 light'),
  f('hoop9','rect .8 -.5 .16 1.5 .05 light','rect 0 -.1 1.5 .16 .08 body','line -.6 0 -.35 .7 .06 light','line .6 0 .35 .7 .06 light','line -.2 0 -.1 .7 .06 light','line .2 0 .1 .7 .06 light'),
  f('bullseye','circle 0 0 1 light','circle 0 0 .78 body','circle 0 0 .54 light','circle 0 0 .32 body','circle 0 0 .12 trim pulse'),
  f('balloon','line 0 .55 .1 1 .05 light','circle 0 -.1 .72 body pulse','circle -.25 -.35 .18 light','triangle -.14 .62 .14 .62 0 .5 trim'),
  f('apple','circle -.22 .1 .62 body','circle .22 .1 .62 body','line 0 -.4 .1 -.85 .12 #6b4226','triangle .1 -.7 .7 -.85 .4 -.45 trim flap','circle -.35 -.1 .14 light'),
  f('bottle','rect 0 .3 .7 1.3 .2 body','rect 0 -.62 .28 .6 .1 body','rect 0 -.92 .36 .16 .05 trim','rect 0 .35 .72 .5 .04 light','circle -.2 0 .08 light'),
  f('pig','circle 0 .1 .82 body','triangle -.7 -.35 -.3 -.62 -.72 -.9 body','triangle .3 -.62 .7 -.35 .72 -.9 body','circle .1 .25 .34 trim','circle 0 .25 .09 dark','circle .22 .25 .09 dark','circle -.25 -.2 .16 light','circle .4 -.2 .16 light','circle -.2 -.2 .08 dark','circle .45 -.2 .08 dark'),
  f('gremlin','rect 0 .35 1.2 1.1 .35 body','triangle -.6 -.1 -.15 -.2 -.75 -.95 body','triangle .6 -.1 .15 -.2 .75 -.95 body','circle 0 .05 .6 body','circle -.22 -.02 .18 light','circle .24 -.02 .18 light','circle -.18 0 .09 dark','circle .28 0 .09 dark','rect .02 .48 .6 .16 .04 dark','triangle -.18 .42 0 .42 -.09 .6 light'),
  f('pin','circle 0 .45 .46 body','rect 0 .05 .5 .7 .2 body','circle 0 -.55 .32 body','rect 0 -.2 .44 .12 .03 trim','rect 0 -.04 .46 .1 .03 trim'),
  f('flagpole','line 0 1 0 -.95 .1 light','triangle .05 -.95 .05 -.3 .95 -.62 body flap','circle 0 -.95 .1 trim'),
  f('rocket9','triangle .45 -.36 .45 .36 1.05 0 trim','rect -.05 0 1.1 .66 .2 body','triangle -.45 -.3 -.45 -.85 -.95 -.75 trim','triangle -.45 .3 -.45 .85 -.95 .75 trim','circle .15 0 .2 light','triangle -.62 -.24 -.62 .24 -1.1 0 #ffb52e pulse'),
  f('snowball','circle 0 0 .92 body','circle -.3 -.3 .3 light','circle .35 .3 .2 trim','circle .4 -.25 .12 trim'),
  f('chick','circle 0 .05 .88 body','triangle -.2 -.75 .2 -.75 .05 -1.1 trim flap','triangle .7 -.12 .7 .25 1.1 .08 #ff9f1c','circle .3 -.18 .24 light','circle .38 -.18 .12 dark','line -.35 .2 -.75 .42 .3 trim flap'),
  top('arrow','line 0 .9 0 -.6 .14 trim','triangle -.28 -.5 .28 -.5 0 -1.1 body','triangle 0 .5 -.3 1 0 .85 light','triangle 0 .5 .3 1 0 .85 light'),
  top('dart','rect 0 .1 .2 1 .06 body','triangle -.1 -.4 .1 -.4 0 -1.05 light','triangle 0 .35 -.42 1 0 .8 trim','triangle 0 .35 .42 1 0 .8 trim'),
  top('knife','triangle -.2 .1 .2 .1 .02 -1.05 light','rect 0 .15 .62 .14 .05 trim','rect 0 .58 .26 .72 .1 body'),
  top('puck','circle 0 0 .98 dark','circle 0 0 .84 body','circle 0 0 .5 trim','rect 0 -.1 .2 .8 .08 light'),
  top('bowl9','circle 0 0 .98 body','circle -.3 -.32 .28 light','circle .1 -.25 .12 dark','circle .4 -.2 .12 dark','circle .24 .12 .12 dark'),
  top('orb9','circle 0 0 .98 body','circle 0 0 .46 light','circle 0 0 .28 trim','circle -.4 -.45 .2 light'),
]
export const aimCatalog=[...own,...platformCatalog]
export const aimNames=aimCatalog.map(item=>item.id)
