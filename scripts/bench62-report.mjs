// Offline only. Aggregate every start, including discarded games, in integer
// microdollars. Reuse the fixed benchmark definitions for comparability.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {cases,digest} from './bench62-corpus.mjs'
import {classify,benchmarkEvidence,verifiedGameplay} from './bench57-stats.mjs'
import {view} from './bench62-view.mjs'
import {run,runPaths} from './bench62-run.mjs'
import {breakdown,disagreements,indicators,labels as diagnoses,transitions} from './bench63-comparison.mjs'

const {folder}=run
const n=(rows,key)=>rows.reduce((sum,row)=>sum+Number(row[key]??0),0)
const pct=(a,b)=>b?+(100*a/b).toFixed(2):null
const average=(a,b)=>b?+(a/1e6/b).toFixed(6):null
const median=(rows,q)=>rows.length?rows.slice().sort((a,b)=>a-b)[Math.ceil(q*rows.length)-1]:null
export function metrics(rows){
  const count=rows.length,first=n(rows,'first'),verified=n(rows,'verified'),strict=n(rows,'strict')
  const cost=n(rows,'costMicros')
  const playableTime=rows.filter(r=>r.playable).map(r=>r.playableMs)
  const available=rows.filter(r=>r.hidden)
  const passed=n(available,'hiddenPassed')
  return {count,saved:n(rows,'saved'),playable:n(rows,'playable'),playableFirst:n(rows,'playableFirst'),
    first,firstPct:pct(first,count),verified,verifiedPct:pct(verified,count),additional:verified-first,
    afterRepairs:rows.filter(r=>r.verified&&r.changed).length,strict,strictPct:pct(strict,count),
    unknown:n(rows,'unknown'),calls:n(rows,'calls'),costUSD:cost/1e6,perStartUSD:average(cost,count),
    perPlayableUSD:average(cost,playableTime.length),perVerifiedUSD:average(cost,verified),perStrictUSD:average(cost,strict),
    failedUSD:n(rows.filter(r=>!r.verified),'costMicros')/1e6,
    playableP50ms:median(playableTime,.5),playableP95ms:median(playableTime,.95),
    keyboard:{eligible:rows.filter(r=>r.keyboardStatus).length,launched:n(rows,'keyboardLaunched'),
      passed:n(rows,'keyboardWon'),alsoPassedHidden:rows.filter(r=>r.keyboardWon&&r.hiddenPassed).length,
      errors:rows.filter(r=>r.keyboardStatus==='browser-error').length},
    exploration:{tested:n(rows,'replayed'),visual:n(rows,'visual'),response:n(rows,'response'),
      won:n(rows,'observedWin'),lost:n(rows,'observedLoss'),limited:n(rows,'limited')},
    hidden:{cases:available.length,passed,passedPct:pct(passed,available.length),
      verifiedAndPassed:available.filter(r=>r.verified&&r.hiddenPassed).length,
      verified:available.filter(r=>r.verified).length,
      planned:available.length*4,runs:n(available,'hiddenRuns'),passedRuns:n(available,'hiddenHits')}}
}

function by(rows,key){
  const groups=new Map()
  for(const row of rows){
    const name=row[key]??'unknown'
    if(!groups.has(name))groups.set(name,[])
    groups.get(name).push(row)
  }
  return Object.fromEntries([...groups].map(([k,list])=>[k,metrics(list)]))
}

