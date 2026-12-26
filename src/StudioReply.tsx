import { Fragment, useMemo } from 'react'
import { ArrowUpRight, ChevronDown, Globe, Plus } from 'lucide-react'
import type { Message } from './studioChat'
import { readIdeas } from './studioIdeas'

type Props = {
  message:Message
  disabled:boolean
  onChoose:(idea:string)=>void
}

// Only the server's validated citation ranges become links. Ordinary chat
// text (including URLs or Markdown returned by a model) stays plain text.
export function StudioReply({message,disabled,onChoose}:Props) {
  const {text} = message
  const {citations=[],suggestions=[]} = useMemo(()=>readIdeas(message,text),[message,text])
  const sources = new Map(citations.map(source=>[source.url,source]))
  let offset = 0
  return <>
    <p dir="auto">{citations.map(({start,end,title,url})=>{
      const before=text.slice(offset,start)
      offset=end
      const hostname=new URL(url).hostname
      return <Fragment key={start}>{before}<a className="reply-citation" data-testid="studio-citation"
        href={url} target="_blank" rel="noopener noreferrer" title={title+' · '+hostname}
        aria-label={'Source '+text.slice(start,end)+' · '+title+' · '+hostname+' (opens in a new tab)'}>
        {text.slice(start,end)}
      </a></Fragment>
    })}{text.slice(offset)}</p>
    {sources.size>0 && <details className="reply-sources">
      <summary><Globe aria-hidden="true"/>Sources ({sources.size})<ChevronDown aria-hidden="true"/></summary>
      {Array.from(sources.values(),({title,url})=><a key={url} href={url} target="_blank" rel="noopener noreferrer">
        <span><bdi>{title}</bdi><small>{new URL(url).hostname}</small></span><ArrowUpRight aria-hidden="true"/>
      </a>)}
    </details>}
    {suggestions.length>0 && <div className="reply-suggestions" role="group" aria-label="Suggestions">
      <span>Add an idea to your prompt and edit it before sending.</span>
      {suggestions.map(({label,prompt},i)=><button key={i} data-testid="studio-suggestion"
        disabled={disabled} title={prompt} aria-description={prompt} onClick={()=>onChoose(prompt)}>
        <Plus aria-hidden="true"/><bdi>{label}</bdi>
      </button>)}
    </div>}
  </>
}
