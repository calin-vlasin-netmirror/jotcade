import type {CreativeProject} from '../../src/creative/types'
import type {VisualReview} from './index'
import {capturePlayer,PlayerError,type PlayerRun} from './browser'
import {isBrowserEvidence,validDirectionEvidence} from './validation'

// Direction corrections are a measured comparison, not an AI opinion.
// No image or earlier program is included in the persisted evidence.
export async function reviewDirections(player:PlayerRun,prior:CreativeProject):Promise<VisualReview>{
  const skip=(reason:string,summary:string):VisualReview=>({status:'unverified',frames:0,ticks:[],
    issues:[],reason,summary,providerAttempted:false})
  const config=player.game.config
  const game='kind' in config?config.creative:undefined
  if(!game?.format||prior?.format!==game.format||game.studio||prior.studio||player.animationProbe)
    return skip('evidence','Direction comparison requires the original and edited game in the same format.')
  try{
    const {images,browser,browserMs}=await capturePlayer({...player,directionPrior:prior})
    if(!isBrowserEvidence(browser,config,images.length,player.responseProbe)||!validDirectionEvidence(browser))
      return {...skip('evidence','Both arrows must visibly reverse the previous movement relative to the playfield at ticks 3 and 9.'),browserMs}
    return {status:'passed',providerAttempted:false,browser,browserMs,ticks:browser.ticks,frames:images.length,issues:[],
      summary:'Both arrow keys reached the player. Left and right now move in the requested directions relative to the playfield at ticks 3 and 9.'}
  }catch(error){
    return skip('capture',error instanceof PlayerError?error.message:'Could not compare the two versions in the test browser.')
  }
}
