import type { AudioSetting } from '../src/game2d/audioSettings'
import { requestedChange } from './artDirection'

// Only explicit sound changes can skip generation. Never turn an assistant's
// optional suggestion into a request or assume that "add music" disables SFX.
const music=/\b(?:muzic[ai]|melodi[ae]|music|soundtrack|bgm|background track)\b/
const effects=/\b(?:sound effects?|sfx|efecte(?:le)? (?:audio|sonore)|sonor\w*|sunet(?:e|ul|ele)?|jingle|chimes?|sound cues?|(?:jump|coin|pickup|win) sounds?|sounds? (?:on|for|when))\b/
const general=/\b(?:audio|sounds?|mute|unmute|silent|liniste)\b/
const feedback=/\bfeedback\b/
const off=/\b(?:fara|scoate|elimina|dezactiveaza|opreste|nu (?:mai )?vreau|off|disable|mute|remove|silence|silent|no|without|liniste)\b/
const exclusive=/\b(?:only|doar|numai|just)\b/

export function audioDirection(prompt:string, history:readonly {role:string;text:string}[]|undefined, base:AudioSetting) {
  const text=requestedChange(prompt,history)
  if (!music.test(text) && !effects.test(text) && !general.test(text))return
  if (/\b(?:don['’]t|do not|nu)\s+(?:change|touch|add|stop|modifica|schimba|adauga|opri)\b/.test(text) ||
      /\b(?:keep|pastreaza|mentine|unchanged|neschimbat\w*|instead of|in loc de)\b/.test(text))return
  let track=base==='music'||base==='both', fx=base==='effects'||base==='both'
  const pieces=text.split(/[,;.!?]|\b(?:but|dar|and|si|cu|with|plus)\b/)
  const disableAll=/\b(?:fara|opreste|scoate|remove|disable|no|turn off)\s+(?:the )?(?:music|muzica|sfx|sound effects|efecte(?:le)? sonore) (?:and|si|or|sau) (?:the )?(?:music|muzica|sounds?|sfx|sound effects|efecte(?:le)?|sunete)\b/.test(text)
  for(const piece of pieces) {
    const m=music.test(piece)
    const e=effects.test(piece) || (feedback.test(piece) && !/\b(?:visual|vizual)\w*/.test(piece)) ||
      (music.test(text) && /\b(?:efecte|efectele|effects)\b/.test(piece))
    const all=!m && !e && general.test(piece)
    const enabled=!disableAll && !off.test(piece)
    if(m || all)track=enabled
    if(e || all)fx=enabled
    if(enabled && exclusive.test(piece) && m!==e){
      if(m)fx=false
      else track=false
    }
  }
  const audio:AudioSetting=track ? (fx?'both':'music') : fx?'effects':undefined
  // A pickup or a jump can be the trigger of an effect. Requests to edit the
  // pickup, physics or level itself must still go through the world generator.
  const mixed=/[0-9#]|\b(?:levels?|nivel\w*|stag\w*|rounds?|score|scor\w*|punct\w*|lives|life|vieti|timer|seconds|secunde|faster|slower|speed|viteza|change|schimba|modifica|double|dubl\w*|higher|inalt\w*|platform\w*|enemies|inamic\w*|obstacol\w*|color\w*|culor\w*|theme|tema|graphics?|grafic\w*|pixel\w*|hd|visual\w*|vizual\w*|titlu\w*|title|rename|multiplayer|3d|image\w*|imagini|new|nou\w*|custom|upload|mp3|url|http\w*|volume|volum\w*|animat\w*)\b/.test(text) ||
    /\b(add|adauga|give|scoate|remove|more|mai multe)\s+(?!(?:a |some |un |o |the )?(?:music|muzic\w*|sunet\w*|efecte\w*|sound\w*|feedback|audio|sfx|jingle|melodi\w*)\b)/.test(text) ||
    pieces.some(part=>/\b(?:coins?|moned\w*|jump\w*|sar\w*|heart|inima|keys?|chei\w*|boss\w*|timer|player|ero\w*|hero|villain|badges?|rewards?)\b/.test(part) &&
      !/\b(?:at|on|when|for|la|cand|pentru|pt|jump sound|coin sound)\b/.test(part) && !effects.test(part))
  return {audio,only:!mixed && text.length<=240}
}
