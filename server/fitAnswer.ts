type Schema={type?:string|string[];enum?:unknown[];anyOf?:Schema[];properties?:Record<string,Schema>;required?:string[]
  items?:Schema;pattern?:string;minimum?:number;maximum?:number;maxItems?:number}
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
// Only free text with a maximum length. An id, a color or a state path that
// breaks its pattern cannot be repaired by cutting it.
const bounded=/^\^(?:\\S)?\[(\^[^\]]*|\\s\\S)\]\{\d+,(\d+)\}\$$/

function matches(schema:Schema,value:unknown):boolean{
  if(schema.anyOf)return schema.anyOf.some(option=>matches(option,value))
  if(schema.enum)return schema.enum.includes(value)
  const types=[schema.type].flat()
  const type=value===null?'null':Array.isArray(value)?'array':typeof value
  if(!types.some(t=>t===type||t==='integer'&&type==='number'))return false
  return !record(value)||(schema.required??[]).every(key=>Object.hasOwn(value,key))&&
    Object.entries(schema.properties??{}).every(([key,part])=>!part.enum||part.enum.includes(value[key]))
}
/** Cut at the end of a sentence when one is near the limit, otherwise after a whole word. */
export function shorten(text:string,limit:number){
  if(text.length<=limit)return text
  const cut=text.slice(0,limit+1)
  const sentence=Math.max(...['. ','! ','? ','.\n'].map(end=>cut.lastIndexOf(end)))
  if(sentence>=limit*.6)return cut.slice(0,sentence+1)
  const word=cut.search(/\s\S*$/)
  return text.slice(0,word>=limit*.6?word:limit).replace(/[\s,;:([-]+$/,'')
}
function fitText(text:string,pattern:string){
  if(new RegExp(pattern).test(text))return text
  const [,excluded,limit]=pattern.match(bounded)??[]
  if(!limit)return text
  let clean=text.trim()
  if(/\\[rn]/.test(excluded))clean=clean.replace(/\s+/g,' ')
  if(excluded.includes('<'))clean=clean.replace(/[<>]/g,'')
  const first=pattern.startsWith('^\\S')?1:0
  const fitted=shorten(clean,Number(limit)+first)
  return new RegExp(pattern).test(fitted)?fitted:text
}

/** Claude reads lengths, ranges and list sizes as advice, while OpenAI enforces them.
 * A plan must not be lost over one long sentence, so bring those values back to the
 * limit. Anything else that breaks the schema stays as it is for the caller to reject.
 * `whole` names lists that keep every item. Numbers that are references are not `ranges`. */
export function fitAnswer<T>(schema:object,value:T,{whole=[],ranges=true}:{whole?:readonly string[];ranges?:boolean}={}):T{
  const fit=(rule:Schema,item:unknown,name=''):unknown=>{
    if(rule.anyOf){
      const option=rule.anyOf.find(choice=>matches(choice,item))
      return option?fit(option,item,name):item
    }
    if(typeof item==='string')return rule.pattern?fitText(item,rule.pattern):item
    if(typeof item==='number'){
      if(!ranges)return item
      const near=Math.min(rule.maximum??Infinity,Math.max(rule.minimum??-Infinity,item))
      return [rule.type].flat().includes('integer')&&Number.isFinite(near)?Math.round(near):near
    }
    if(Array.isArray(item)){
      const list=whole.includes(name)?item:item.slice(0,rule.maxItems)
      return rule.items?list.map(entry=>fit(rule.items!,entry)):list
    }
    if(!record(item))return item
    return Object.fromEntries(Object.entries(item).map(([key,part])=>
      [key,rule.properties?.[key]?fit(rule.properties[key],part,key):part]))
  }
  return fit(schema as Schema,value) as T
}
export const answerSchema=(body:string):object=>JSON.parse(body).text.format.schema
