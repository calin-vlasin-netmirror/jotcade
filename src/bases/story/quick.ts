import {dialsOf} from '../kit'
import {changeStory,readStory,type StorySpec} from './index'

// Numbers of an adventure that anyone can change with the Balance sliders,
// without an AI request.
export const {dials:storyDials,apply:applyStoryDials}=dialsOf<StorySpec>({
  read:readStory,change:changeStory,
  names:{hearts:'Hearts',lives:'Second chances',foes:'Enemy strength',work:'Hits to gather something',power:'Hero strength'},
  ranges:{hearts:[1,9,''],lives:[0,9,''],foes:[30,250,'%'],work:[25,300,'%'],power:[40,300,'%']},
  offered:(spec,key)=>key==='foes'||key==='power'?spec.foes.length>0||!!spec.boss:key==='work'?spec.items.some(item=>item.from==='work'):true,
})
