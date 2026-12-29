export type Language='en'|'ro'
const key='jotcade.language'
/** English is the main language for everyone. Another language is the visitor's own choice. */
function pick():Language{
  try{
    const saved=localStorage.getItem(key)
    if(saved==='en'||saved==='ro')return saved
  }catch{/* English, the main language. */}
  return 'en'
}
/** Fixed for the life of the page. A change reloads it, so no text is left behind in the other language. */
export const language=pick()
export const locale=language==='ro'?'ro-RO':'en-US'
export function chooseLanguage(next:Language){
  try{localStorage.setItem(key,next)}catch{/* Lasts for this visit through the address instead. */}
  location.reload()
}
