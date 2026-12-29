import type {Call,Cue,PlayCue,SoundScene} from './cues'
import {CharacterSpeech,footing,lineFor,soles} from './soundstage'
import {sq} from '../world'
import select from './sounds/select.aac'
import arrow from './sounds/arrow.aac'
import strike from './sounds/strike.aac'
import gold from './sounds/gold.aac'
import collapse from './sounds/collapse.aac'
import frost from './sounds/frost.aac'
import wind from './sounds/wind.aac'
import watch from './sounds/watch.aac'
import siege from './sounds/siege.aac'
import herald from './sounds/herald.aac'
import ember from './sounds/ember.aac'
import rift from './sounds/rift.aac'
import mend from './sounds/mend.aac'
import bark from './sounds/bark.aac'

const files={select,arrow,strike,gold,collapse,frost,wind,watch,siege,herald,ember,rift,mend,bark}
type Clip=keyof typeof files
const volume={select:.48,arrow:.54,strike:.34,gold:1.05,collapse:.83,frost:.56,wind:1.8,ember:.51,rift:.46,mend:.37,bark:.67,herald:1.12}
const gap={select:.07,arrow:.18,strike:.16,gold:.46,collapse:.92,frost:.21,ember:.25,rift:.27,mend:.54,bark:.31,herald:0}
const lines:Record<Call,number>={welcome:0,first:3.65,tower:7.1,danger:10.65,victory:14.2,defeat:17.65}
type Bed='watch'|'siege'|'wind'
/** Length of each loop. The file repeats its first moments at the end, so the join is seamless. */
const loops:Record<Bed,number>={wind:15,watch:30,siege:16.7}
const loopStart=.1
// Heard only after the first fight or announcement. They wait for the match to be on screen.
const later:Clip[]=['siege','herald']
const preference='jotcade.frostveil.muted'
export function savedMute(){
  try{return localStorage.getItem(preference)==='1'}catch{return false}
}

// One context per player instance, opened only inside a browser gesture.
// All sources are recorded Sound samples. No oscillators or synthetic fallback.
export class FrostAudio{
  readonly speech=new CharacterSpeech()
  private nextFoot=0
  private left=false
  private echo?:DelayNode
  private reflect?:GainNode
  private ctx?:AudioContext
  private output?:GainNode
  private beds=new Map<Bed,{source:AudioBufferSourceNode;gain:GainNode}>()
  private herald?:AudioBufferSourceNode
  private pressureUntil=0
  private intense=false
  private rest?:ReturnType<typeof setTimeout>
  private clips=new Map<Clip,Promise<AudioBuffer|undefined>>()
  private last=new Map<Cue,number>()
  private muted=savedMute()
  private battlefield=false
  private revision=0
  private active=new Set<AudioBufferSourceNode>()
  get silent(){return this.muted}

