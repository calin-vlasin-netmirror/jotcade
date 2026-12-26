import {stageMix,type Mix,type AudioMap} from './audioProfile'
import type {FreeFrame,ScoreTrack} from './free/api'
import {allowsEffects,allowsMusic,type ProgramAudio} from './types'

export type StageEvents={stage:number;cue:string;source?:number[];spoken?:string}

// Camera-relative coordinates, in Web Audio's right-handed listener frame.
// A two-coordinate cue comes from the HUD even in a 3D project.
export function listenerPoint(frame:FreeFrame,point?:number[]):[number,number,number]|undefined{
  if(!point||!point.every(Number.isFinite))return
  if(point.length===2)return [(point[0]-480)/180,(270-point[1])/180,-1]
  if(point.length!==3)return
  const cam=frame.commands.findLast(c=>c.op==='camera')
  const [x,y,z,tx,ty,tz]=cam?.args.map(Number)??[0,9,13,0,0,0]
  const dx=tx-x,dy=ty-y,dz=tz-z
  const len=Math.hypot(dx,dy,dz),flat=Math.hypot(dx,dz)
  if(!len)return
  const rx=flat?-dz/flat:1,rz=flat?dx/flat:0
  const a=point[0]-x,b=point[1]-y,c=point[2]-z
  return [a*rx+c*rz,((rz*a-rx*c)*dy+b*flat)/len,-(a*dx+b*dy+c*dz)/len]
}

export function spatialNode(ctx:AudioContext,[x,y,z]:[number,number,number]){
  try{
    if(ctx.createPanner){
      const p=ctx.createPanner()
      p.panningModel='HRTF'
      p.refDistance=4
      p.rolloffFactor=.55
      p.positionX.value=x;p.positionY.value=y;p.positionZ.value=z
      return p
    }
    const p=ctx.createStereoPanner()
    p.pan.value=x/(Math.hypot(x,y,z)||1)
    return p
  }catch{return}
}

// A mono, three-second seamless loop at 22.05 kHz. Frequencies are whole
// cycles per second. Envelope the random component at the join to avoid pops.
function atmosphere(ctx:AudioContext,bed:Mix['bed']){
  const rate=22050,buffer=ctx.createBuffer(1,rate*3,rate),samples=buffer.getChannelData(0)
  const tau=2*Math.PI
  let low=0,mid=0,seed=43021
  for(let i=0;i<samples.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const noise=seed/2147483648-1,t=tau*i/rate
    low+=.025*(noise-low);mid+=.22*(noise-mid)
    const swell=.6+.38*Math.sin(t/3)
    const fade=Math.min(1,i/240,(samples.length-i-1)/240)
    let v=0
    switch(bed){
      case 'rain':v=.29*noise+.31*mid+.51*low;break
      case 'forest':v=.37*mid+.48*low+.14*Math.sin(t*1760+5*Math.sin(10*t))*Math.max(0,Math.cos(t*.333333))**36;break
      case 'wind':v=low*2*swell+.07*Math.sin(t*291)*swell;break
      case 'waves':v=(1.5*low+.4*mid+.08*noise)*swell;break
      case 'machine':v=.23*Math.sin(t*60)+.11*Math.sin(t*121)+.19*mid;break
      case 'space':v=.19*Math.sin(t*83)+.17*Math.sin(t*124)+.13*Math.sin(t*166)*swell;break
    }
    samples[i]=Math.max(-1,Math.min(v,1))*fade
  }
  return buffer
}

export function localVoice(locale:string){
  try{return speechSynthesis.getVoices().find(v=>v.localService&&v.lang.toLowerCase().split(/[-_]/)[0]===locale)}
  catch{return}
}
function narrator(){
  let speaking:SpeechSynthesisUtterance|undefined,last=-Infinity,prior=''
  return {
    say(line:string,language:string,volume:number,tick:number){
      if(!line.trim()||volume<=0||speaking||tick-last<45||line===prior&&tick-last<180)return
      const voice=localVoice(language)
      if(!voice)return
      try{
        if(speechSynthesis.speaking||speechSynthesis.pending)return
        const u=new SpeechSynthesisUtterance(line.slice(0,160))
        u.voice=voice;u.lang=voice.lang;u.volume=Math.min(1,volume)
        u.onend=u.onerror=()=>{if(speaking===u)speaking=undefined}
        speaking=u;last=tick;prior=line
        speechSynthesis.speak(u)
      }catch{speaking=undefined}
    },
    stop(){
      if(!speaking)return
      speaking=undefined
      try{if(!speechSynthesis.pending)speechSynthesis.cancel()}catch{/* Text stays visible. */}
    }
  }
}

export function stageAudio(audio:ProgramAudio|undefined,map:AudioMap){
  let bed:Mix['bed']='none',source:AudioBufferSourceNode|undefined,gain:GainNode|undefined,previous=-1
  const buffers=new Map<Mix['bed'],AudioBuffer>()
  const actor=narrator()
  let stage=0,danger=-Infinity,pace=-Infinity
  function quiet(){
    actor.stop()
    if(source){
      try{source.stop();source.disconnect();gain?.disconnect()}catch{/* Context already closed. */}
      source=undefined;gain=undefined
    }
    bed='none';previous=-1
  }
  function backdrop(ctx:AudioContext,next:Mix['bed'],level:number){
    if(bed!==next){
      quiet()
      bed=next
      if(next!=='none'){
        if(!buffers.has(next))buffers.set(next,atmosphere(ctx,next))
        source=ctx.createBufferSource();gain=ctx.createGain()
        source.buffer=buffers.get(next)!;source.loop=true
        gain.gain.value=0
        source.connect(gain);gain.connect(ctx.destination)
        source.start()
      }
    }
    if(gain&&previous!==level){gain.gain.setTargetAtTime(.23*level,ctx.currentTime,.08);previous=level}
  }
  return {
    mix(ctx:AudioContext,frame:FreeFrame,event:StageEvents,locale:string,master:number){
      const profile=stageMix(map,event.stage)
      if(event.stage!==stage){
        actor.stop()
        stage=event.stage;danger=pace=-Infinity
      }
      const {cue,spoken}=event
      const {tick,status}=frame
      if(cue==='shot'||cue==='alarm'||cue==='hit')danger=tick
      if(cue==='jump'||cue==='power'||cue==='coin'||cue==='engine')pace=tick
      const effects=allowsEffects(audio)?profile.effects/100:0
      const music=allowsMusic(audio)?profile.music/100:0
      const air=allowsEffects(audio)?profile.air/100:0
      if(status!=='running')quiet()
      else{
        try{backdrop(ctx,air?profile.bed:'none',master*air)}catch{/* Ambience is optional. */}
        if(spoken&&profile.voice!=='off')actor.say(spoken,profile.voice==='auto'?locale:profile.voice,master*effects,tick)
      }
      let track:ScoreTrack|undefined
      switch(profile.style){
        case 'script':track=frame.track;break
        case 'off':break
        case 'adaptive':
          track=tick-danger<120?{style:'battle',intensity:.94}:
            tick-pace<90?{style:'drive',intensity:.64}:{style:'calm',intensity:.24}
          break
        default:track={style:profile.style,intensity:profile.style==='battle'?.88:profile.style==='drive'?.63:.34}
      }
      return {effects,music,track,variant:profile.style==='script'?0:event.stage,
        point:cue&&profile.spatial?listenerPoint(frame,event.source):undefined}
    },
    quiet,
    dispose(){quiet();buffers.clear()},
  }
}
