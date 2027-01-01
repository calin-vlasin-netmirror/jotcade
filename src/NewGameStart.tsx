import {useEffect,useRef,useState,type CSSProperties} from 'react'
import {ArrowLeft,ChevronDown,Dices,PencilLine,Sparkles} from 'lucide-react'
import {Modal} from './ui'
import {CoinQuote} from './CoinQuote'
import {heldNote,type Quote} from './coins'
import {tr} from './i18n/translate'
import {begin,cardPictures,firstKinds,kindOf,kinds,optionsFor,ownWords,pictureColumns,pictureOf,placeOf,places,question,requestOf,sentence,wordPictures,type Choice,type Option,type Slot} from './newGame'
import cards from './new-game-cards.webp'
import words from './new-game-words.webp'
import './new-game.css'

/** What has been chosen so far. Studio keeps it, so nothing is lost on the way back from the written page. */
export type Picks={kind?:string;choice?:Choice}
type Props={
  step:number;go:(step:number)=>void
  picks:Picks;pick:(next:Picks,request:string)=>void
  send:()=>void;write:()=>void;getCoins?:()=>void
  ready:boolean;direct:boolean;starting:boolean;quote?:Quote
  /** What went wrong, and why nothing can start at all. Too few coins are already in the price. */
  problem?:string;reason?:string
  /** Opens a chat whose preview was not saved. */
  resume?:()=>void
}
function Picture({name,small}:{name:string;small?:boolean}){
  const list=small?wordPictures:cardPictures,at=list.indexOf(name),rows=Math.ceil(list.length/pictureColumns)
  const style:CSSProperties={backgroundImage:`url(${small?words:cards})`,backgroundSize:pictureColumns*100+'% '+rows*100+'%',
    backgroundPosition:at%pictureColumns/(pictureColumns-1)*100+'% '+Math.floor(at/pictureColumns)/Math.max(1,rows-1)*100+'%'}
  return at<0?null:<i className="new-picture" data-name={name} aria-hidden="true" style={style}/>
}
const sky=([top,bottom]:[string,string])=>({'--sky':top,'--ground':bottom} as CSSProperties)
const any=<T,>(list:readonly T[])=>list[Math.floor(Math.random()*list.length)]

