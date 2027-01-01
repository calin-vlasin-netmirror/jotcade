import {type ArenaSpec,type ArtDirection,type Hero,type HeroDesign} from './types'

const palette={forest:'#6fe2b2',ice:'#83dafa',volcanic:'#ff8053',desert:'#ffbc63',neon:'#b884ff'}
export const styleNames:Record<ArtDirection['style'],string>={
  medieval:'Realistic medieval',dark:'Dark fantasy',cinematic:'Cinematic fantasy',stylized:'Stylized realism',
  cyberpunk:'Cyberpunk',scifi:'Sci-fi',anime:'Anime',painted:'Hand-painted',custom:'Custom',
}
export function direction(spec:ArenaSpec):ArtDirection{
  return spec.art??{style:spec.theme==='neon'?'cyberpunk':'cinematic',palette:palette[spec.theme],
    landscape:'crossing',settlement:'citadel',intensity:68,wildlife:true,bridges:false,weatherEffects:false}
}
export function outfit(h:Hero):HeroDesign{
  const weapon={warden:'hammer',assassin:'daggers',ranger:'bow',mage:'staff',support:'staff'} as const
  return h.design??{armor:h.appearance==='dragon'?'scales':h.role==='warden'?'plate':h.role==='mage'||h.role==='support'?'robes':'leather',
    weapon:h.appearance==='dragon'?'claws':weapon[h.role],accent:h.color,cape:h.role!=='assassin'&&h.appearance!=='dragon',scale:1}
}

// Only the accent color is retained. Do not upload the reference image or its metadata.
export function paletteFromPixels(pixels:Uint8ClampedArray){
  const colors=new Map<number,number[]>()
  for(let i=0;i<pixels.length;i+=4){
    const [r,g,b,a]=[pixels[i],pixels[i+1],pixels[i+2],pixels[i+3]]
    if(a<160)continue
    const key=((r>>5)<<6)|((g>>5)<<3)|(b>>5)
    const sum=colors.get(key)??[0,0,0,0,0]
    sum[0]+=r;sum[1]+=g;sum[2]+=b;sum[3]++
    sum[4]+=1+(Math.max(r,g,b)-Math.min(r,g,b))*.12
    colors.set(key,sum)
  }
  const dominant=[...colors.values()].sort((a,b)=>b[4]-a[4])[0]
  if(!dominant)throw Error('Choose an image with visible colors.')
  return '#'+dominant.slice(0,3).map(c=>Math.round(c/dominant[3]).toString(16).padStart(2,'0')).join('')
}
/** Own models and texts of heroes that left the roster go with them. */
export function pruneSlots(spec:ArenaSpec){
  const next={...spec}
  const slots=Object.entries(spec.modelSlots??{}).filter(([,id])=>spec.heroes.includes(id))
  const cast=Object.entries(spec.cast??{}).filter(([id])=>spec.heroes.includes(id))
  if(slots.length)next.modelSlots=Object.fromEntries(slots)
  else delete next.modelSlots
  if(cast.length)next.cast=Object.fromEntries(cast)
  else delete next.cast
  return next
}
