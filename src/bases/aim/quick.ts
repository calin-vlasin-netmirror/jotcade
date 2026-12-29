import {dialsOf} from '../kit'
import {changeAim,mostCount,readAim,type AimSpec} from './index'

// Numbers of an aiming game that anyone can change with the Balance sliders,
// without an AI request.
export const {dials:aimDials,apply:applyAimDials}=dialsOf<AimSpec>({
  read:readAim,change:changeAim,
  names:{shots:'Throws',hearts:'Tries',levels:'Stages',size:'Target size',moves:'Moving things',sight:'Aiming line',time:'Time'},
  ranges:{shots:[1,20,''],hearts:[1,9,''],levels:[1,5,''],size:[60,180,'%'],moves:[0,250,'%'],sight:[0,300,'%'],time:[40,400,'%']},
  offered:(spec,key)=>key==='moves'?spec.hazards.includes('mover'):key==='size'?spec.goal!=='topple'&&spec.goal!=='pins':true,
})
export {mostCount}
