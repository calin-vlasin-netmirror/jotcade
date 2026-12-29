import type { CreativeState } from './physics'
import {allowsEffects,allowsMusic,type ProgramAudio} from './types'
import type {FreeFrame,ScoreTrack} from './free/api'
import type {AudioMap} from './audioProfile'
import {spatialNode,stageAudio,type StageEvents} from './stageAudio'
import {band} from './band'
import {composer,type Score} from './score'

// Events come from the completed simulation tick, including scripted audio.
// Limit active voices independently of the number of script actions.
export function creativeSound(audio?:ProgramAudio,mixes:AudioMap=[],score:Score=composer('adventure','')){
  const layers=stageAudio(audio,mixes)
  let channel=1,point:[number,number,number]|undefined
  let context:AudioContext|undefined,voices=0,volume=1,plays=0
  let music:ReturnType<typeof band>|undefined,noise:AudioBuffer|undefined
  function unlock(){
    if(audio==='silent')return
    try{
      context??=new AudioContext()
      if(context.state!=='running')void context.resume().catch(()=>{})
    }catch{/* Sound is optional. */}
  }
  function tone(a:number,b:number,duration:number,gain:number,delay=0,wave:OscillatorType='sine'){
    if(!context||context.state!=='running'||voices>=12||volume===0||channel===0)return
    const osc=context.createOscillator(),amp=context.createGain()
    const t=context.currentTime+delay
    osc.frequency.setValueAtTime(a,t);osc.frequency.exponentialRampToValueAtTime(b,t+duration)
    amp.gain.value=0;amp.gain.setValueAtTime(.0001,t);amp.gain.linearRampToValueAtTime(gain*volume*channel,t+.005)
    amp.gain.exponentialRampToValueAtTime(.0001,t+duration)
    osc.type=wave
    const panner=point&&spatialNode(context,point)
    osc.connect(amp)
    if(panner){amp.connect(panner);panner.connect(context.destination)}else amp.connect(context.destination)
    voices++
    osc.onended=()=>{voices--;amp.disconnect();osc.disconnect();panner?.disconnect()}
    osc.start(t);osc.stop(t+duration)
  }
  /** A burst of filtered noise: the body of a hit, a blast or a swing. */
  function rush(from:number,to:number,duration:number,gain:number,delay=0){
    if(!context||context.state!=='running'||voices>=12||volume===0||channel===0)return
    try{
      const source=context.createBufferSource(),filter=context.createBiquadFilter(),amp=context.createGain()
      if(!noise){
        noise=context.createBuffer(1,context.sampleRate,context.sampleRate)
        const data=noise.getChannelData(0)
        let seed=90001
        for(let i=0;i<data.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=seed/2147483648-1}
      }
      const t=context.currentTime+delay,panner=point&&spatialNode(context,point)
      source.buffer=noise
      filter.type='bandpass';filter.Q.value=.8
      filter.frequency.setValueAtTime(from,t);filter.frequency.exponentialRampToValueAtTime(to,t+duration)
      amp.gain.value=0;amp.gain.setValueAtTime(.0001,t);amp.gain.linearRampToValueAtTime(gain*volume*channel,t+.004)
      amp.gain.exponentialRampToValueAtTime(.0001,t+duration)
      source.connect(filter);filter.connect(amp)
      if(panner){amp.connect(panner);panner.connect(context.destination)}else amp.connect(context.destination)
      voices++
      source.onended=()=>{voices--;amp.disconnect();filter.disconnect();source.disconnect();panner?.disconnect()}
      // Another place in the noise each time, so repeated hits differ.
      source.start(t,(plays*.137)%.5,duration+.02)
    }catch{/* The tone alone still marks the event. */}
  }
  function play(cue:string,status:string){
    // End-of-game feedback also runs on frames without a scripted cue.
    if(!allowsEffects(audio))return
    // Repeated effects never sound exactly the same.
    const vary=cue?1+((plays++*7)%5-2)*.022:1
    if(cue==='shot'){
      tone(369*vary,41,.18,.17,0,'triangle');tone(1170*vary,45,.079,.045,0,'sawtooth');rush(3200*vary,500,.1,.1)
    }
    if(cue==='win'||status==='won')
      [440,554,659,880].forEach((f,i)=>tone(f,f,.39,.091,.105*i))
    if(cue==='power')tone(262,987,.51,.114,0,'triangle')
    if(cue==='jump')tone(153*vary,508*vary,.17,.085,0,'triangle')
    if(cue==='hit'){tone(155*vary,47,.12,.1,0,'triangle');rush(1500*vary,260,.12,.21)}
    if(cue==='boom'){tone(118*vary,31,.62,.2,0,'triangle');rush(900*vary,70,.55,.34);rush(2600,300,.16,.12)}
    if(cue==='swing')rush(600*vary,2300,.13,.12)
    if(cue==='click')tone(760*vary,520,.045,.05,0,'triangle')
    if(cue==='heal'){tone(524,675,.18,.067);tone(786,1048,.21,.062,.1)}
    if(cue==='spark'){tone(1430*vary,144,.11,.052);tone(950*vary,216,.12,.048,.05);rush(4200,900,.09,.06)}
    if(cue==='step'){tone(112*vary,61,.065,.04,0,'triangle');rush(420*vary,180,.06,.05)}
    if(cue==='engine')tone(56,116,.3,.04,0,'sawtooth')
    if(cue==='coin'){tone(987*vary,987*vary,.095,.08);tone(1320*vary,1320*vary,.23,.071,.072)}
    if(cue==='glass'){for(let i=0;i<4;i++)tone((3000-i*189)*vary,311,.21,.034,i*.022,'triangle');rush(5200,1900,.2,.12)}
    if(cue==='alarm'){
      tone(489,711,.21,.079,0,'triangle');tone(489,711,.21,.079,.23,'triangle')
    }
    if(status==='lost')tone(164,49,.98,.09,0,'triangle')
  }
  function update(s:CreativeState,prior:CreativeState){
    if(s.status==='running'&&s.music==='battle')arrange({style:s.music,intensity:.62},s.tick)
    else if(prior.music)lastBeat=-1
    const cue=s.cueAt>prior.tick?s.cue:''
    play(cue,s.status)
    if(cue!=='shot'&&s.shotAt>prior.tick)play('shot','running')
    if(cue!=='alarm'&&s.entities.some((e,i)=>e.alert&&!prior.entities[i]?.alert))play('alarm','running')
    if(s.kills>prior.kills)tone(105,22,.55,.14,0,'sawtooth')
    if(s.hurtAt>prior.tick)tone(119,39,.39,.11,0,'square')
    if(prior.reload&&!s.reload)tone(1050,253,.13,.04,0,'triangle')
    if(s.vy>2&&prior.vy<=0)tone(132,244,.21,.071)
  }
  // A step follows the simulation clock, so a pause, a restore or a slow frame
  // never queues a backlog of notes. Effects keep their own voices.
  let lastBeat=-1,lastStyle='',lastStage=0,position=-1,due=0
  function arrange(track:ScoreTrack|undefined,tick:number,stage=0){
    if(!track||!allowsMusic(audio))return
    const {style}=track,period=score.period(style),beat=Math.floor(tick/period)
    if(beat===lastBeat&&style===lastStyle&&stage===lastStage)return
    lastBeat=beat;lastStyle=style;lastStage=stage
    // A change of energy continues the tune instead of starting it again.
    position++
    if(!context||context.state!=='running'||volume===0||channel===0)return
    music??=band(context)
    // Frames arrive a little early or late. Keep an even beat while they do.
    const step=period/30,now=context.currentTime,next=due+step
    due=next>=now&&next<now+step*1.2?next:now+.02
    music.play(score,score.notes(position,track,stage),due,step,volume*channel)
  }
  function frame(next:FreeFrame,event:StageEvents,locale:string){
    if(context?.state!=='running'||!volume)return
    const mix=layers.mix(context,next,event,locale,volume)
    try{
      channel=mix.effects;point=mix.point
      play(event.cue,next.status)
      channel=mix.music;point=undefined
      if(next.status==='running')arrange(mix.track,next.tick,mix.variant)
    }finally{channel=1;point=undefined}
  }
  return {unlock,update,play,arrange,frame,level(value:number){
      volume=Math.max(0,Math.min(1,value))
      if(!volume)layers.quiet()
    },
    suspend(){layers.quiet();void context?.suspend().catch(()=>{})},
    close(){layers.dispose();music?.close();void context?.close().catch(()=>{});context=undefined;music=undefined;noise=undefined}}
}
