import type { ArtStyle } from '../src/game2d/appearance'

type Turns=readonly {role:string;text:string}[]
const fold=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()
const followUp=/^(?:(?:yes|ok|da)[,!\s]+)?(?:make an implementation plan for the idea we just discussed|apply the changes we just discussed|build the game we just planned|apply (?:it|that|these changes)|go ahead|go for it|build it|make it|do it|apply (?:this|the changes)|as discussed|use that|fa(?:[- ]mi)? (?:tot|asa|asta)|implementeaza|cum am (?:discutat|stabilit)|aplica(?: acum)?(?: modificarile| schimbarile| ce am discutat| ce am stabilit| planul| asta)?|fa (?:asta|cum am discutat|modificarile)|construieste jocul discutat|genereaza (?:ce am discutat|jocul discutat)|da|yes|ok)[.! ]*$/

// Resolve only complete confirmations. "Ok, but make it 6 seconds" is a
// new instruction. A system-generated Plan or Apply turn is not a brief.
function priorInstruction(prompt:string,history?:Turns){
  if(!followUp.test(fold(prompt)))return prompt
  return history?.findLast(m=>m.role==='user' && m.text.trim() && !followUp.test(fold(m.text)))?.text
}

export function effectiveRequest(prompt:string,history?:Turns){
  return priorInstruction(prompt,history)??prompt
}

export function requestedChange(prompt:string,history?:Turns){
  return fold(priorInstruction(prompt,history)??'')
}

export function artDirection(prompt:string,history?:readonly {role:string;text:string}[]) {
  const text=requestedChange(prompt,history)
  if (/\b(?:don't|do not|nu|fara)\s+(?:schimba|modifica|change|switch|make|vreau hd)|\b(?:pastreaza|keep)\s+(?:the |stilul )?(?:pixel|graphics|grafica)/.test(text)) return
  const smooth=/\b(?:(?:too|less|not|no|overly|looks?|prea|mai putin|fara|nu (?:mai )?(?:vreau|fie)|deloc|atat de)\s+(?:de |asa |mai )?pixel\w*|unpixelate\w*|depixelate\w*|non[- ]pixel\w*|smooth hd|high[- ]definition|hd|anti[- ]?alias\w*|vector(?:ial\w*)?|margini (?:netede|fine)|muchii netede)\b/.test(text) ||
    /\b(?:grafica|graphics?|visuals?|art(?:work)?|look|imaginea|stilul)\b.{0,48}\b(?:mai (?:buna|clara|frumoasa|fina|curata|moderna|fluida)|better|smooth\w*|sharper|cleaner|improv\w*|premium)\b/.test(text) ||
    /\b(?:better|smoother|smooth|sharper|cleaner|upgrade|improve|imbunatateste|mai buna)\b.{0,24}\b(?:graphics?|visuals?|art(?:work)?|look|grafica|imaginea)\b/.test(text)
  const retro=/\b(?:pixel[- ]?art|retro|8[- ]?bit|(?:more|mai|make it|vreau) pixelat\w*)\b/.test(text)
  const style:ArtStyle|undefined=smooth?'smooth':retro?'pixel':undefined
  if (!style) return
  const mixed=/\b(?:and|si|also|but|dar|plus|add|adauga|scoate|remove|faster|slower|mai (?:repede|lent)|jump\w*|sar\w*|rules?|reguli\w*|score|scor\w*|obstacol\w*|coins?|moned\w*|lives|vieti|timer|secunde|seconds|colors?|culor\w*|background|fundal\w*|theme|tema|enemies|inamic\w*|level|nivel\w*|music|sunet\w*|character|personaj\w*|platform\w*|heart|inima|name|title|titlu\w*|difficulty|dificultate|multiplayer|3d|animat\w*)\b/.test(text) ||
    /\b(?:muzic\w*|melodi\w*|audio|sound\w*|sfx|sfxuri|jingle|efecte)\b/.test(text) ||
    /[0-9#]/.test(text.replace(/\b8[- ]?bit\b/g,'')) || text.length>180
  return {style,only:!mixed}
}
