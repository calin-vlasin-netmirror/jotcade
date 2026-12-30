import {aimSamples} from '../director/aimSamples'
import {buildSamples} from '../director/buildSamples'
import {platformSamples} from '../director/platformSamples'
import {puzzleSamples} from '../director/puzzleSamples'
import {raceSamples} from '../director/raceSamples'
import {storySamples} from '../director/storySamples'
import {waveSamples} from '../director/waveSamples'
import {mendAction} from '../director/waveAction'
import {mendAim} from '../director/aimBoard'
import {mendBuild} from '../director/buildBoard'
import {mendPlatform} from '../director/platformBoard'
import {mendPuzzle} from '../director/puzzleBoard'
import {mendRace} from '../director/raceBoard'
import {mendStory} from '../director/storyBoard'
import {buildAction} from '../../src/bases/action'
import {buildAim} from '../../src/bases/aim'
import {buildBuild} from '../../src/bases/build'
import {buildPlatform} from '../../src/bases/platform'
import {buildPuzzle} from '../../src/bases/puzzle'
import {buildRace} from '../../src/bases/race'
import {buildStory} from '../../src/bases/story'

/** Every sample of the tested bases in 2D and 3D, as text. */
export function allBaseGames(){
  const games:[name:string,text:string][]=[]
  for(const view of ['2d','3d'] as const){
    waveSamples.forEach(({answer,title},k)=>games.push([`action ${k} ${view}`,JSON.stringify(buildAction(mendAction(answer,title,view)))]))
    aimSamples.forEach(({answer,title},k)=>games.push([`aim ${k} ${view}`,JSON.stringify(buildAim(mendAim(answer,title,view)))]))
    buildSamples.forEach(({answer,title},k)=>games.push([`build ${k} ${view}`,JSON.stringify(buildBuild(mendBuild(answer,title,view)))]))
    platformSamples.forEach(({answer,title},k)=>games.push([`platform ${k} ${view}`,JSON.stringify(buildPlatform(mendPlatform(answer,title,view)))]))
    raceSamples.forEach(({answer,title},k)=>games.push([`race ${k} ${view}`,JSON.stringify(buildRace(mendRace(answer,title,view)))]))
    storySamples.forEach(({answer,title},k)=>games.push([`story ${k} ${view}`,JSON.stringify(buildStory(mendStory(answer,title,view)))]))
  }
  puzzleSamples.forEach(({answer,title},k)=>games.push([`puzzle ${k}`,JSON.stringify(buildPuzzle(mendPuzzle(answer,title)))]))
  return games
}
