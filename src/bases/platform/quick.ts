import {dialsOf} from '../kit'
import {changePlatform,readPlatform,type PlatformSpec} from './index'

// Numbers of a platform game that anyone can change with the Balance sliders,
// without an AI request.
export const {dials:platformDials,apply:applyPlatformDials}=dialsOf<PlatformSpec>({
  read:readPlatform,change:changePlatform,
  names:{hearts:'Hearts',levels:'Levels',count:'Things to collect',foes:'Enemy speed',dangers:'Dangers',rise:'Rising danger',time:'Time',power:'Power recharge'},
  ranges:{hearts:[1,9,''],levels:[1,5,''],count:[1,30,''],foes:[40,200,'%'],dangers:[0,200,'%'],rise:[25,200,'%'],time:[40,400,'%'],power:[25,400,'%']},
  offered:(spec,key)=>key==='count'?spec.goal==='collect':key==='foes'?spec.foes.length>0||!!spec.boss:key==='rise'?spec.goal==='climb':key==='power'?spec.act.act!=='none':true,
})
