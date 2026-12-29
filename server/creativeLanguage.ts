import type {ChatHistory} from './openai'

// A short explicit default keeps examples, internal English handoffs and
// rejected candidates from deciding the language of the game's UI. Avoid
// passing any creator-controlled text through the instruction channel.
export function briefLanguage(brief:string){
  const text=brief.replace(/^\s*play check [23]d\s*:.*$/gim,'').normalize('NFD')
    .replace(/\p{M}/gu,'').toLowerCase()
  const words=new Set(text.match(/\p{L}+/gu)??[])
  const hits=(markers:string)=>markers.split(' ').filter(word=>words.has(word)).length
  const ro=hits('joc jocul jucator jucatorul creeaza construieste genereaza vreau adauga trebuie unde cand care fiecare puncte fara apoi apasa foloseste doar castiga niveluri si pentru cu din pe sau dupa intr isi spre')
  const en=hits('game player build create make want add must where when each every points without then press use only win levels with the and for of to through between after before into across at on is are you your while where who his her their them from up down over under around against until race run jump shoot collect avoid build')
  if(ro>=2&&ro>en*2)return 'Romanian'
  if(en>=2&&en>ro*2)return 'English'
  // These letters belong to Romanian alone among the languages people use here.
  if(!en&&/[ășț]/i.test(brief.normalize('NFC')))return 'Romanian'
}

export function creativeLanguageHint(intent:string,history:ChatHistory,editing:boolean){
  if(editing)return '\nKeep the existing language of player-facing text on edits unless the creator explicitly requests a change.'
  // AI Developer wraps a step in English but retains the original creator
  // request as the user turn. A normal Apply already uses effectiveRequest.
  const brief=intent.startsWith('Developer build. ')?history.findLast(turn=>turn.role==='user')?.text:intent
  const language=brief&&briefLanguage(brief)
  const target=language??'the original creator’s language'
  return '\nDefault player language: '+target+'. Write the objective, HUD, controls, dialogue and outcome text consistently in that language, including on repairs. Explicit creator language choices, mixed-language requests and exact names take priority. Keep key bindings and API names unchanged.'
}
