// Offline report. All model output is data and appears only in text nodes.
import {labels} from './bench63-comparison.mjs'

function browse({run,overall:m,deployment,failures,diagnoses,disagreements,previous,transitions},rows,labels){
  const $=id=>document.getElementById(id)
  const pct=(x,n)=>n?(100*x/n).toLocaleString('ro',{maximumFractionDigits:1})+'%':'—'
  const dollars=x=>x==null?'—':x.toLocaleString('ro',{minimumFractionDigits:2,maximumFractionDigits:4})+' USD'
  function add(parent,tag,value){
    const node=document.createElement(tag)
    if(value!==undefined)node.textContent=value
    parent.appendChild(node)
    return node
  }
  $('version').textContent='Staging '+deployment.site+'  ·  AI '+deployment.ai
  $('name').textContent='Jotcade / Benchmark '+(run==='bench63'?'63':'62')
  for(const [name,value,detail] of [
    ['Prototip jucabil',pct(m.playable,m.count),m.playable+' salvări în formatul cerut'],
    ['Finalizat din prima',pct(m.first,m.count),m.first+' fără reparații sau apeluri suplimentare'],
    ['Finalizat automat',pct(m.verified,m.count),m.verified+' inclusiv după reparații'],
    ['Cost mediu / prompt',dollars(m.perStartUSD),dollars(m.costUSD)+' în total'],
  ]){
    const card=add($('cards'),'article')
    add(card,'span',name)
    add(card,'strong',value)
    add(card,'small',detail)
  }
  const h=m.hidden
  $('audit').textContent=h.passed+' din '+h.cases+' au trecut toate cele patru scenarii independente, inclusiv '+(h.passed-h.verifiedAndPassed)+' cu verificarea Jotcade incompletă.'
  if(m.keyboard.eligible)$('audit').append(' În Chromium, '+m.keyboard.passed+' victorii cu scor exact din '+m.keyboard.launched+' jocuri pornite, pe '+m.keyboard.eligible+' trasee selectate cu apăsări simple.')
  $('cost').textContent=(m.playable?'Costul mediu per prototip jucabil este '+dollars(m.perPlayableUSD)+', inclusiv încercările fără salvare. ':'')+
    'Costul efectiv per joc finalizat '+(m.verified?'este '+dollars(m.perVerifiedUSD)+', cu tot cu încercările oprite.':'nu poate fi calculat în absența unei finalizări.')+
    ' Sunt incluse reparațiile. '+(m.unknown?'Există '+m.unknown+' operații fără consum confirmat. Sumele sunt minime.':'Toate operațiile au consum raportat.')
  if(previous){
    add($('comparison'),'h2','Aceleași prompturi, două rulări')
    const table=add($('comparison'),'table')
    const head=add(add(table,'thead'),'tr')
    for(const title of ['Indicator','Înainte','Acum'])add(head,'th',title)
    const body=add(table,'tbody')
    const line=(name,oldValue,value)=>{
      const tr=add(body,'tr')
      add(tr,'th',name).scope='row'
      add(tr,'td',oldValue)
      add(tr,'td',value)
    }
    for(const [name,key] of [['Prototip jucabil','playable'],['Finalizare din prima','first'],['Finalizare automată','verified'],
      ['Verificare strictă','strict'],['4/4 teste ascunse','hiddenPassed'],['Victorie în Chromium','keyboardWon']]){
      const p=transitions[key]
      if(p.count)line(name,(p.both+p.declined)+'/'+p.count,(p.both+p.improved)+'/'+p.count)
    }
    const prev=previous.disagreements
    line('4/4 teste trecute, fără finalizare',prev.hiddenPassIncomplete,disagreements.hiddenPassIncomplete)
    line('Finalizat cu test ascuns ratat',prev.hiddenMissComplete,disagreements.hiddenMissComplete)
    for(const [title,key] of [['Cost total','costUSD'],['Cost / prompt','perStartUSD'],['Cost / prototip','perPlayableUSD'],['Cost / finalizare','perVerifiedUSD']]){
      const usd=x=>x==null?'—':dollars(x)
      line(title,usd(previous.overall[key]),usd(m[key]))
    }
    add($('comparison'),'small','Prima rulare · Staging '+previous.deployment.site+' · AI '+previous.deployment.ai+
      '. Cazurile fără joc nu sunt considerate teste ratate. Cele patru teste acoperă o parte din cerințe.')
  }
  for(const [key,group] of Object.entries(diagnoses??{})){
    add($('diagnosis'),'option',labels[key]+' · '+group.count).value=key
  }
  const causes={simulation:'Simulare',requirements:'Cerințe',mechanic:'Mecanică',capacity:'Capacitate',service:'Serviciu',browser:'Browser',
    validation:'Validare',planning:'Plan',environment:'Decor',other:'Alt motiv',output:'Răspuns',recovery:'Cost reparații',dimension:'Dimensiune',evidence:'Dovezi',clarification:'Clarificare'}
  for(const [reason,count] of Object.entries(failures)){
    const item=add($('cause'),'option',(causes[reason]??reason)+' · '+count)
    item.value=reason
  }
  function draw(){
    const query=$('query').value.toLowerCase()
    const subset=rows.filter(r=>(!$('dim').value||r.dimension===$('dim').value)&&
      (!$('diagnosis').value||r.diagnosis===$('diagnosis').value)&&
      (!$('cause').value||r.cause===$('cause').value)&&
      (!$('filter').value||r[$('filter').value])&&[r.id,r.title,r.prompt,r.error,r.genre].join(' ').toLowerCase().includes(query))
    if($('sort').value==='cost')subset.sort((a,b)=>b.costMicros-a.costMicros)
    const spend=subset.reduce((total,r)=>total+r.costMicros,0)
    $('count').textContent=subset.length+' / '+m.count+' cazuri  ·  '+dollars(spend/1e6)
    const list=$('cases')
    list.replaceChildren()
    if(!subset.length)add(list,'p','Niciun caz pentru filtrele selectate.')
    for(const r of subset){
      const item=add(list,'details')
      const head=add(item,'summary')
      add(head,'small',r.dimension.toUpperCase()+' · '+r.lang.toUpperCase())
      const name=add(head,'div')
      add(name,'strong',r.title||r.id)
      add(name,'small',r.id+' · '+r.difficulty+' · '+r.genre)
      const status=add(head,'b',r.verified?'Finalizat':r.playable?'Prototip':'Oprit')
      status.className=r.verified?'pass':r.playable?'play':'stop'
      add(head,'span',r.hidden?(r.hiddenPassed?'4/4 teste':r.hiddenRuns?r.hiddenHits+'/4 teste':'Fără rulare'):'—')
      add(head,'span',dollars(r.costUSD))
      const body=add(item,'div')
      add(body,'small',labels[r.diagnosis]??labels.unknown)
      add(body,'p',r.prompt)
      if(r.keyboardStatus)add(body,'p','Chromium · '+(r.keyboardWon?'Victorie confirmată':r.keyboardStatus)+(r.keyboardScore!=null?' · '+r.keyboardScore+' puncte':''))
      if(r.error)add(body,'p',r.error).className='stop'
      add(body,'small',[r.planner||'Planificator necunoscut',r.engine,r.calls+' operații',r.repairs+' reparații',
        r.playable?'Prima salvare în '+(r.playableMs/1000).toFixed(1)+' s':'Fără prototip confirmat',r.unknown?'Cost incomplet':'Cost raportat'].join(' · '))
    }
  }
  for(const id of ['dim','filter','diagnosis','cause','query','sort'])$(id).addEventListener('input',draw)
  draw()
}

