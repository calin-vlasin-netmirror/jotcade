import { useEffect, type RefObject } from 'react'
import type { WorldFrame, WorldSpec } from './rules'

const preference = 'jotcade.muted'
function isMuted() {
  try { return localStorage.getItem(preference)==='true' } catch { return false }
}

function openContext() {
  try {
    const context = new AudioContext()
    if (context.state!=='running') void context.resume().catch(()=>{})
    return context
  } catch { return undefined } // Playback is optional on restricted devices.
}

// Studio lazy-loads the player. Unlock during the actual click, before the
// import or any network/worker work can consume the browser's user activation.
type Panel = RefObject<HTMLElement|null>
const pending = new WeakMap<Panel, AudioContext>()
export function usePreviewAudio(scope:Panel) {
  useEffect(()=>()=>{
    void pending.get(scope)?.close().catch(()=>{})
    pending.delete(scope)
  },[scope])
  return ()=>{
    if (isMuted() || pending.has(scope)) return
    const context=openContext()
    if (context) pending.set(scope,context)
  }
}

// Compare consecutive verified snapshots, never button presses. Held keys,
// missed jumps and restored input tapes should not generate extra effects.
export function worldCues(spec:WorldSpec) {
  const players=new Set<string>()
  if(spec.stages)players.add('hero')
  const pickups=new Set<string>()
  for (const rule of spec.rules) {
    const [actor,verb,target]=rule.trim().split(/\s+/)
    if (/\b(?:press)?(?:action|up|left|right|down|secondary)\b/i.test(rule)) players.add(actor)
    if (verb==='touch') {
      if (/\bdestroy\s+other\b/.test(rule)) pickups.add(target)
      if (/\bdestroy\s*(?:;|$)/.test(rule)) pickups.add(actor)
    }
  }
  return (from:WorldFrame,to:WorldFrame)=>{
    if (to.status==='won' || to.status==='lost') return [to.status] as const
    if (to.stage!==from.stage)return ['stage'] as const
    if (to.variables.lives<from.variables.lives) return ['damage'] as const
    const cues:('jump'|'pickup'|'stomp'|'bossHit'|'clear'|'warning'|'dash'|'leap'|'fire'|'power'|'block')[]=[]
    const before=from.variables,now=to.variables
    if(to.maze && from.maze){
      const a=from.maze,b=to.maze
      if(b.hp<a.hp)return ['damage'] as const
      if(b.shotAt>a.shotAt)cues.push('fire')
      if(b.enemies.some((enemy,i)=>enemy.hp<a.enemies[i].hp))cues.push('bossHit')
      if(b.keys.some((key,i)=>key.taken&&!a.keys[i].taken))cues.push('clear')
      if(b.reserve>a.reserve)cues.push('pickup')
      if(a.reload && !b.reload)cues.push('block')
      return cues
    }
    if(now.burst>before.burst)cues.push('dash')
    if(now.leap>before.leap)cues.push('leap')
    if(now.firing>before.firing)cues.push('fire')
    if(now.ward>before.ward || now.magnet>before.magnet)cues.push('power')
    if(now.ward<before.ward)cues.push('block')
    const hit=to.variables.bossHp<from.variables.bossHp
    const stomp=to.variables.region && to.objects.length<from.objects.length && from.objects.some(
      o=>/^foe\d+$/.test(o.id) && !to.objects.some(current=>o.uid===current.uid))
    if(hit)cues.push(to.variables.bossHp?'bossHit':'clear')
    if(stomp)cues.push('stomp')
    if(to.variables.warning>0 && !from.variables.warning)cues.push('warning')
    if (!hit && !(now.leap>before.leap) && to.objects.some(o=>players.has(o.id) && o.vy<0 &&
      from.objects.some(old=>old.uid===o.uid && old.vy>=0))) cues.push('jump')
    if (to.variables.collected>from.variables.collected || (!stomp && !hit && to.score>from.score) || from.objects.some(o=>pickups.has(o.id) &&
      /^(coin|star|diamond|key|flower|heart|orb)$/.test(o.shape) &&
      !to.objects.some(current=>o.uid===current.uid))) cues.push('pickup')
    return cues
  }
}

// Eight bars in D, with a slow pad and a sparse upper melody. Notes use
// semitone numbers. Rests leave room for the short, brighter in-game cues.
const chords=[
  [50,57,66], [49,57,64], [47,54,62], [45,52,61],
  [43,50,59], [42,50,57], [40,47,55], [45,52,62],
]
const melody=[
  [74,0,81,0,0,78,0,76], [0,0,73,0,71,0,0,0],
  [71,0,0,78,0,81,0,0], [76,0,0,0,73,0,0,0],
  [74,0,0,71,0,69,0,0], [0,66,0,0,69,0,74,0],
  [76,0,0,78,0,74,0,71], [69,0,0,0,73,0,76,0],
]
const hz=(note:number)=>440*2**((note-69)/12)

export class WorldAudio {
  private context?:AudioContext
  private master?:GainNode
  private voices=new Set<OscillatorNode>()
  private readonly cues:ReturnType<typeof worldCues>
  private previous?:WorldFrame
  private playing=false
  private beat=0
  private nextBeat=0
  private nextEffect=new Map<string, number>()
  private release?:ReturnType<typeof setTimeout>
  private suspend?:ReturnType<typeof setTimeout>
  muted=isMuted()

  constructor(private readonly spec:WorldSpec) {
    this.cues=worldCues(spec)
  }

