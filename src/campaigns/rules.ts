import {keepDays,type ContestSettings} from './spec'

// Rules are read long after they were written, so the year is always there.
const when=(at:number,language:ContestSettings['language'])=>new Date(at).toLocaleString(language==='ro'?'ro-RO':'en-GB',
  {day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})
/** Starting text for the rules. The organiser remains responsible for them. */
export function rulesTemplate(s:ContestSettings){
  const who=s.organiser||(s.language==='ro'?'Organizatorul':'The organiser')
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone
  const from=when(s.opens,s.language),to=when(s.closes,s.language)
  if(s.language==='ro')return [
    `1. Organizator: ${who}${s.contact?' ('+s.contact+')':''}.`,
    `2. Perioada: de la ${from} până la ${to} (fusul orar ${zone}).`,
    `3. Participare: gratuită, fără nicio achiziție. ${s.age?`Participanții au cel puțin ${s.age} ani. `:''}Angajații organizatorului nu pot câștiga.`,
    '4. Cum se joacă: fiecare persoană participă cu o singură înscriere și poate juca oricâte runde. Contează cel mai bun scor. La egalitate câștigă cine a obținut primul scorul.',
    `5. Premii: ${s.prize||'(descrie premiul)'}. ${s.winners===1?'Câștigă primul loc':'Câștigă primele '+s.winners+' locuri'} din clasamentul final, după verificarea rundelor.`,
    '6. Anunțarea câștigătorilor: în cel mult 7 zile de la închidere. Dacă un câștigător nu răspunde în 14 zile, premiul trece la următorul loc.',
    '7. Descalificare: înscrieri multiple, programe automate sau nume jignitoare.',
    `8. Date personale: numele${s.email==='none'?'':', adresa de email'} și scorurile sunt folosite doar pentru acest concurs și se șterg la ${keepDays} de zile după închidere.`,
  ].join('\n')
  return [
    `1. Organiser: ${who}${s.contact?' ('+s.contact+')':''}.`,
    `2. Dates: from ${from} to ${to} (${zone} time).`,
    `3. Entry is free and needs no purchase. ${s.age?`Participants must be at least ${s.age}. `:''}The organiser's employees cannot win.`,
    '4. How to play: one entry per person, with as many rounds as you like. Your best score counts. If scores are equal, whoever reached the score first ranks higher.',
    `5. Prizes: ${s.prize||'(describe the prize)'}. ${s.winners===1?'First place wins':'The first '+s.winners+' places win'} in the final leaderboard, after the rounds are checked.`,
    '6. Winners are contacted within 7 days of the closing time. If a winner does not answer within 14 days, the prize goes to the next place.',
    '7. Disqualification: more than one entry, automatic players or offensive names.',
    `8. Personal data: names${s.email==='none'?'':', email addresses'} and scores are used only for this contest and deleted ${keepDays} days after it closes.`,
  ].join('\n')
}

/** The line of the template that names the contest dates. */
export const datesLine=(s:ContestSettings)=>rulesTemplate(s).split('\n')[1]
const dated=/^2\. (?:Dates: from |Perioada: de la ).*$/m
/** True when the rules came from the template and name other dates than the contest. */
export function staleDates(s:ContestSettings){
  const line=dated.exec(s.rules)?.[0]
  return line!==undefined&&line!==datesLine(s)
}
export const withDates=(s:ContestSettings):ContestSettings=>staleDates(s)?{...s,rules:s.rules.replace(dated,()=>datesLine(s))}:s
