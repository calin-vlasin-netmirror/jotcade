import {dialsOf} from '../kit'
import {changeRace,readRace,timed,type RaceSpec} from './index'

// Numbers of a racing game that anyone can change with the Balance sliders,
// without an AI request.
const counted=(spec:RaceSpec)=>spec.goal==='collect'||spec.goal==='deliver'
export const {dials:raceDials,apply:applyRaceDials}=dialsOf<RaceSpec>({
  read:readRace,change:changeRace,
  names:{speed:'Vehicle speed',rivals:'Rival speed',laps:'Laps',time:'Time',count:'Goal',hearts:'Hearts',dangers:'Obstacles',power:'Power recharge'},
  ranges:{speed:[50,160,'%'],rivals:[40,150,'%'],laps:[1,9,''],time:[40,400,'%'],count:[1,60,''],hearts:[1,9,''],dangers:[0,250,'%'],power:[25,400,'%']},
  offered:(spec,key)=>key==='rivals'?spec.rivals.length>0:key==='laps'?!counted(spec):key==='time'?timed(spec):key==='count'?counted(spec):key==='hearts'?!['race','trial'].includes(spec.goal):
    key==='dangers'?spec.blocks.length+spec.traffic.length+spec.pads.slick>0:true,
})
