import type {Colors,KitSpec,Look,LookId} from './types'

export const looks:Record<LookId,Look>={
  night:{name:'Neon night',scene:'skyline',panel:'rgba(13,16,38,0.86)',ink:'#f4f6ff',accent:'#c8ff46',good:'#5df2d6',bad:'#ff5d7a',tile:'#242a52',
    mix:['#c8ff46','#5df2d6','#ffb84a','#ff7ac3','#8aa2ff','#ff6b5e']},
  reef:{name:'Coral reef',scene:'reef',panel:'rgba(3,38,58,0.86)',ink:'#effcff',accent:'#ffd166',good:'#6cf0c2',bad:'#ff6b6b',tile:'#0d4a63',
    mix:['#ffd166','#6cf0c2','#ff8fa3','#7ad7ff','#ffa14a','#c79bff']},
  meadow:{name:'Green meadow',scene:'grove',panel:'rgba(17,42,31,0.86)',ink:'#f6fff2',accent:'#ffd84d',good:'#9df27a',bad:'#ff6f59',tile:'#235440',
    mix:['#ffd84d','#9df27a','#ff9d5c','#7fd6ff','#ff86a8','#d3a4ff']},
  sunset:{name:'Desert sunset',scene:'dunes',panel:'rgba(56,22,38,0.86)',ink:'#fff6ea',accent:'#ffb347',good:'#7ff0c8',bad:'#ff4f6d',tile:'#6b3047',
    mix:['#ffb347','#7ff0c8','#ff7d9c','#ffe27a','#8fc3ff','#ff6f4f']},
  space:{name:'Deep space',scene:'orbit',panel:'rgba(14,12,40,0.86)',ink:'#f3f1ff',accent:'#8df5ff',good:'#ffe066',bad:'#ff5f8f',tile:'#2b2763',
    mix:['#8df5ff','#ffe066','#ff8ad1','#9cff8a','#b59bff','#ff8a5c']},
  frost:{name:'Northern frost',scene:'aurora',panel:'rgba(10,30,52,0.86)',ink:'#f1fbff',accent:'#7df0ff',good:'#b8ff9c',bad:'#ff6d8a',tile:'#1d456b',
    mix:['#7df0ff','#b8ff9c','#ffd27a','#ff9ac0','#a9b4ff','#ff8066']},
  paper:{name:'Clean light',scene:['#fdfbf6','#dfe7f2'],panel:'rgba(255,255,255,0.94)',ink:'#1c2233',accent:'#2457ff',good:'#0f9d72',bad:'#d9304f',tile:'#c5d2e8',
    mix:['#2457ff','#0f9d72','#e8850c','#d6336c','#7a4df0','#0b8fb3']},
  candy:{name:'Candy shop',scene:['#ffd9ec','#b9a5ff'],panel:'rgba(74,24,92,0.88)',ink:'#fff7fd',accent:'#ff5fa8',good:'#16b88a',bad:'#e0314f',tile:'#8d5fc4',
    mix:['#ff5fa8','#16b88a','#ff9f1c','#4d7cff','#9b3df0','#00a6c0']},
}
// Items keep a familiar colour in every look. Obstacles use the look's warning colour.
const tints:Record<string,string>={coin:'#ffd54a',gem:'#5de0ff',star:'#ffe066',heart:'#ff5d7a',flower:'#ff8ad1',fish:'#ffa14a',potion:'#b37bff',mushroom:'#ff6b5e',
  rabbit:'#f4f0ea',robot:'#7ad7ff',key:'#ffd166',tree:'#4fbf7a',lantern:'#ffb84a',lighthouse:'#ff6b5e'}
export const tint=(kind:string,fallback='#ffd54a')=>tints[kind]??fallback
export const hexColor=(value:unknown):value is string=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)
export function onColor(hex:string){
  const part=(at:number)=>{
    const v=parseInt(hex.slice(at,at+2),16)/255
    return v<=.04045?v/12.92:((v+.055)/1.055)**2.4
  }
  const light=.2126*part(1)+.7152*part(3)+.0722*part(5)
  // Pick whichever text colour has the greater contrast ratio.
  return (light+.05)/.0581>1.05/(light+.05)?'#101423':'#ffffff'
}
export function colors(spec:KitSpec):Colors{
  const {name:_,scene:__,...look}=looks[spec.look]
  if(!hexColor(spec.accent))return {...look,onAccent:onColor(look.accent)}
  return {...look,accent:spec.accent,mix:[spec.accent,...look.mix.slice(1)],onAccent:onColor(spec.accent)}
}
export function scenery(spec:KitSpec){
  const {scene}=looks[spec.look]
  return typeof scene==='string'?`backdrop('${scene}');`:`gradient('${scene[0]}','${scene[1]}');`
}
export const lookList=Object.entries(looks) as [LookId,Look][]