export function NewGame({step,go,picks,pick,send,write,getCoins,ready,direct,starting,quote,problem,reason,resume}:Props){
  const [all,showAll]=useState(()=>kinds.findIndex(k=>k.id===picks.kind)>=firstKinds)
  const [open,setOpen]=useState<Slot>()
  const heading=useRef<HTMLHeadingElement>(null),shown=useRef(step),more=useRef<HTMLDivElement>(null)
  const {choice}=picks
  // A screen reader hears the next question, and the keyboard starts there.
  useEffect(()=>{if(shown.current!==step){shown.current=step;window.scrollTo({top:0,behavior:'instant'});heading.current?.focus({preventScroll:true})}},[step])
  const settle=(next:Choice)=>pick({kind:next.kind,choice:next},requestOf(next))
  const short=!!quote&&quote.have!==undefined&&!quote.tier,wait=!!quote&&short&&!!heldNote(quote.start,quote.have,quote.held)
  const said=problem||(short?undefined:reason)
  return <main className="new-game">
    <div className="new-game-top">
      {step>0?<button type="button" className="new-link" onClick={()=>go(step-1)} disabled={starting}><ArrowLeft aria-hidden="true"/>Back</button>:<span/>}
      <ol aria-label={`Step ${step+1} of 3`}>{[0,1,2].map(n=><li key={n} data-on={n<=step||undefined}/>)}</ol>
    </div>
    <h1 ref={heading} tabIndex={-1}>{step===0?'What do you want to play?':step===1?'Where does it happen?':'Here’s your game'}</h1>
    {step===0&&<>
      <div className="new-cards" ref={more}>
        {kinds.slice(0,all?undefined:firstKinds).map(k=><button type="button" key={k.id} aria-pressed={picks.kind===k.id} style={sky(k.sky)}
          onClick={()=>{pick({kind:k.id,choice:choice&&choice.kind===k.id?choice:undefined},choice&&choice.kind===k.id?requestOf(choice):'');go(1)}}>
          <Picture name={k.picture}/><b>{k.name}</b></button>)}
      </div>
      <div className="new-foot">
        <button type="button" className="new-link" onClick={write}><PencilLine aria-hidden="true"/>I’d rather write it</button>
        {!all&&<button type="button" className="new-link strong" onClick={()=>{showAll(true);requestAnimationFrame(()=>
          more.current?.querySelectorAll('button')[firstKinds]?.focus())}}>More kinds</button>}
      </div>
      {resume&&<div className="studio-resume" role="status"><strong>There’s an unsaved preview in another chat.</strong>
        <button type="button" className="outline" onClick={resume}>Open previous chat</button></div>}
    </>}
    {step===1&&<>
      <div className="new-cards">
        {places.map(p=><button type="button" key={p.id} aria-pressed={choice?.place===p.id} style={sky(p.sky)}
          onClick={()=>{settle(choice?.place===p.id?choice:{...begin(picks.kind??kinds[0].id,p.id),extra:choice?.extra??''});go(2)}}>
          <Picture name={p.picture}/><b>{p.name}</b></button>)}
      </div>
      <div className="new-foot"><span/>
        <button type="button" className="new-link strong" onClick={()=>{settle({...begin(picks.kind??kinds[0].id,any(places).id,any),extra:choice?.extra??''});go(2)}}>
          <Dices aria-hidden="true"/>Surprise me</button>
      </div>
    </>}
    {step===2&&choice&&<div className="new-last">
      <div className="new-scene" style={sky(placeOf(choice.place).sky)}>
        <Picture small name={placeOf(choice.place).picture}/>
        <Picture small name={pictureOf(choice,'hero')??''}/>
        <Picture small name={pictureOf(choice,'foe')??''}/>
      </div>
      <p className="new-sentence">{sentence(choice).map((part,i)=>typeof part==='string'?<bdi key={i}>{part}</bdi>:
        <button type="button" key={i} aria-haspopup="dialog" disabled={starting} aria-label={tr(question(choice,part.slot))+' '+part.text} onClick={()=>setOpen(part.slot)}>
          <Picture small name={pictureOf(choice,part.slot)??''}/><bdi>{part.text}</bdi><ChevronDown aria-hidden="true"/></button>)}</p>
      <label className="new-extra"><span>Anything else?</span>
        <textarea rows={2} maxLength={400} dir="auto" value={choice.extra} disabled={starting} placeholder="For example: the arrows are on fire"
          onChange={e=>settle({...choice,extra:e.target.value})}/></label>
      <div className="new-send">
        {short&&!wait?<button type="button" className="primary" onClick={getCoins}>Get coins</button>:
          <button type="button" className="primary" disabled={!ready||starting||wait} onClick={send}><Sparkles aria-hidden="true"/>{starting?'Starting…':direct||!ready||wait?'Create game':'Continue'}</button>}
        {said&&<p role="alert" className="new-problem">{said}</p>}
        <div className="new-foot">
          <Price quote={quote} getCoins={getCoins}/>
          <button type="button" className="new-link" onClick={write} disabled={starting}>See the full text</button>
        </div>
      </div>
      {open&&<WordChoice key={open} choice={choice} slot={open} close={()=>setOpen(undefined)} take={text=>{settle({...choice,[open]:text});setOpen(undefined)}}/>}
    </div>}
  </main>
}
const count=(n:number)=>n.toLocaleString('en')
/** One line, because the size and the model were not chosen here. */
function Price({quote,getCoins}:{quote?:Quote;getCoins?:()=>void}){
  if(!quote||quote.have===undefined)return <span/>
  const {tier,wanted,most,start,have,held}=quote,wait=heldNote(start,have,held)
  if(!tier)return <p>{`Needs ${count(start)} coins to start. You have ${count(have)}.`}{wait&&' '+wait}</p>
  if(tier!==wanted)return <CoinQuote quote={quote} getCoins={getCoins}/>
  return <p>{have<most?`Up to ${count(most)} coins. You have ${count(have)}.`:`Up to ${count(most)} coins`}</p>
}
function WordChoice({choice,slot,close,take}:{choice:Choice;slot:Slot;close:()=>void;take:(text:string)=>void}){
  const options=optionsFor(choice,slot),listed=options.some(option=>option.text===choice[slot])
  const [own,setOwn]=useState(listed?'':choice[slot])
  const pictures=options.some(option=>option.picture)
  return <Modal title={question(choice,slot)} close={close}>
    <div className={pictures?'new-words with-pictures':'new-words'} style={sky(pictures?slot==='hero'?kindOf(choice.kind).sky:placeOf(choice.place).sky:['#0000','#0000'])}>
      {options.map(({text,picture}:Option)=><button type="button" key={text} aria-pressed={choice[slot]===text} onClick={()=>take(text)}>
        {pictures&&<span>{picture&&<Picture small name={picture}/>}</span>}<b>{text}</b></button>)}
    </div>
    {ownWords(slot)&&<form className="new-own" onSubmit={e=>{e.preventDefault();const text=own.replace(/[{}\s]+/g,' ').trim();if(text)take(text)}}>
      <label>Or in your own words<input dir="auto" maxLength={60} value={own} onChange={e=>setOwn(e.target.value)}/></label>
      <button className="outline" disabled={!own.trim()}>Use</button>
    </form>}
  </Modal>
}
