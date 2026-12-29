import type {ArenaState,Point} from '../types'
import type {SoundScene} from './cues'
import {sq} from '../world'
import {ultimateLevel} from '../units'
import {heroPattern} from './appearance'
import {teamCall} from '../tactics'
import {crossings} from '../bridges'

export function footing(state:ArenaState,p:Point){
  const bridge=crossings(state.paths).some((c,i)=>(state.advanced?.spans?.[i]??0)<=state.tick&&sq({x:c,y:c},p)<46**2)
  if(Math.abs(p.x-p.y)<38&&!bridge)return state.spec.theme==='ice'?'ice':'water'
  for(const path of state.paths)for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],x=b.x-a.x,y=b.y-a.y
    const t=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y||1)))
    if(sq(p,{x:a.x+x*t,y:a.y+y*t})<23**2)return 'stone'
  }
  return state.spec.weather==='snow'||state.spec.theme==='ice'?'snow':'earth'
}
export const soles={
  earth:['bark',.83,.11],stone:['strike',.73,.095],snow:['bark',1.4,.15],
  water:['mend',1.52,.16],ice:['frost',1.35,.12],
} as const
export function lineFor(game:SoundScene,previous:{alive:boolean;level:number;kills:number}){
  const me=game.me
  if(me.hp<=0||game.source||game.state.winner!==null)return ''
  if(me.kills>previous.kills)return ['One down. Keep moving.','Their line breaks.','The way is clear.'][heroPattern(me.hero)%3]
  if(!previous.alive)return 'Back in the fight.'
  if(me.level>=ultimateLevel(game.state.spec)&&previous.level<ultimateLevel(game.state.spec))return game.hero.abilities[3].name+' is ready.'
  if(game.state.tick%260===0)return teamCall(game.view,me.team===1?1:0)??''
  return ''
}

// Runtime accessibility option. Only installed local voices receive game text.
// Never send a player's microphone, match state or chat to a speech provider.
export class CharacterSpeech{
  current?:SpeechSynthesisUtterance
  last=-Infinity
  enabled=false
  get voices(){
    if(typeof speechSynthesis==='undefined'||typeof SpeechSynthesisUtterance==='undefined')return []
    return speechSynthesis.getVoices().filter(v=>v.localService&&/^en\b/i.test(v.lang))
  }
  play(text:string,id:string){
    if(!this.enabled||!text||performance.now()-this.last<7000)return
    const voices=this.voices
    if(!voices.length||speechSynthesis.speaking||speechSynthesis.pending)return
    const seed=heroPattern(id),line=new SpeechSynthesisUtterance(text)
    line.voice=voices[seed%voices.length]
    line.rate=.91+(seed%15)*.01;line.pitch=.82+((seed>>8)&15)*.024;line.volume=.55
    this.last=performance.now();this.current=line
    line.onend=line.onerror=()=>{if(this.current===line)this.current=undefined}
    speechSynthesis.speak(line)
  }
  stop(){
    if(this.current){this.current=undefined;speechSynthesis.cancel()}
    this.last=-Infinity
  }
}
