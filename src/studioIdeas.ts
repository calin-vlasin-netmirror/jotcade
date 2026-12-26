export type Suggestion={label:string;prompt:string}
export type Citation={url:string;title:string;start:number;end:number}
export type StudioIdeas={suggestions?:Suggestion[];citations?:Citation[]}

// Only explicit requests start a billable lookup. Merely naming a game,
// asking for ideas, or putting the word "web" in a game title is not enough.
export function requestsResearch(prompt:string){
  const s=prompt.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[-‐‑–—]/g,' ').replace(/\s+/g,' ')
  if(/\b(?:without|no|skip|avoid|do not|don['’]?t|never|fara|nu)\b.{0,36}\b(?:search\w*|brows\w*|look up|research|web|online|internet|net|caut\w*|documenta\w*|verifica)\b/.test(s))return false
  const lookup=String.raw`(?:research|cauta\w*|cautare|cauti|studiaza|verifica\w*|gaseste|documenteaza\w*|inspira\w*|exploreaza|uita te|vezi|search(?:ing)?|look up|look for|find|check|browse|consult|use|foloseste)`
  const web=String.raw`\b(?:pe (?:net|internet|web)|de pe (?:net|internet|web)|online|the internet|the web|on the web|web search|google)\b`
  return new RegExp('\\b'+lookup+'\\b[^.!?\\n]{0,80}'+web).test(s)||
    /\b(?:fa(?: mi)? (?:un |o )?research|do (?:some )?(?:web )?research|research (?:the |how |some |on |about )|search (?:online|the web)|web (?:search|research)|browse (?:online|for)|search for sources|cauta surse|google it)\b/.test(s)||
    /^(?:please )?(?:look up|research|google)\s+\S/.test(s)
}

const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const clean=(s:unknown,max:number):s is string=>typeof s==='string'&&!!s.trim()&&s.length<=max&&
  !/[\p{Cc}\p{Cf}<>\x60]|(?:https?:\/\/|www\.|javascript:|data:)/iu.test(s)

export function safeSource(url:unknown){
  if(typeof url!=='string'||url.length>800||!/^(?:https:\/\/)/i.test(url)||/[\s\\<>"\p{Cc}\p{Cf}]/u.test(url))return
  try{
    const u=new URL(url)
    if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||
      !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)||
      /\.(?:localhost|local|internal|lan|home|onion)$/i.test(u.hostname))return
    if(u.href.length<=800)return u.href
  }catch{ /* Invalid provider metadata is never a link. */ }
}

// Validate the same metadata at the service boundary, when saving a turn
// and in the UI. Only exact bracketed markers can become clickable links.
export function readIdeas(input:unknown,reply:string):StudioIdeas{
  if(!record(input))return {}
  const result:StudioIdeas={}
  if(Array.isArray(input.suggestions)){
    const suggestions:Suggestion[]=[]
    for(const item of input.suggestions.slice(0,3)){
      if(!record(item)||!clean(item.label,56)||!clean(item.prompt,420))continue
      const label=item.label.trim(),prompt=item.prompt.trim()
      if(!suggestions.some(s=>s.label.toLowerCase()===label.toLowerCase()||s.prompt===prompt))suggestions.push({label,prompt})
    }
    if(suggestions.length)result.suggestions=suggestions
  }
  if(Array.isArray(input.citations)&&typeof reply==='string'){
    const citations:Citation[]=[]
    for(const item of input.citations.slice(0,6)){
      if(!record(item))continue
      const {title,start,end}=item,url=safeSource(item.url)
      if(url&&clean(title,120)&&typeof start==='number'&&Number.isSafeInteger(start)&&typeof end==='number'&&
        Number.isSafeInteger(end)&&start>=0&&end<=reply.length&&/^\[[1-6]\]$/.test(reply.slice(start,end))&&
        !citations.some(c=>c.start===start))citations.push({title:title.trim(),url,start,end})
    }
    if(citations.length)result.citations=citations.sort((a,b)=>a.start-b.start)
  }
  return result
}
