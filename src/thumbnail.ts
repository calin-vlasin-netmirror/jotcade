import rooftop from './featured/rooftop-rush.webp'
import patrol from './featured/pulse-patrol.webp'
import petal from './featured/petal-post.webp'
import reef from './featured/pearlbound.webp'

export const smallArt:Record<string,string>={
  'rooftop-rush':rooftop,'pulse-patrol':patrol,'petal-post':petal,pearlbound:reef,
}

export function thumbnail(slug:string,sizes:string){
  const src='/brand/'+slug+'-hd.webp'
  return Object.hasOwn(smallArt,slug)?{sizes,srcSet:smallArt[slug]+' 576w, '+src+' 1178w',src}:{src}
}
