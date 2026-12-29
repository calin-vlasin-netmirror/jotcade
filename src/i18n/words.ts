import {useWords,type Words} from './translate'
import play from './ro.json'

// Players get the short list. Creator pages add the rest.
export async function load(path:string){
  const all:Words=play
  useWords(/^\/(?:$|play\/|explore|embed\/|terms$|privacy$)/.test(path)?all:{...all,...(await import('./ro-studio.json')).default as Words})
}
