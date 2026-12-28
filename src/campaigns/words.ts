import type {ContestLanguage} from './spec'

const en={
  by:'by',prize:'Prize',opens:'Opens',closes:'Closes',ended:'This contest has ended',endedNote:'Final results are below. The organiser contacts the winners.',
  soon:'This contest has not started yet',play:'Play',again:'Play again',starting:'Getting your round ready…',checking:'Checking your round…',
  howto:'Play as many rounds as you want. Only your best score counts.',
  score:'Your score',best:'Best score',place:'Place',would:'This round would put you in place',saveTitle:'Save your score',
  name:'Name shown on the leaderboard',email:'Email address',optional:'optional',emailNote:'Only the organiser sees it, to contact winners.',
  rules:'I accept the contest rules.',readRules:'Rules',age:(n:number)=>'I am at least '+n+' years old.',enter:'Enter the contest',entering:'Saving…',
  board:'Leaderboard',empty:'No scores yet. Yours can be the first.',you:'you',players:(n:number)=>n===1?'1 player':n+' players',
  hiddenBoard:'The organiser publishes the results after the contest closes.',
  share:'Share',copied:'Link copied',contact:'Contact',privacy:'Privacy policy',details:'Your data',
  data:(who:string,mail:boolean)=>who+' receives your name'+(mail?' and email address':'')+' and scores to run this contest and contact the winners. Jotcade stores them for the organiser and deletes them 90 days after the contest closes.',
  leave:'Remove my entry',leaveSure:'Remove your name and all your scores from this contest?',yes:'Yes, remove',no:'Keep it',left:'Your entry was removed.',
  report:'Report this contest',reason:'What is wrong with it?',send:'Send report',sent:'Thank you. We will look at it.',
  missing:'This contest is not available',missingNote:'It may have been removed, or the link is incomplete.',retry:'Try again',made:'Made with',open:'Open in a new tab',
  extended:(date:string)=>'The organiser extended this contest. It closes on '+date+', later than the rules say.',
  stillIn:'You entered this contest from this device. You can still remove your name and scores.',
  signedAs:'Playing as',lost:'Connection lost. Check your connection and try again.',loading:'Loading contest…',
}
const ro:typeof en={
  by:'de la',prize:'Premiu',opens:'Începe',closes:'Se încheie',ended:'Concursul s-a încheiat',endedNote:'Rezultatele finale sunt mai jos. Organizatorul contactează câștigătorii.',
  soon:'Concursul nu a început încă',play:'Joacă',again:'Joacă din nou',starting:'Pregătim runda…',checking:'Verificăm runda…',
  howto:'Joacă oricâte runde vrei. Contează doar cel mai bun scor.',
  score:'Scorul tău',best:'Cel mai bun scor',place:'Locul',would:'Cu runda aceasta ai fi pe locul',saveTitle:'Salvează-ți scorul',
  name:'Numele afișat în clasament',email:'Adresa de email',optional:'opțional',emailNote:'O vede doar organizatorul, ca să contacteze câștigătorii.',
  rules:'Accept regulamentul concursului.',readRules:'Regulament',age:n=>'Am cel puțin '+n+' ani.',enter:'Intră în concurs',entering:'Se salvează…',
  board:'Clasament',empty:'Încă nu există scoruri. Al tău poate fi primul.',you:'tu',players:n=>n===1?'1 jucător':n%100>0&&n%100<20||n===0?n+' jucători':n+' de jucători',
  hiddenBoard:'Organizatorul publică rezultatele după încheierea concursului.',
  share:'Distribuie',copied:'Link copiat',contact:'Contact',privacy:'Politica de confidențialitate',details:'Datele tale',
  data:(who,mail)=>who+' primește numele'+(mail?', adresa de email':'')+' și scorurile tale ca să organizeze concursul și să contacteze câștigătorii. Jotcade le păstrează pentru organizator și le șterge la 90 de zile după încheierea concursului.',
  leave:'Șterge înscrierea mea',leaveSure:'Ștergi numele și toate scorurile tale din acest concurs?',yes:'Da, șterge',no:'Păstrează',left:'Înscrierea ta a fost ștearsă.',
  report:'Raportează concursul',reason:'Ce este în neregulă?',send:'Trimite raportul',sent:'Mulțumim. Vom verifica.',
  missing:'Concursul nu este disponibil',missingNote:'Poate a fost șters sau linkul nu este complet.',retry:'Încearcă din nou',made:'Făcut cu',open:'Deschide într-o filă nouă',
  extended:date=>'Organizatorul a prelungit concursul. Se încheie pe '+date+', mai târziu decât scrie în regulament.',
  stillIn:'Te-ai înscris în acest concurs de pe acest dispozitiv. Îți poți șterge în continuare numele și scorurile.',
  signedAs:'Joci ca',lost:'Conexiunea s-a întrerupt. Verifică internetul și încearcă din nou.',loading:'Se încarcă concursul…',
}
export const words:Record<ContestLanguage,typeof en>={en,ro}
// Server messages that players can meet, in the contest language.
const messages:[RegExp,string][]=[
  [/^Too many|^Please wait|^Please try/,'Prea multe încercări de pe această rețea. Așteaptă puțin și încearcă din nou.'],
  [/has ended/,'Concursul s-a încheiat.'],[/not started/,'Concursul nu a început încă.'],
  [/round is not available|Play a round/,'Runda nu mai este disponibilă. Începe una nouă.'],
  [/could not be (read|verified)|faster than|Finish the whole/,'Runda nu a putut fi verificată. Joacă încă una.'],
  [/already entered with this round/,'Alt jucător s-a înscris deja cu această rundă. Joacă propria rundă.'],[/entries for today/,'De pe această rețea s-au făcut deja toate înscrierile permise azi. Încearcă de pe altă conexiune.'],
  [/number of players/,'Concursul a atins numărul maxim de jucători.'],
  [/^Use a name/,'Folosește un nume de 2 până la 24 de caractere.'],[/contact details/,'Nu pune date de contact sau linkuri în numele public.'],
  [/^Name/,'Numele conține caractere care nu pot fi afișate.'],
  [/^Add your email/,'Adaugă adresa de email.'],[/^Check the email/,'Verifică adresa de email.'],[/^Accept the rules/,'Acceptă regulamentul ca să te înscrii.'],
  [/^Confirm your age/,'Confirmă vârsta ca să te înscrii.'],[/no longer exists/,'Înscrierea nu mai există.'],[/^Describe/,'Descrie problema în 5 până la 500 de caractere.'],
  [/^Connection lost/,ro.lost],
]
export const spoken=(message:string,language:ContestLanguage)=>language==='en'?message:messages.find(([test])=>test.test(message))?.[1]??'Ceva nu a mers. Încearcă din nou.'
export const when=(at:number,language:ContestLanguage)=>new Date(at).toLocaleString(language==='ro'?'ro-RO':'en-GB',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit',
  ...(new Date(at).getFullYear()!==new Date().getFullYear()&&{year:'numeric'})})
