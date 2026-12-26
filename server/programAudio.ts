import {allowsEffects,allowsMusic,type ProgramAudio} from '../src/creative/types'
import {requestedChange} from './artDirection'

// Enforce explicit project-wide exclusions even if an AI edit reuses a file
// containing a cue. Event-specific edits remain the script builder's job.
const terms=/\b(?:muzica(?: de fundal)?|(?:background )?music|soundtrack|bgm|sound effects?|sfx|efecte(?:le)? (?:sonore|audio)|sunete(?:le)?|sunet(?:ul)?|sounds?|audio)\b/g
const track=/^(?:muzica|(?:background )?music|soundtrack|bgm)/
const off=/\b(?:fara|nu (?:mai )?(?:vreau|adauga|pune|include|folosi|vreau sa aud)|scoate|elimina|dezactiveaza|opreste|sterge|no|neither|without|remove|mute|disable|turn off|(?:do not|don't) (?:add|include|play|use|want)) (?:any |all |the |niciun |niciun fel de |toate |nici |orice |deloc )?$/
const on=/\b(?:adauga|pune|vreau|porneste|activeaza|reactiveaza|restabileste|cu|enable|restore|unmute|turn on|bring back|add|with) (?:the |a |un |o )?$/
const silence=/\b(?:(?:joc(?:ul)?|cursa|experienta|totul|sa fie|vreau)(?: sa fie)? (?:complet )?(?:silentio(?:s|asa)|mut|muta)|(?:completely|totally|fully|make it|keep it|game(?: (?:must|should) be)?) silent|silent (?:game|gameplay|race)|mute everything|mute all(?=$|[.!?,])|liniste totala)\b|^(?:silent|silentios|silence|mute)[.! ]*$/

export function projectAudio(request:string,previous?:ProgramAudio):ProgramAudio|undefined{
  const text=requestedChange(request).replace(/’/g,"'").replace(/\s+/g,' ')
  let music=allowsMusic(previous),effects=allowsEffects(previous)
  if(silence.test(text))music=effects=false
  let end=0,enabled:boolean|undefined
  for(const term of text.matchAll(terms)){
    const keyword=term[0],prefix=text.slice(end,term.index)
    end=term.index+keyword.length
    const rest=text.slice(end)
    if(/\b(?:do not|don't|nu) (?:remove|mute|disable|turn off|opri|elimina|scoate|dezactiva) (?:the )?$/.test(prefix))enabled=undefined
    else if(off.test(prefix)||/^ (?:off|disabled|dezactivat[ae]?|oprit[ae]?)\b/.test(rest))enabled=false
    else if(on.test(prefix)||/^ (?:on|enabled|activat[ae]?)\b/.test(rest))enabled=true
    else if(!/^(?:, | (?:si|sau|ori|nici|and|or|nor) |, (?:nici|nor) | ?[\/&] ?)(?:the )?$/.test(prefix))enabled=undefined
    if(enabled===undefined)continue
    // "No sounds on jump" must not silence unrelated pickup or win cues.
    if(!enabled&&/^ (?:on|at|when|for|during|while|la|cand|pentru|de|din|in timpul|except|exceptand|inafara|in afara)\b/.test(rest))continue
    if(track.test(keyword))music=enabled
    else {
      effects=enabled
      if(keyword==='audio'||keyword==='sound'||keyword==='sunet')music=enabled
    }
  }
  return music ? effects?undefined:'no-effects' : effects?'no-music':'silent'
}