  unlock(){
    if(this.muted||document.hidden||typeof AudioContext==='undefined')return
    try{
      if(!this.ctx){
        const ctx=this.ctx=new AudioContext()
        this.output=ctx.createGain()
        this.output.gain.value=.85
        this.output.connect(ctx.destination)
        this.echo=ctx.createDelay(.5)
        this.echo.delayTime.value=.115
        this.reflect=ctx.createGain()
        this.reflect.gain.value=.025
        const stone=ctx.createBiquadFilter()
        stone.type='lowpass';stone.frequency.value=3200
        this.echo.connect(stone).connect(this.reflect).connect(this.output)
        this.syncWind()
      }
      if(this.ctx.state!=='running')void this.ctx.resume().catch(()=>{})
    }catch{/* Device audio can be unavailable. Gameplay remains independent. */}
  }
  private load(id:Clip){
    const ctx=this.ctx!
    const existing=this.clips.get(id)
    if(existing)return existing
    const pending=fetch(files[id]).then(response=>{
      if(!response.ok)throw Error('Sound asset unavailable')
      return response.arrayBuffer()
    }).then(bytes=>ctx.decodeAudioData(bytes)).catch(()=>{
      if(ctx===this.ctx)this.clips.delete(id)
      return undefined
    })
    this.clips.set(id,pending)
    return pending
  }
  private level(id:Bed){return id==='wind'?volume.wind:id==='siege'?(this.intense?.37:0):(this.intense?0:.32)}
  pressure(tick:number,combat:boolean){
    if(combat)this.pressureUntil=tick+42
    const intense=tick<this.pressureUntil
    if(intense===this.intense||!this.ctx)return
    this.intense=intense
    for(const [id,{gain}] of this.beds)gain.gain.setTargetAtTime(this.level(id),this.ctx.currentTime,.53)
  }
  private syncWind(){
    if(!this.ctx||!this.output||!this.battlefield||this.muted||document.hidden){
      for(const {source} of this.beds.values())source.stop()
      this.beds.clear()
      return
    }
    const ctx=this.ctx
    for(const id of Object.keys(files) as Clip[])if(!later.includes(id))void this.load(id)
    for(const id of ['wind','watch'] as const)this.bed(ctx,id)
    clearTimeout(this.rest)
    this.rest=setTimeout(()=>{
      if(this.ctx!==ctx||!this.battlefield||this.muted)return
      void this.load('herald')
      this.bed(ctx,'siege')
    },this.intense?0:5000)
  }
  private bed(ctx:AudioContext,id:Bed){
    void this.load(id).then(buffer=>{
      if(!buffer||this.ctx!==ctx||this.beds.has(id)||!this.battlefield||this.muted||document.hidden)return
      const gain=ctx.createGain()
      gain.gain.value=0
      gain.gain.setTargetAtTime(this.level(id),ctx.currentTime,.22)
      const loop=ctx.createBufferSource()
      this.beds.set(id,{source:loop,gain})
      loop.buffer=buffer;loop.loop=true
      loop.loopStart=loopStart;loop.loopEnd=loopStart+loops[id]
      loop.connect(gain).connect(this.output!)
      loop.onended=()=>{loop.disconnect();gain.disconnect()}
      loop.start(0,loopStart)
    })
  }
  movement(game:SoundScene,before:{x:number;y:number;alive:boolean;level:number;kills:number}){
    const ctx=this.ctx,me=game.me
    if(!ctx||this.muted||document.hidden||!this.battlefield)return
    if(!this.herald)this.speech.play(lineFor(game,before),me.hero)
    if(this.reflect&&game.state.tick%5===0){
      const close=game.view.units.some(u=>u.hp>0&&(u.kind==='core'||u.kind==='tower')&&sq(u,me)<119**2)
      this.reflect.gain.setTargetAtTime(close?.2:.032,ctx.currentTime,.16)
    }
    if(game.state.tick<this.nextFoot||!before.alive||!me.hp||sq(me,before)<1||sq(me,before)>225||game.speed>1)return
    this.nextFoot=game.state.tick+(me.haste?2:3)
    const [clip,rate,seconds]=soles[footing(game.state,me)]
    this.left=!this.left
    const revision=this.revision
    void this.load(clip).then(buffer=>{
      if(!buffer||this.ctx!==ctx||revision!==this.revision||this.active.size>=8)return
      const sample=ctx.createBufferSource(),gain=ctx.createGain(),now=ctx.currentTime
      sample.buffer=buffer;sample.playbackRate.value=rate*(this.left?.95:1.05)
      gain.gain.setValueAtTime(.0001,now)
      gain.gain.linearRampToValueAtTime(.115,now+.009)
      gain.gain.exponentialRampToValueAtTime(.0001,now+seconds)
      sample.connect(gain).connect(this.output!)
      this.active.add(sample)
      sample.onended=()=>{sample.disconnect();gain.disconnect();this.active.delete(sample)}
      sample.start(now,.03,seconds*sample.playbackRate.value)
    })
  }
  readonly play:PlayCue=(id,level=1,pan=0,rate=1,depth=0)=>{
    const ctx=this.ctx,revision=this.revision
    if(!ctx||this.muted||document.hidden||level<.045)return
    const sent=performance.now()
    const clip=id in lines?'herald':id as Exclude<Cue,Call>
    const ending=id==='victory'||id==='defeat'
    void this.load(clip).then(buffer=>{
      if(!buffer||this.ctx!==ctx||this.revision!==revision||this.muted||document.hidden)return
      if(performance.now()-sent>(clip==='herald'?3500:600))return
      const time=ctx.currentTime
      if(clip==='herald'){
        if(!ending&&(this.herald||time-(this.last.get(id)??-100)<(id==='danger'?25:5)))return
        this.herald?.stop()
      }else if(this.active.size>=9||time-(this.last.get(id)??-1)<gap[clip])return
      this.last.set(id,time)
      const gain=ctx.createGain(),source=ctx.createBufferSource()
      source.buffer=buffer
      source.playbackRate.value=rate
      gain.gain.value=volume[clip]*level
      const spatial=(pan||depth)&&typeof ctx.createPanner==='function'?ctx.createPanner():null
      source.connect(gain)
      if(spatial){
        spatial.panningModel='HRTF'
        spatial.rolloffFactor=0
        spatial.setPosition(pan,0,depth||-.25)
        gain.connect(spatial).connect(this.output!)
        if(this.echo)spatial.connect(this.echo)
      }
      else gain.connect(this.output!)
      this.active.add(source)
      source.onended=()=>{
        if(this.herald===source)this.herald=undefined
        source.disconnect();gain.disconnect();spatial?.disconnect();this.active.delete(source)
      }
      if(clip==='herald'){
        this.herald=source
        source.start(0,lines[id as Call],3.12)
      }else source.start()
    })
  }
  private hush(){
    this.speech.stop()
    this.nextFoot=0
    this.revision++
    for(const s of this.active)s.stop()
    this.active.clear()
    this.herald=undefined
    this.last.clear()
  }
  setBattle(active:boolean,keepTail=false){
    if(this.battlefield&&!active&&!keepTail)this.hush()
    this.battlefield=active
    this.syncWind()
  }
  reset(){
    this.hush()
    this.pressureUntil=0
    this.intense=false
    this.setBattle(false)
  }
  visibility=()=>{
    if(document.hidden)this.hush()
    this.syncWind()
  }
  toggle(){
    this.setMuted(!this.muted)
    try{localStorage.setItem(preference,this.muted?'1':'0')}catch{/* session only */}
    return this.muted
  }
  setMuted(value:boolean,gesture=true){
    if(this.muted===value)return
    this.muted=value
    if(this.muted)this.hush()
    else if(gesture){this.unlock();this.play('select')}
    this.syncWind()
  }
  dispose(){
    this.setBattle(false);this.hush()
    this.clips.clear()
    if(this.ctx)void this.ctx.close().catch(()=>{})
    this.ctx=undefined
    this.echo=undefined;this.reflect=undefined
    this.output=undefined
  }
}
