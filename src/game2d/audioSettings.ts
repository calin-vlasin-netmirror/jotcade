import type { WorldSpec } from './rules'

export type AudioSetting = WorldSpec['audio']

export function audioLabel(audio:AudioSetting) {
  if(audio==='both')return 'Music and sound effects'
  if(audio==='music')return 'Music only'
  if(audio==='effects')return 'Sound effects only'
  return 'Off'
}

export function withAudio(spec:WorldSpec,audio:AudioSetting):WorldSpec {
  if(spec.audio===audio)return spec
  const next={...spec}
  if(audio)next.audio=audio
  else delete next.audio
  return next
}