export function score(spec,raw,audit,explore,browser){
  assert(raw.terminal&&raw.starts===1&&raw.prompt===spec.prompt&&raw.id===spec.id)
  assert(Number.isSafeInteger(raw.costMicros)&&raw.costMicros>=0)
  const row=classify({...raw,...spec})
  const proof=benchmarkEvidence(row),gameplay=verifiedGameplay(row)
  const verified=proof.autonomousComplete
  const hidden=!!spec.tests
  // A frozen external counterexample overrides a positive self-review.
  // For the remaining 300 games strict proof is based on internal replays.
  const strict=!!(proof.strictAdherence&&(!hidden||audit?.passed))
  const replayed=!!(explore?.tested&&explore.dimensionMatch)
  if(browser?.passed)assert(spec.tests&&browser.launched&&browser.status==='won'&&
    browser.presses>0&&browser.score===spec.tests.at(-1)[2]&&!browser.errors.length)
  return {id:spec.id,cohort:spec.cohort,dimension:spec.dimension,lang:spec.lang,
    difficulty:spec.complex?'complex':'standard',genre:spec.genre,
    engine:raw.engine,planner:raw.plannerModel,phase:raw.phase,status:raw.status,
    ...indicators(raw,verified,hidden?audit:undefined,browser),
    saved:!!raw.saved,playable:proof.playableOnce,playableFirst:proof.playableWithoutRepair,
    playableMs:proof.firstPlayableMs,elapsedMs:raw.elapsedMs,verified,
    first:verified&&row.first,changed:row.changed,repairs:row.repairs,
    strictInternal:proof.strictAdherence,strict,checks:row.checks,
    mechanics:gameplay.requiredMechanics,measured:gameplay.passedMechanics,
    win:gameplay.repeatedWin,pixels:gameplay.pixelResponse,
    hidden,hiddenPassed:hidden?audit?.passed:undefined,hiddenRuns:audit?.runs,
    hiddenHits:audit?.checks?.filter(r=>r.passed).length,hiddenIssue:audit?.reason,
    keyboardStatus:browser?.status,keyboardLaunched:browser?.launched,keyboardWon:browser?.passed,
    keyboardScore:browser?.score,
    replayed,visual:replayed&&explore.visual,response:replayed&&explore.response,
    observedWin:replayed&&explore.won,observedLoss:replayed&&explore.lost,limited:replayed&&explore.limited,
    unknown:raw.unknown,calls:row.calls,costMicros:row.costMicros,costUSD:row.costMicros/1e6,
    cause:verified?'':raw.error?.startsWith('Check the selected map environments')?'environment':row.failure??'evidence',error:raw.error??raw.review??'',
    title:raw.title,prompt:spec.prompt}
}

