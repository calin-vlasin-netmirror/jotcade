// Texts are written in English in the components. When another language is on,
// jsx-runtime.ts passes every visible string through here. A missing entry
// stays in English, so a new text can never break a page.
//
// Keys: "#" stands for a number, "{}" for a name or another text.
// Values: up to three plural forms separated by "|" (1, 2 to 19, 20 and more),
// chosen by the first number. "{}" keeps the name as it is, "{*}" translates it.
export type Words=Record<string,string>
type Pattern={test:RegExp;kinds:string[];value:string}
let exact:Map<string,string>|undefined
let patterns:Pattern[]=[]
const seen=new Map<string,string>()

const digits='\\d(?:[\\d.,]*\\d)?'
const numbers=new RegExp(digits,'g')
const quote=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
export function useWords(words:Words|undefined){
  seen.clear()
  patterns=[]
  exact=words&&new Map(Object.entries(words))
  for(const [key,value] of Object.entries(words??{})){
    // Only-number texts are found directly. The rest needs a comparison.
    if(!key.includes('{}')&&!(key.includes('#')&&/\d/.test(key)))continue
    const parts=key.split(/(#|\{\})/)
    patterns.push({value,kinds:parts.filter((_,i)=>i%2),
      test:new RegExp('^'+parts.map((p,i)=>i%2?p==='#'?'('+digits+')':'(.+?)':quote(p)).join('')+'$','s')})
  }
  // The most specific text wins.
  const weight=(p:Pattern)=>p.test.source.replace(/\(\.\+\?\)|\(\\d.*?\)\?\)/g,'').length
  patterns.sort((a,b)=>weight(b)-weight(a))
}
export const translating=()=>!!exact
/** 1 joc, 2 jocuri, 20 de jocuri. */
function form(value:string,first?:string){
  const forms=value.split('|')
  if(forms.length===1)return value
  const n=Number((first??'').replace(/[.,](?=\d{3}(?:\D|$))/g,'').replace(',','.'))
  const last=n%100
  return forms[Math.min(forms.length-1,n===1?0:!Number.isInteger(n)||n===0||last>=1&&last<=19?1:2)]
}
function fill(value:string,found:string[],names:string[]){
  let n=0,name=0
  return form(value,found[0]).replace(/#|\{\*?\}/g,x=>x==='#'?found[n++]??'#':x==='{}'?names[name++]??'':tr(names[name++]??''))
}
function find(text:string){
  const direct=exact!.get(text)
  if(direct!==undefined)return form(direct)
  const plain=exact!.get(text.replace(numbers,'#'))
  if(plain!==undefined)return fill(plain,text.match(numbers)??[],[])
  // Long texts are descriptions and messages, never a pattern.
  if(text.length<400)for(const {test,kinds,value} of patterns){
    const found=test.exec(text)?.slice(1)
    // Half a sentence in each language is worse than one in English.
    // A date such as "29 ian. 2027" is one part, not two sentences.
    if(found&&!found.some((part,i)=>kinds[i]!=='#'&&(/[.!?] (?!\d)/.test(part)||/^[a-z]+ [a-z]/.test(part)&&tr(part)===part)))return fill(value,found.filter((_,i)=>kinds[i]==='#'),found.filter((_,i)=>kinds[i]!=='#'))
  }
}
/** The text in the chosen language. Spaces around it stay. */
export function tr(text:string):string{
  if(!exact)return text
  if(!/[A-Za-z]/.test(text))return /^\s*\d{1,3}(,\d{3})+\s*$/.test(text)?text.replaceAll(',','.'):text
  const known=seen.get(text)
  if(known!==undefined)return known
  const body=text.trim(),found=find(body.replace(/\s+/g,' ')),start=text.indexOf(body)
  const result=found===undefined?text:text.slice(0,start)+found+text.slice(start+body.length)
  if(seen.size>4000)seen.clear()
  seen.set(text,result)
  return result
}
/** For texts that may be a creator's own: only a complete match is replaced. */
export const known=(text:string)=>exact?.get(text)??text