  unlock(scope?:Panel) {
    clearTimeout(this.suspend)
    if (!this.spec.audio || this.muted) return
    if (!this.context) {
      this.context=(scope && pending.get(scope)) || openContext()
      if (scope) pending.delete(scope)
      if (!this.context) return
      this.master=this.context.createGain()
      this.master.connect(this.context.destination)
    }
    if (this.context.state!=='running') void this.context.resume().catch(()=>{})
  }

  private note(time:number, pitch:number, length:number, level:number, attack=.012, end=pitch) {
    const context=this.context
    if (!context || !this.master) return
    const wave=context.createOscillator()
    const envelope=context.createGain()
    wave.frequency.setValueAtTime(hz(pitch),time)
    if (end!==pitch) wave.frequency.exponentialRampToValueAtTime(hz(end),time+length*.8)
    envelope.gain.setValueAtTime(0,time)
    envelope.gain.linearRampToValueAtTime(level,time+attack)
    envelope.gain.exponentialRampToValueAtTime(.0001,time+length)
    wave.connect(envelope)
    envelope.connect(this.master)
    this.voices.add(wave)
    wave.onended=()=>this.voices.delete(wave)
    wave.start(time)
    wave.stop(time+length)
  }

  // A short look-ahead on the audio clock smooths out uneven render times.
  // There is no background scheduler to keep playing after the worker stops.
  private music(now:number) {
    if (this.spec.audio==='effects') return
    if (this.nextBeat<now) this.nextBeat=now
    while (this.nextBeat<now+.35) {
      const bar=Math.floor(this.beat/8), pulse=this.beat%8
      if (!pulse) chords[bar].forEach((pitch,i)=>this.note(this.nextBeat,pitch,4.2,.068-i*.012,.44))
      const pitch=melody[bar][pulse]
      if (pitch) {
        this.note(this.nextBeat,pitch,1.55,.062,.045)
        this.note(this.nextBeat,pitch+12,.72,.011)
        this.note(this.nextBeat+.28,pitch,1.2,.011,.09)
      }
      this.nextBeat+=.375
      this.beat=(this.beat+1)%64
    }
  }

  change(frame:WorldFrame) {
    const previous=this.previous
    this.previous=frame
    if (!this.playing || !previous || !this.context || this.muted) return
    const now=this.context.currentTime
    if (frame.status==='running') this.music(now)
    else {
      this.playing=false
      this.fade(now)
      this.master?.gain.setTargetAtTime(1,now+.04,.005)
      this.release=setTimeout(()=>this.close(),1700)
    }
    if (this.spec.audio==='music') return
    for (const cue of this.cues(previous,frame)) {
      if (now<(this.nextEffect.get(cue)??0)) continue
      this.nextEffect.set(cue,now+.1)
      switch (cue) {
        case 'jump': this.note(now,59,.18,.14,.016,81); break
        case 'leap': this.note(now,76,.21,.11,.009,95); break
        case 'dash': this.note(now,60,.15,.1,.007,34); this.note(now+.02,71,.1,.06,.004,42); break
        case 'fire': this.note(now,85,.12,.075,.005,49); break
        case 'power': [74,81,85].forEach((p,i)=>this.note(now+i*.06,p,.3,.084)); break
        case 'block': this.note(now,91,.24,.09,.007,55); this.note(now+.05,76,.28,.1,.012,48); break
        case 'stomp': this.note(now,75,.14,.13,.005,47); break
        case 'bossHit': this.note(now,47,.25,.16,.005,26); this.note(now+.04,78,.16,.1,.01,59); break
        case 'warning': this.note(now,53,.16,.095,.006,63); this.note(now+.18,57,.16,.095,.006,69); break
        case 'clear': [62,69,76,81].forEach((p,i)=>this.note(now+i*.09,p,.42,.1)); break
        case 'pickup': this.note(now,83,.13,.1); this.note(now+.065,90,.31,.105); break
        case 'damage': this.note(now,56,.28,.14,.012,39); break
        case 'stage': [71,74,81].forEach((p,i)=>this.note(now+i*.11,p,.59,.1)); break
        case 'lost': [62,59,54,50].forEach((p,i)=>this.note(now+.045+.17*i,p,.68,.13)); break
        case 'won': [74,78,81,86].forEach((p,i)=>{
          this.note(now+.045+.125*i,p,1.15,.125)
          this.note(now+.045+.125*i,p+12,.46,.025)
        }); break
      }
    }
  }

  private fade(now:number) {
    this.master?.gain.cancelScheduledValues(now)
    this.master?.gain.setTargetAtTime(0,now,.006)
    for (const wave of this.voices) wave.stop(now+.04)
    this.voices.clear()
  }

  private quiet() {
    if (!this.context) return
    this.fade(this.context.currentTime)
    clearTimeout(this.suspend)
    this.suspend=setTimeout(()=>void this.context?.suspend().catch(()=>{}),100)
  }

  pause() {
    this.playing=false
    this.quiet()
  }

  resume() {
    this.playing=true
    this.unlock()
    if (!this.context || !this.master || this.muted) return
    this.master.gain.setTargetAtTime(1,this.context.currentTime,.012)
    this.beat-=this.beat%8
    this.nextBeat=this.context.currentTime
    this.music(this.nextBeat)
  }

  toggle() {
    this.muted=!this.muted
    try { localStorage.setItem(preference,String(this.muted)) } catch { /* optional */ }
    if (this.muted) this.quiet()
    else if (this.playing) this.resume()
    return this.muted
  }

  reset() {
    clearTimeout(this.release)
    this.pause()
    this.previous=undefined
    this.beat=0
    this.nextEffect.clear()
  }

  close() {
    this.reset()
    clearTimeout(this.suspend)
    void this.context?.close().catch(()=>{})
    this.context=this.master=undefined
  }
}