export function view(report,rows){
  const data=JSON.stringify([report,rows,labels]).replaceAll('<','\\u003c')
  return `<!doctype html><html lang="ro"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'">
  <title>Jotcade · Generare dintr-un prompt</title><style>
  *{box-sizing:border-box}html{color-scheme:dark}body{margin:auto;max-width:1250px;padding:32px 4%;font:16px/1.5 system-ui;background:#0d1016;color:#f4f5fa}
  header,summary,#tools{display:flex;align-items:center;gap:12px;flex-wrap:wrap}header{justify-content:space-between}
  header b,.pass{color:#bcfa55}small{display:block;color:#b1bbca;font-size:13px}
  h1{font-size:clamp(30px,5vw,56px);letter-spacing:-.045em;line-height:1.1;margin:46px 0 24px}
  #cards{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}article,select,input{border-radius:12px;background:#191d26;border:1px solid #343945}
  article{padding:18px}article strong{display:block;font-size:clamp(24px,2.6vw,33px);letter-spacing:-.04em}
  article span,summary span{font-size:14px;color:#dce0ea}#audit{font-size:19px;color:#b0eaff;margin-bottom:6px}#cost{color:#c1c9dc;margin:0 0 24px}
  #tools{margin-top:20px;gap:8px}select,input{padding:11px;color:inherit;max-width:100%;font:inherit;font-size:14px}input{flex:auto}
  table{border-collapse:collapse;width:100%;font-size:clamp(13px,2vw,16px);margin-bottom:14px;font-variant-numeric:tabular-nums}
  th,td{padding:7px 4px;border-bottom:1px solid #303541;text-align:right}th:first-child{text-align:left;font-weight:500}
  tbody td:last-child{color:#b0eaff}#comparison{margin-bottom:20px}
  summary{cursor:pointer;padding:13px 5px;display:grid;grid-template-columns:15px 74px 1fr 95px 88px 110px;gap:11px;list-style:none}
  summary:before{content:'+';color:#bdff59}details[open]>summary:before{content:'−'}summary span:last-child{text-align:right;font-variant-numeric:tabular-nums}
  #cases details{border-top:1px solid #303541}summary:hover{background:#191d26}#cases details>div{padding:0 24px 18px;overflow-wrap:anywhere}
  summary div{min-width:0}summary strong{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .stop{color:#ffba86}.play{color:#80d8ff}#count{color:#b1bbca;font-size:14px}
  @media(max-width:880px){#cards{grid-template-columns:1fr 1fr}summary{grid-template-columns:12px 1fr 95px}summary>small{display:none}summary span:nth-last-child(2){grid-column:2}article{padding:12px}}
  @media(max-width:500px){#cards{grid-template-columns:1fr}article strong{font-size:23px}summary{font-size:14px}summary span{font-size:12px}}
  </style><header><b id="name"></b><small id="version"></small></header>
  <h1>Generare dintr-un prompt</h1><div id="cards"></div><p id="audit"></p><p id="cost"></p>
  <section id="comparison"></section>
  <details><summary>Metodă și limite</summary>
  <p>Am încercat fiecare prompt o singură dată pe staging. Din 500 de cereri, 300 provin din suitele anterioare și 200 sunt variante noi. Datele interne de verificare sunt separate de cele patru teste ascunse, disponibile pentru 200 de cereri.</p>
  <p>Un prototip se poate deschide, dar poate fi incomplet. Finalizarea automată cere toate etapele, istoricul salvat și verificările în browser. Criteriul strict cere și dovezi pentru mecanici și răspuns vizual, fără verificări restante sau contradicții în testele ascunse. Costurile sunt estimări OpenAI. Infrastructura Cloudflare este exclusă.</p>
  <p>Diagnosticul vine de la server și privește ultima încercare. Testele ascunse verifică versiunea salvată, uneori anterioară schimbării respinse. Un dezacord cere investigație. Motivul afișat separat grupează mesajele de oprire și poate fi diferit de diagnostic.</p>
  </details><h2>Rezultate individuale</h2><div id="tools">
  <input type="search" aria-label="Caută" placeholder="Caută jocul, promptul sau eroarea" id="query">
  <select aria-label="Format" id="dim"><option value="">2D și 3D</option><option value="2d">2D</option><option value="3d">3D</option></select>
  <select aria-label="Rezultat" id="filter"><option value="">Toate rezultatele</option><option value="playable">Prototip jucabil</option><option value="verified">Finalizat</option><option value="strict">Verificare strictă</option><option value="hiddenPassed">4/4 teste ascunse</option><option value="hiddenPassIncomplete">4/4 fără finalizare</option><option value="hiddenMissComplete">Finalizat cu test ratat</option><option value="bothPassIncomplete">4/4 și victorie fără finalizare</option><option value="keyboardWon">Victorie în Chromium</option><option value="observedWin">Victorie în simulare</option></select>
  <select aria-label="Diagnostic" id="diagnosis"><option value="">Toate diagnosticele</option></select>
  <select aria-label="Motiv" id="cause"><option value="">Toate motivele</option></select>
  <select aria-label="Ordine" id="sort"><option value="">Ordinea testării</option><option value="cost">Cost descrescător</option></select>
  </div><p id="count" aria-live="polite"></p><div id="cases"></div><script>(${browse.toString()})(...${data})</script></html>`
}