const safe=value=>{
  const s=String(value??'')
  return '"'+(/^\s*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'
}
const number=(x,places=2)=>x==null?'—':x.toFixed(places).replace('.',',')
const rate=(n,total)=>n+'/'+total+' ('+number(pct(n,total),1)+'%)'
const quantity=(n,word)=>n+(n%100>=20||n%100===0&&n>0?' de ':' ')+word
const money=(value,precision=4)=>value==null?'—':number(value,precision)+' USD'
const labels={environment:'Formatul decorului 3D',planning:'Plan respins',recovery:'Prag de cost pentru reparații',mechanic:'Mecanică neverificată',
  capacity:'Capacitate sau cotă',service:'Serviciu indisponibil ori răspuns incomplet',
  output:'Limită de răspuns',requirements:'Cerințe neîndeplinite',simulation:'Simulare sau condiție de joc',
  browser:'Verificare vizuală ori browser',validation:'Validare sau compilare',
  evidence:'Dovezi incomplete',dimension:'Format diferit',other:'Alte motive',clarification:'Clarificare'}
const section=(name,value)=>'| '+[name,value.count,rate(value.playable,value.count),rate(value.first,value.count),
  rate(value.verified,value.count),rate(value.strict,value.count),money(value.perStartUSD)].join(' | ')+' |'
function comparison(report){
  if(!report.previous)return []
  const before=report.previous,old=before.overall,current=report.overall
  const pair=(label,key)=>'| '+[label,report.transitions[key].count,
    report.transitions[key].both+report.transitions[key].declined,report.transitions[key].both+report.transitions[key].improved,
    report.transitions[key].improved,report.transitions[key].declined].join(' | ')+' |'
  return [
    '## Aceleași prompturi, două rulări',
    '',
    'Prima rulare a folosit staging '+before.deployment.site+' și AI '+before.deployment.ai+'. Am păstrat prompturile, testele ascunse și definiția finalizării. Fiecare coloană numără jocuri. „Doar acum” și „Doar înainte” arată cum s-a schimbat rezultatul pentru aceleași cereri.',
    '',
    '| Indicator | Cazuri comune | Înainte | Acum | Doar acum | Doar înainte |',
    '|:---|---:|---:|---:|---:|---:|',
    pair('Prototip fără reparații','playableFirst'),pair('Prototip jucabil','playable'),
    pair('Finalizat din prima','first'),pair('Finalizat automat','verified'),pair('Verificare strictă','strict'),
    pair('4/4 teste ascunse','hiddenPassed'),
    ...(report.transitions.keyboardWon.count?[pair('Victorie cu scor exact în Chromium','keyboardWon')]:[]),
    '',
    '| Cost OpenAI | Înainte | Acum |',
    '|:---|---:|---:|',
    ...[['Total','costUSD'],['Per prompt','perStartUSD'],['Per prototip jucabil','perPlayableUSD'],
      ['Per joc finalizat','perVerifiedUSD']].map(([name,key])=>'| '+name+' | '+money(old[key])+' | '+money(current[key])+' |'),
    '',
    'Am găsit '+before.disagreements.hiddenPassIncomplete+' cazuri cu 4/4 teste ascunse trecute și fără finalizare în prima rulare și '+report.disagreements.hiddenPassIncomplete+' în cea nouă. Numărul de jocuri finalizate care au ratat cel puțin un test ascuns a evoluat de la '+before.disagreements.hiddenMissComplete+' la '+report.disagreements.hiddenMissComplete+'. Diferențele includ variația generării și toate modificările dintre versiuni.',
    '',
  ]
}
function markdown(report){
  const {overall:m,deployment,failures,dimension,difficulty,lang,cohort}=report
  const h=m.hidden,e=m.exploration
  return [
    '# Jotcade · Test de generare cu OpenAI',
    '',
    'Staging '+deployment.site+' · AI '+deployment.ai+' · '+report.started+' – '+report.finished+' (UTC)',
    '',
    'Am trimis fiecare prompt o singură dată. Fiecare joc a pornit într-un proiect privat. Generatorul a putut să își repare singur jocul. Nu am reluat manual jocurile respinse.',
    '',
    '## Rezultate',
    '',
    '| Grup | Prompturi | Versiune jucabilă | Finalizat din prima | Finalizat automat | Verificare strictă | Cost / prompt |',
    '|:---|---:|---:|---:|---:|---:|---:|',
    section('Toate',m),section('2D',dimension['2d']),section('3D',dimension['3d']),
    section('Standard',difficulty.standard),section('Complex',difficulty.complex),
    section('Română',lang.ro),section('Engleză',lang.en),
    ...Object.entries(cohort).map(([k,v])=>section(k==='fresh62'?'Variante noi':k,v)),
    '',
    '- Prima versiune jucabilă a fost salvată fără reparații în '+rate(m.playableFirst,m.count)+' din cazuri.'+(m.playable?' Mediana timpului până la prima salvare jucabilă a fost de '+number(m.playableP50ms/1000,1)+' s, iar percentila 95 de '+number(m.playableP95ms/1000,1)+' s. Aceste durate includ numai salvările confirmate.':''),
    '- Finalizări după reparații — '+m.afterRepairs+'. Finalizări după alte verificări — '+(m.additional-m.afterRepairs)+'.',
    '- Prototipuri jucabile fără verificare finală completă — '+report.draftsOnly+'.',
    '',
    ...comparison(report),
    '## Cost OpenAI',
    '',
    '- Total înregistrat '+money(m.costUSD,6)+'. Media per prompt este '+money(m.perStartUSD)+'.',
    '- '+(m.playable?'Costul per prototip jucabil este '+money(m.perPlayableUSD)+'. Include toate reparațiile și încercările fără salvare.':'Nu există prototipuri jucabile pentru a calcula un cost unitar.'),
    '- '+(m.verified?'Costul total împărțit la numărul de jocuri finalizate este '+money(m.perVerifiedUSD)+'.':'Costul per joc finalizat nu se poate calcula fără o finalizare.')+
      (m.strict?' Pe joc validat strict este '+money(m.perStrictUSD)+'.':'')+' Suma aferentă cazurilor nefinalizate este '+money(m.failedUSD)+'.',
    '- Operații cu consum necunoscut — '+m.unknown+'. '+(m.unknown?'Sumele sunt limite inferioare. ':'')+'Calculul folosește tarifele pe token și cache ale aplicației. Nu include infrastructura Cloudflare, TVA sau eventuale reduceri de facturare.',
    '',
    '## Verificare independentă',
    '',
    'Pentru cele '+h.cases+' de cazuri Studio am păstrat ascunse patru scenarii per joc, inclusiv trasee care trebuie să eșueze sau să rămână în desfășurare. Am verificat starea finală și scorul exact. '+rate(h.passed,h.cases)+' au trecut toate cele patru scenarii. Jocuri care au trecut aceste teste și au fost finalizate de platformă — '+h.verifiedAndPassed+'.',
    '',
    'Din '+quantity(h.planned,'scenarii')+', '+h.runs+' au putut fi executate, iar '+h.passedRuns+' au trecut. Un joc absent ori incompatibil nu primește puncte. Am păstrat criteriul inițial inclusiv pentru cazul cu rezultat contestat Lantern Market.',
    '',
    '## Ce spune serverul și ce arată testele',
    '',
    '| Starea finală sau diagnosticul | Cazuri | Prototipuri | Cu teste ascunse | 4/4 trecute | Cel puțin un test ratat | Victorii în Chromium | Cost |',
    '|:---|---:|---:|---:|---:|---:|---:|---:|',
    ...Object.entries(report.diagnoses).map(([name,g])=>'| '+[diagnoses[name],g.count,g.playable,g.hidden,g.hiddenPassed,g.hiddenMiss,
      g.launched?g.won+'/'+g.launched:'—',money(g.costUSD)].join(' | ')+' |'),
    '',
    'Cazurile fără joc compatibil nu intră în coloana testelor ratate. Diagnosticul vizează ultima operație. Testele ascunse rulează pe ultima versiune salvată, care poate fi mai veche decât încercarea respinsă. Un dezacord justifică o investigație. Cele patru scenarii nu acoperă toate cerințele vizuale sau de joc.',
    '',
    ...(m.keyboard.eligible?[
      '## Tastatură în Chromium',
      '',
      'Am selectat cele '+quantity(m.keyboard.eligible,'trasee de victorie cu apăsări simple')+'. Am pornit '+quantity(m.keyboard.launched,'prototipuri')+' în playerul offline și am câștigat cu scorul exact în '+m.keyboard.passed+'. Dintre acestea, '+m.keyboard.alsoPassedHidden+' au trecut și toate cele patru simulări independente. Erori de rulare a testului — '+m.keyboard.errors+'.',
      '',
      'Prototipuri fără finalizare cu 4/4 simulări trecute și victorie în Chromium — '+report.disagreements.bothPassIncomplete+'. Prototipuri cu 4/4 simulări trecute, pornite în Chromium, fără victorie cu scor exact — '+report.disagreements.hiddenPassKeyboardMiss+'. Victorii în Chromium cu cel puțin o simulare ratată — '+report.disagreements.hiddenMissKeyboardPass+'.',
      '',
      'Tastatura reală din browser lasă timp între apăsări. Ritmul poate varia pe calculatorul de test. Un traseu nereușit nu dovedește că jocul este imposibil. Rezultatele nu modifică verificarea automată a platformei.',
      '',
    ]:[]),
    '## Explorare locală suplimentară',
    '',
    'Fără acces la traseele de victorie din testele ascunse, am explorat '+quantity(e.tested,'jocuri salvate')+'. Pentru '+e.response+' am observat o reacție la comenzi față de simularea fără comenzi. Pentru '+e.visual+' am măsurat schimbări în proiecția scenei. Am găsit '+quantity(e.won,'jocuri cu victorie prin comenzi')+' și '+e.lost+' cu cel puțin o înfrângere. Nu toate cererile prevăd o înfrângere. În '+quantity(e.limited,'cazuri')+' explorarea a atins limita de calcul.',
    '',
    'Aceste măsurători nu modifică verdictul de pe staging. Explorarea poate rata trasee valide, iar proiecția nu confirmă pixelii finali din browser.',
    '',
    '## Motivele nefinalizării',
    '',
    ...Object.entries(failures).map(([k,v])=>'- '+(labels[k]??k)+' — '+v),
    '',
    '## Cum se citesc cifrele',
    '',
    '- Jucabil înseamnă că serverul a confirmat o primă versiune controlabilă și salvată în dimensiunea cerută. Poate fi un prototip.',
    '- Finalizat înseamnă că toate etapele, istoricul versiunilor și verificările în browser sunt confirmate. Din prima exclude orice reparație înregistrată și operațiile suplimentare.',
    '- Criteriul strict cere și dovezi pentru mecanici, reacție vizuală, victorie repetabilă unde e cerută și zero verificări restante. Am exclus și rezultatele contrazise de testele ascunse. Doar cele 200 de cazuri Studio au acele teste. Criteriul nu garantează calitatea artistică sau acoperirea tuturor cerințelor posibile.',
    '- Setul fix conține 300 de prompturi folosite anterior și 200 de variante noi din 25 de familii. Comparațiile dintre grupuri sunt descriptive.',
    '',
    'Identificatorul setului este '+digest+'.',
    '',
  ].join('\n')
}
export function readOutcomes({folder},partial=false){
  const read=name=>JSON.parse(readFileSync(folder+name+'.json','utf8'))
  const manifest=read('manifest')
  assert.equal(manifest.digest,digest)
  assert.deepEqual(manifest.cases,cases)
  const audit=partial?{}:read('audit')
  const explore=partial?{}:read('explore')
  const keyboard=!partial&&existsSync(folder+'browser.json')?read('browser'):{}
  if(Object.keys(keyboard).length){
    const eligible=cases.filter(t=>t.tests?.at(-1)[0].split(';').every(s=>/^(a|b|c|up|down|left|right|wait)$/.test(s)))
    assert.deepEqual(Object.keys(keyboard).sort(),eligible.map(t=>t.id).sort(),'Run bench62-browser.mjs to finish the optional keyboard audit')
  }
  const rows=[],ids=new Set()
  let finished=''
  for(const t of cases){
    if(partial&&!existsSync(folder+t.id+'.json'))continue
    const row=read(t.id)
    if(partial&&!row.collected)continue
    assert(row.collected&&row.buildId&&!ids.has(row.buildId)&&row.calls>0)
    if(!partial){
      assert(row.removed,t.id+' still needs cleanup')
      if(t.tests)assert.equal(typeof audit[t.id]?.passed,'boolean')
      assert.equal(typeof explore[t.id]?.tested,'boolean')
    }
    assert.deepEqual(row.deployment,manifest.deployment)
    ids.add(row.buildId)
    if(row.finished>finished)finished=row.finished
    rows.push(score(t,row,audit[t.id],explore[t.id],keyboard[t.id]))
  }
  const overall=metrics(rows)
  return {manifest,rows,ids,overall,finished}
}
export function collect(partial=false){
  const {manifest,rows,ids,overall,finished}=readOutcomes(run,partial)
  if(partial)return {finished:rows.length,paidUSD:overall.costUSD,first:overall.first,verified:overall.verified,
    playable:overall.playable,unknown:overall.unknown,
    diagnoses:Object.fromEntries(Object.entries(breakdown(rows)).map(([name,g])=>[name,g.count])),
    failures:Object.fromEntries(Object.entries(
      by(rows.filter(r=>!r.verified),'cause')).map(([k,v])=>[k,v.count]))}
  assert.equal(rows.length,500)
  const report={run:run.name,digest,deployment:manifest.deployment,started:manifest.started,finished,overall,
    diagnoses:breakdown(rows),disagreements:disagreements(rows),
    internal:n(rows,'strictInternal'),draftsOnly:rows.filter(r=>r.playable&&!r.verified).length,
    failures:Object.fromEntries(Object.entries(by(rows.filter(r=>!r.verified),'cause'))
      .sort((a,b)=>b[1].count-a[1].count).map(([k,v])=>[k,v.count])),
    ...Object.fromEntries(['dimension','lang','difficulty','cohort','planner','engine'].map(k=>[k,by(rows,k)]))}
  if(run.name==='bench63'&&existsSync(runPaths('bench62').folder+'manifest.json')){
    const previous=readOutcomes(runPaths('bench62'))
    assert(![...ids].some(id=>previous.ids.has(id)),'A build ID was reused across runs')
    report.previous={deployment:previous.manifest.deployment,overall:previous.overall,
      disagreements:disagreements(previous.rows)}
    report.transitions=transitions(rows,previous.rows)
  }
  const keys=Object.keys(rows[0])
  writeFileSync(folder+'games.csv','\uFEFF'+[keys.join(','),...rows.map(row=>keys.map(k=>safe(row[k])).join(','))].join('\r\n'))
  writeFileSync(folder+'report.json',JSON.stringify(report,null,2)+'\n')
  writeFileSync(folder+'report.md',markdown(report))
  writeFileSync(folder+'index.html',view(report,rows))
  return {overall,failures:report.failures,disagreements:report.disagreements}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  assert(process.argv.length===2||process.argv.length===3&&process.argv[2]==='--progress')
  console.log(collect(process.argv[2]==='--progress'))
}
