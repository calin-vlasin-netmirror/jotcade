export type Language='en'|'ro'
const key='jotcade.language'
function pick():Language{
  try{
    const saved=localStorage.getItem(key)
    if(saved==='en'||saved==='ro')return saved
  }catch{/* The browser's own language decides. */}
  return typeof navigator!=='undefined'&&navigator.language?.toLowerCase().startsWith('ro')?'ro':'en'
}
/** Fixed for the life of the page. A change reloads it, so no text is left behind in the other language. */
export const language=pick()
export const locale=language==='ro'?'ro-RO':'en-US'
export function chooseLanguage(next:Language){
  try{localStorage.setItem(key,next)}catch{/* Lasts for this visit through the address instead. */}
  location.reload()
}
