import type {Note,Score,Timbre} from './score'

const waves:Record<Timbre,OscillatorType>={soft:'sine',pluck:'triangle',chip:'square',brass:'sawtooth',bell:'sine',string:'sawtooth'}
// Bright waves carry more energy. Level them so a genre does not change the volume.
const levels:Record<Timbre,number>={soft:1.1,pluck:1,chip:.42,brass:.4,bell:.95,string:.36}
/** Room for a full bar of chords, melody and drums. Later notes are dropped, never queued. */
export const maxMusicVoices=22

/** Plays the notes of a score. Every optional node falls back to a direct connection. */
export function band(ctx:AudioContext){
  let voices=0,noise:AudioBuffer|undefined
  const bus=ctx.createGain()
  let input:AudioNode=bus
  try{
    // Drums and a chord on the same beat may not clip on a phone speaker.
    const squeeze=ctx.createDynamicsCompressor()
    squeeze.threshold.value=-20;squeeze.ratio.value=4
    bus.connect(squeeze);squeeze.connect(ctx.destination)
    const echo=ctx.createDelay(1),back=ctx.createGain(),soft=ctx.createBiquadFilter()
    echo.delayTime.value=.31;back.gain.value=.24
    soft.type='lowpass';soft.frequency.value=2100
    const send=ctx.createGain()
    send.connect(bus)
    send.connect(echo);echo.connect(soft);soft.connect(back);back.connect(echo);back.connect(bus)
    input=send
  }catch{input=bus;try{bus.connect(ctx.destination)}catch{/* Music is optional. */}}
  function hiss(){
    if(noise)return noise
    noise=ctx.createBuffer(1,Math.round(ctx.sampleRate*.4),ctx.sampleRate)
    const data=noise.getChannelData(0)
    let seed=7919
    for(let i=0;i<data.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=seed/2147483648-1}
    return noise
  }
  function envelope(at:number,length:number,peak:number,attack:number,out:AudioNode){
    const amp=ctx.createGain()
    // A fresh node starts at full volume. Without this the first sample clicks.
    amp.gain.value=0
    amp.gain.setValueAtTime(.0001,at)
    amp.gain.linearRampToValueAtTime(peak,at+attack)
    amp.gain.exponentialRampToValueAtTime(.0001,at+length)
    amp.connect(out)
    return amp
  }
  function sing(frequency:number,wave:OscillatorType,at:number,length:number,peak:number,attack:number,out:AudioNode,cut?:number,to?:number){
    if(voices>=maxMusicVoices)return
    const osc=ctx.createOscillator(),amp=envelope(at,length,peak,attack,out)
    osc.type=wave
    osc.frequency.setValueAtTime(frequency,at)
    if(to)osc.frequency.exponentialRampToValueAtTime(to,at+length)
    let filter:BiquadFilterNode|undefined
    if(cut)try{
      filter=ctx.createBiquadFilter()
      filter.type='lowpass';filter.frequency.value=cut
      osc.connect(filter);filter.connect(amp)
    }catch{filter=undefined;osc.connect(amp)}
    else osc.connect(amp)
    voices++
    osc.onended=()=>{voices--;amp.disconnect();filter?.disconnect();osc.disconnect()}
    osc.start(at);osc.stop(at+length+.02)
  }
  function shake(at:number,length:number,peak:number,low:number,out:AudioNode){
    if(voices>=maxMusicVoices)return
    try{
      const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),amp=envelope(at,length,peak,.002,out)
      source.buffer=hiss()
      filter.type='highpass';filter.frequency.value=low
      source.connect(filter);filter.connect(amp)
      voices++
      source.onended=()=>{voices--;amp.disconnect();filter.disconnect();source.disconnect()}
      source.start(at);source.stop(at+length+.02)
    }catch{/* A game without a drum still has its tune. */}
  }
  return {
    play(score:Pick<Score,'lead'|'pad'>,notes:Note[],start:number,step:number,volume:number){
      if(volume<=0)return
      for(const n of notes){
        const at=start+n.at*step,length=n.length*step,gain=n.gain*volume
        switch(n.voice){
          case 'pad':sing(n.frequency,waves[score.pad],at,length*1.06,gain*levels[score.pad],length*.22,input,1250);break
          case 'bass':sing(n.frequency,'triangle',at,length,gain,.008,bus);break
          case 'arp':sing(n.frequency,'triangle',at,length,gain,.004,input);break
          case 'lead':
            sing(n.frequency,waves[score.lead],at,Math.max(.16,length*(score.lead==='bell'?1.7:1.05)),gain*levels[score.lead],
              score.lead==='brass'?.03:.006,input,score.lead==='chip'||score.lead==='brass'?2600:undefined)
            if(score.lead==='bell')sing(n.frequency*2.76,'sine',at,length*.6,gain*.2,.003,input)
            break
          case 'kick':sing(126,'sine',at,.17,gain,.003,bus,undefined,42);break
          case 'snare':sing(n.frequency,'triangle',at,.09,gain*.6,.002,bus,undefined,110);shake(at,.13,gain,1500,bus);break
          case 'hat':shake(at,.045,gain,n.frequency,bus);break
        }
      }
    },
    close(){try{bus.disconnect()}catch{/* Context already closed. */}},
  }
}
