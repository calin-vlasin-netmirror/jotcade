import type { CreativeState } from './physics'
import {allowsEffects,allowsMusic,type ProgramAudio} from './types'
import type {FreeFrame,ScoreTrack} from './free/api'
import type {AudioMap} from './audioProfile'
import {spatialNode,stageAudio,type StageEvents} from './stageAudio'

// Events come from the completed simulation tick, including scripted audio.
// Limit active voices independently of the number of script actions.
export function creativeSound(audio?:ProgramAudio,mixes:AudioMap=[]){
  const layers=stageAudio(audio,mixes)
  let channel=1,point:[number,number,number]|undefined
  let context:AudioContext|undefined,voices=0,volume=1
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
    amp.gain.setValueAtTime(.0001,t);amp.gain.linearRampToValueAtTime(gain*volume*channel,t+.005)
    amp.gain.exponentialRampToValueAtTime(.0001,t+duration)
    osc.type=wave
    const panner=point&&spatialNode(context,point)
    osc.connect(amp)
    if(panner){amp.connect(panner);panner.connect(context.destination)}else amp.connect(context.destination)
    voices++
    osc.onended=()=>{voices--;amp.disconnect();osc.disconnect();panner?.disconnect()}
    osc.start(t);osc.stop(t+duration)
  }
  function play(cue:string,status:string){
    // End-of-game feedback also runs on frames without a scripted cue.
    if(!allowsEffects(audio))return
    if(cue==='shot'){
      tone(369,41,.18,.19,0,'triangle');tone(1170,45,.079,.052,0,'sawtooth')
    }
    if(cue==='win'||status==='won')
      [440,554,659,880].forEach((f,i)=>tone(f,f,.39,.091,.105*i))
    if(cue==='power')tone(262,987,.51,.114,0,'triangle')
    if(cue==='jump')tone(153,508,.17,.085,0,'triangle')
    if(cue==='hit')tone(155,47,.11,.09,0,'square')
    if(cue==='heal'){tone(524,675,.18,.067);tone(786,1048,.21,.062,.1)}
    if(cue==='spark'){tone(1430,144,.11,.052);tone(950,216,.12,.048,.05)}
    if(cue==='step')tone(112,61,.065,.047,0,'triangle')
    if(cue==='engine')tone(56,116,.3,.04,0,'sawtooth')
    if(cue==='coin'){tone(987,987,.095,.08);tone(1320,1320,.23,.071,.072)}
    if(cue==='glass')for(let i=0;i<5;i++)tone(3000-i*89,311,.21,.036,i*.022,'triangle')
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
  // A beat follows the simulation clock, so a pause, a restore or a slow frame
  // never queues a backlog of notes. The same voice ceiling applies to effects.
  let lastBeat=-1,lastStyle='',lastStage=0
  function arrange(track:ScoreTrack|undefined,tick:number,stage=0){
    if(!track||!allowsMusic(audio))return
    const {style,intensity}=track
    const calm=style==='calm',battle=style==='battle'
    const period=calm?12:battle?6:8,beat=Math.floor(tick/period)
    if(beat===lastBeat&&style===lastStyle&&stage===lastStage)return
    lastBeat=beat;lastStyle=style;lastStage=stage
    const scale=calm?[0,7,12,16,14,7,16,19]:battle?[0,3,7,0,10,3,7,12]:[0,7,10,14,12,7,15,10]
    const offset=Math.max(0,stage-1)
    const key=[0,3,-2,5,2,-4,7][offset%7]
    const root=(calm?130.813:battle?82.407:110)*2**((key+[0,-5,-3,-7][Math.floor(beat/8)%4])/12)
    const lead=2*root*2**(scale[(beat+offset*3)%8]/12)
    if(beat%2===0||intensity>.4)tone(lead,lead,calm?.64:.24,.022+intensity*.016,0,calm?'sine':'triangle')
    if(beat%4===0)tone(root,root,period*.1,.047)
    if(intensity>.28&&beat%2===0)tone(116,36,.15,intensity*.055,0,'triangle')
    if(intensity>.7&&beat%2)tone(2360,980,.056,.012)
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
    close(){layers.dispose();void context?.close().catch(()=>{});context=undefined}}
}
