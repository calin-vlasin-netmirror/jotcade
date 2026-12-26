// Offline report only. Run with node scripts/studio-report76.mjs first76
import {createHash} from 'node:crypto'
import {existsSync, readFileSync, writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

const validTag = tag => /^[a-z0-9-]{1,12}$/.test(tag)
const number = v => Number.isSafeInteger(v) && v >= 0 ? v : null
const code = v => typeof v === 'string' && /^[a-z_]{1,60}$/.test(v) ? v : null
const phases = {
  routing:'Trimitere', generation:'Generare', save:'Salvare', 'scenario replay':'Simulare',
  render:'Afișare', 'independent checks':'Verificare independentă', 'serial edits':'Editări locale', complete:'Finalizat'
}

// Reconstruct the denominator from the frozen prompt set, never from returned
// games. Use a single batch. Duplicate receipts cannot supply a second chance.
export function compile(matrix, tag, trials, hasImage=()=>false) {
  if (!validTag(tag) || !Array.isArray(trials)) throw Error('Expected a single tagged ledger')
  const sent=trials.filter(r=>r?.submitted===true)
  const known=sent.filter(r=>number(r.costMicros)!==null)
  const rows=Object.entries(matrix).sort(([a],[b])=>b[0].localeCompare(a[0])||a.localeCompare(b))
    .map(([id,spec])=>{
      const {tests,prompt,title,format,language}=spec
      if(!/^(regular|complex)-\d{2}$/.test(id)||tests.length!==4) throw Error('Invalid case')
      const initial={id,title,prompt,format,language,difficulty:id.split('-')[0],status:'unknown',repair:'unknown',
        checks:tests.map(([actions,expected,score])=>({actions,expected,score}))}
      const candidates=sent.filter(r=>r.id===id)
      if(candidates.length===0)return {...initial,reason:'Fără trimitere confirmată'}
      if(candidates.length!==1)return {...initial,reason:'Trimiteri multiple'}
      const [r]=candidates
      const digest=createHash('sha256').update(JSON.stringify(spec)).digest('hex')
      if(r.hash!==digest||r.tag!==tag||r.format!==format||r.language!==language||typeof r.ok!=='boolean')
        return {...initial,reason:'Rezultatul nu corespunde probei'}
      const checks=initial.checks.map(t=>{
        const matches=Array.isArray(r.checks)?r.checks.filter(c=>c?.actions===t.actions&&c.expect===t.expected&&c.score===t.score):[]
        const [c]=matches
        if(matches.length!==1||typeof c?.pass!=='boolean')return t
        const actual=code(c.actual), observed=Number.isSafeInteger(c.observed)?c.observed:null
        return {...t,actual,observed,tick:number(c.tick),pass:c.pass&&actual===t.expected&&observed===t.score}
      })
      const phase=typeof r.stage==='string'&&Object.hasOwn(phases,r.stage)?phases[r.stage]:'Etapă necunoscută'
      const valid=r.stage==='complete'&&r.status===200&&r.saved===true&&r.pageErrors===0&&r.frame?.nonFlat===true&&
        r.track?.passed===10&&number(r.local?.total)!==null&&r.local.total===r.local.passed&&checks.every(c=>c.pass)
      if(r.ok&&!valid)return {...initial,reason:'Lipsesc dovezile validării'}
      const image=id+'-'+tag+'.png'
      return {...initial,checks,phase,status:r.ok?'pass':'fail',http:number(r.status),
        image:r.frame&&hasImage(image)?image:null,diagnostic:code(r.diagnostic)||code(r.code),
        repair:r.repaired===true?'repaired':r.repaired===false?'direct':'unknown',
        repairReason:['simulation','prompt','validation'].includes(r.repairReason)?r.repairReason:null,
        repairCount:number(r.repairCount),
        generation:number(r.generationMs),playable:number(r.playableMs),cost:number(r.costMicros),
        saved:r.saved===true,frame:typeof r.frame?.nonFlat==='boolean'?r.frame.nonFlat:null,
        edits:number(r.track?.passed),errors:number(r.pageErrors),localOK:number(r.local?.passed),localN:number(r.local?.total)}
    })
  const times=rows.map(r=>r.playable).filter(Number.isFinite).sort((a,b)=>a-b)
  return {tag,rows,stamp:new Date().toISOString().slice(0,16).replace('T',' '),sent:sent.length,
    measured:times.length,p50:times[Math.ceil(times.length*.5)-1]??null,p95:times[Math.ceil(times.length*.95)-1]??null,
    unpriced:sent.length-known.length,cost:known.length?known.reduce((acc,r)=>acc+r.costMicros,0):null}
}

// In the generated document, every text value is a text node. Only a local
// PNG derived from the canonical case key and tag can become an image link.
function interactive(data) {
  const {rows}=data
  const el=id=>document.getElementById(id)
  function node(tag,text,cls) {
    const e=document.createElement(tag)
    if(text!==undefined)e.textContent=text
    if(cls)e.className=cls
    return e
  }
  const pass=r=>r.status==='pass'
  const total=rows.length,wins=rows.filter(pass),fails=rows.filter(r=>r.status==='fail')
  const pending=total-wins.length-fails.length
  const count=(list,condition)=>list.filter(condition).length
  const fmt=(n,d=0)=>n.toLocaleString('ro-RO',{minimumFractionDigits:d,maximumFractionDigits:d})
  const money=v=>Number.isFinite(v)?fmt(v/1e6,6)+' USD':'Fără estimare'
  const duration=v=>Number.isFinite(v)?fmt(v/1000,1)+' s':'—'
  const symbols={pass:'✓',fail:'×',unknown:'·'}
  const labels={pass:'Validat',fail:'Eșec',unknown:'Neconfirmat'}
  const repairs={direct:'Fără reparație',repaired:'Reparat automat',unknown:'Reparație necunoscută'}
  const caption={regular:'Standard',complex:'Complex'}
  const states={running:'în joc',lost:'înfrângere',won:'victorie'}
  const pct=(a,b)=>b?fmt(a/b*100,a*100%b?1:0)+'%':'—'
  const clean=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
  el('stamp').textContent=data.tag+'  /  '+data.stamp+' UTC'
  el('score').textContent=wins.length+' / '+total
  el('rate').textContent=pending?'Rezultat parțial':pct(wins.length,total)+' la prima cerere'
  el('progress').textContent=fails.length+(fails.length===1?' eșec':' eșecuri')+' · '+pending+' neconfirmate'
  function metric(parent,label,value,note) {
    const block=node('div',undefined,'metric')
    block.append(node('small',label),node('strong',value),node('small',note))
    parent.append(block)
  }
  const direct=count(wins,r=>r.repair==='direct'), repaired=count(wins,r=>r.repair==='repaired')
  metric(el('summary'),'Validări fără reparație',direct+' / '+total,repaired+' după reparație · '+(wins.length-direct-repaired)+' fără detalii')
  metric(el('summary'),'Până la joc · mediană',duration(data.p50),'P95 '+duration(data.p95)+' · '+data.measured+' măsurători')
  metric(el('summary'),data.unpriced?'Cost estimat cunoscut':'Cost total estimat',money(data.cost),data.sent+' trimiteri · '+data.unpriced+' fără estimare')
  for(const [key,val,label] of [['difficulty','regular','Standard'],['difficulty','complex','Complex'],['language','ro','Română'],['language','en','Engleză'],['format','2d','2D'],['format','3d','3D']]) {
    const group=rows.filter(r=>r[key]===val),success=count(group,pass)
    const button=node('button',undefined,'group')
    const track=node('span',undefined,'bar'),fill=node('span')
    fill.style.width=pct(success,group.length).replace(',','.')
    track.append(fill)
    button.append(node('span',label),node('b',success+' / '+group.length),track)
    button.onclick=()=>focusGroup(key,val)
    el('groups').append(button)
  }
  const scenarios=rows.flatMap(r=>r.checks)
  const tested=count(scenarios,t=>typeof t.pass==='boolean')
  el('verified').textContent=count(rows,r=>r.saved)+' jocuri salvate · '+count(scenarios,t=>t.pass)+' din '+tested+
    ' verificări efectuate au trecut · '+(scenarios.length-tested)+' fără rezultat · '+count(rows,r=>r.edits===10)+' serii complete de editări'
  if(data.erratum){
    const note=el('erratum')
    note.hidden=false
    note.append(node('b','Verificare separată · '+(wins.length+1)+' / '+total),
      node('p','Am identificat o așteptare greșită în proba 3 din Lantern Market înainte de a trimite acest prompt. Jocul consumă toate felinarele, deci comanda de topire nu mai are efect. Câștigul de 195 de puncte este corect. Am verificat separat aceeași versiune a jocului cu cele patru probe și zece editări locale. Scorul de sus și filtrele păstrează criteriile fixate inițial.'))
    const open=node('button','Vezi Lantern Market ↗','cause')
    open.onclick=()=>show(rows.find(r=>r.id==='complex-17'))
    note.append(open)
  }
  const reasons=new Map()
  for(const r of fails)reasons.set(r.phase,(reasons.get(r.phase)||0)+1)
  for(const [reason,n] of [...reasons].sort((a,b)=>b[1]-a[1])){
    const item=node('button',reason+' · '+n,'cause')
    item.onclick=()=>focusGroup('phase',reason)
    el('causes').append(item)
    const option=node('option',reason)
    option.value=reason
    el('phase').append(option)
  }
  if(!fails.length)el('causes').hidden=true
  function focusGroup(key,value){
    HTMLFormElement.prototype.reset.call(el('filters'))
    el(key).value=value
    if(key==='phase')el('status').value='fail'
    if(key==='repair')el('status').value='pass'
    render()
    el('list').scrollIntoView()
  }
  function show(r){
    el('title').textContent=r.title
    el('detailcode').textContent=[r.id,r.language.toUpperCase(),r.format.toUpperCase()].join('  /  ')
    const content=el('content')
    content.replaceChildren()
    const headline=[labels[r.status],r.reason||r.phase,r.diagnostic,r.http&&'HTTP '+r.http].filter(Boolean).join(' · ')
    content.append(node('b',headline,r.status),node('p',r.prompt,'prompt'))
    if(data.erratum&&r.id==='complex-17')content.append(node('p','Proba 3 are o eroare în criteriul inițial. La verificarea separată, victoria cu 195 de puncte a fost confirmată, inclusiv după zece editări locale.','pass'))
    if(r.lateTick)content.append(node('p','În simularea suplimentară, obiectivul a fost atins la pasul '+r.lateTick+' după ce am lăsat jocul să continue fără comenzi. Rezultatul inițial se păstrează.','muted'))
    if(r.phase){
      const grid=node('div',undefined,'duo')
      const reason={simulation:'simulare',prompt:'cerințe',validation:'validare'}[r.repairReason]
      metric(grid,'Generare',duration(r.generation),[repairs[r.repair],r.repairCount?'×'+r.repairCount:null,reason].filter(Boolean).join(' · '))
      metric(grid,'Până la joc',duration(r.playable),money(r.cost))
      content.append(grid,node('p',[
        r.saved?'Salvat':'Salvare neconfirmată',
        r.frame===null?'Cadru neverificat':r.frame?'Cadru cu contrast':'Cadru uniform',
        r.localN!==null&&'Teste interne '+r.localOK+'/'+r.localN,
        r.edits!==null&&'Editări '+r.edits+'/10',r.errors>0&&'Erori în pagină '+r.errors
      ].filter(Boolean).join(' · '),'muted'))
    }
    content.append(node('h3','Probe independente'),
      node('small','a = Spațiu · b = E · c = Q · + = simultan · wait = pauză. Numerele indică durata în pași la 30 Hz. Pentru tap, cele două numere sunt coordonatele clicului.'))
    for(const t of r.checks){
      const verdict=t.pass===undefined?'unknown':t.pass?'pass':'fail'
      const line=node('div',undefined,'check '+verdict)
      line.append(node('code',symbols[verdict]+'  '+t.actions),
        node('small','Așteptat · '+(states[t.expected]||t.expected)+' / '+t.score+' puncte'),
        node('small',t.pass===undefined?'Neverificat':'Observat · '+(states[t.actual]||'necunoscut')+' / '+(t.observed??'—')+' puncte'+(t.tick!==null?' · pasul '+t.tick:'')))
      content.append(line)
    }
    if(r.image){
      const link=node('a','Deschide captura ↗')
      link.href=r.image
      link.target='_blank'
      link.rel='noopener'
      link.id='screenshot'
      const img=node('img')
      img.src=r.image
      img.alt='Captură din joc'
      link.append(img)
      content.append(link)
    }
    el('details').showModal()
    el('details').scrollTop=0
  }
  function render() {
    const query=clean(el('query').value.trim())
    const selected=rows.filter(r=>['status','difficulty','language','format','repair','phase'].every(k=>!el(k).value||r[k]===el(k).value)
      &&clean([r.id,r.title,r.prompt,r.diagnostic].join(' ')).includes(query))
    el('count').textContent=selected.length+' din '+total+' · '+count(selected,pass)+' validate'
    const list=el('matrix')
    list.replaceChildren()
    if(!selected.length)list.append(node('p','Niciun joc pentru aceste filtre.'))
    for(const r of selected) {
      const item=node('button',undefined,'cell '+r.status)
      item.dataset.id=r.id
      const details=node('span')
      details.append(node('b',r.title),node('small',caption[r.difficulty]+' '+r.id.slice(-2)+' · '+r.format.toUpperCase()+' · '+r.language.toUpperCase()))
      const outcome=node('span')
      outcome.append(node('b',labels[r.status]),node('small',r.reason|| (pass(r)?repairs[r.repair]:r.phase)))
      item.append(node('span',symbols[r.status],'symbol'),details,outcome,node('small',duration(r.playable),'time'))
      item.onclick=()=>show(r)
      list.append(item)
    }
  }
  el('close').onclick=()=>el('details').close()
  el('filters').oninput=render
  el('filters').onsubmit=e=>e.preventDefault()
  el('reset').onclick=()=>{HTMLFormElement.prototype.reset.call(el('filters'));render()}
  render()
}

const documentTemplate = `<!doctype html>
<html lang="ro">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
<title>Jotcade · Prima generare</title>
<style>
:root{--bg:#0a0d14;--panel:#111722;--field:#191f2d;--fg:#f2f5fb;--muted:#b4c0d5;--line:#2c374b;--lime:#c9ff62;--coral:#ffa48e;--violet:#baa5ff;--dim:#96a2b8}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;background:var(--bg);font:15px/1.48 "Segoe UI",system-ui,sans-serif;color:var(--fg);font-variant-numeric:tabular-nums}
main,body>header,footer{width:min(1160px,93%);margin:auto}
header,section,.toolbar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px}
header{padding:23px 0;border-bottom:1px solid var(--line)}
header>b{display:flex;align-items:center;gap:12px;font-size:21px;letter-spacing:-.9px}
header>b:before{content:"";width:13px;height:13px;border-radius:3px;background:var(--lime);box-shadow:5px -5px var(--panel),6px -6px var(--lime)}
#stamp,#detailcode,code,.mono{font:13px/1.5 ui-monospace,Consolas,monospace;letter-spacing:.01em}
small,.muted,#stamp,#detailcode,footer{color:var(--muted)}
small{display:block;font-size:13px}
h1,h2,h3,p{margin:0}
h1{font-size:clamp(29px,4vw,49px);letter-spacing:-.055em;line-height:1.1;margin:10px 0}
h2{font-size:23px;letter-spacing:-.04em}
h3{font-size:17px;letter-spacing:-.02em}
.eyebrow{color:var(--violet);font-size:12px;font-weight:700;letter-spacing:.13em;text-transform:uppercase}
.intro{margin:36px 0 22px}
.intro p{max-width:750px}
.summary,.duo,#groups,#matrix{display:grid;gap:10px}
.summary{grid-template-columns:repeat(4,minmax(0,1fr))}
.duo,#matrix{grid-template-columns:repeat(2,minmax(0,1fr))}
.metric,.box,dialog,.check{background:var(--panel);border:1px solid var(--line);border-radius:17px;padding:18px}
.metric strong{display:block;font-size:clamp(23px,2.35vw,32px);line-height:1.2;letter-spacing:-.045em;margin:8px 0}
.hero{border-color:#475d35;background:linear-gradient(120deg,#243525,#121f1a)}
.hero strong,.pass,.pass b:last-child{color:var(--lime)}
.fail{color:var(--coral)}
.unknown{color:var(--dim)}
#groups{grid-template-columns:repeat(6,minmax(0,1fr));margin:10px 0 19px}
button,input,select{font:inherit;font-size:14px;min-height:42px;background:var(--field);color:var(--fg);border:1px solid var(--line);border-radius:10px;padding:9px 12px;min-width:0}
button,select,summary{cursor:pointer}
button:hover,select:hover,input:hover{border-color:var(--dim)}
:focus-visible{outline:3px solid var(--violet);outline-offset:2px}
.group{display:flex;justify-content:space-between;flex-wrap:wrap;gap:9px;background:var(--panel);padding:15px}
.group span{color:var(--muted)}
.bar{width:100%;height:6px;background:#2d374a;border-radius:10px;overflow:hidden}
.bar span{display:block;height:100%;background:var(--lime)}
.group:nth-child(3) .bar span,.group:nth-child(4) .bar span{background:var(--violet)}
.group:nth-child(n+5) .bar span{background:#6cdaff}
#causes{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:14px 0}
#causes small{margin-right:3px}
.cause{font-size:13px;color:var(--coral);border-color:#553939;background:#271d24;border-radius:30px;min-height:34px;padding:6px 12px}
details{margin:18px auto 34px;padding:14px 0;border-block:1px solid var(--line);color:var(--muted);font-size:14px}
details p{margin-top:9px;max-width:94ch}
summary{color:var(--violet);font-weight:600}
#list{scroll-margin-top:20px}
#filters{display:grid;grid-template-columns:minmax(180px,2fr) 1.2fr 1fr .85fr .8fr 1.4fr 1.35fr auto;gap:9px;align-items:end;margin:15px 0}
label{display:grid;gap:4px;min-width:0;color:var(--muted);font-size:13px}
#reset,#close{color:var(--lime);background:transparent}
#matrix{gap:7px}
.cell{display:grid;grid-template-columns:25px minmax(0,1fr) minmax(0,auto) 55px;gap:12px;align-items:center;text-align:left;min-width:0;overflow-wrap:anywhere;background:var(--panel);padding:13px}
.cell span:nth-child(2){color:var(--fg)}
.cell span:nth-child(3),.time{text-align:right}
.cell small{font-size:12px}
.cell b{display:block;margin-bottom:2px;line-height:1.3}
.symbol{display:grid;place-items:center;width:25px;height:25px;border-radius:8px;font-weight:700;font-size:17px;background:#263047}
.pass .symbol{background:#263522}
.fail .symbol{background:#40232a}
footer{font-size:13px;margin-block:25px 48px}
dialog{width:min(700px,95vw);max-height:90vh;max-height:90dvh;color:var(--fg);padding:0 20px 20px;background:var(--bg);overscroll-behavior:contain;overflow-wrap:anywhere}
dialog::backdrop{background:#05070cdf}
dialog header{align-items:start;position:sticky;top:0;background:var(--bg);padding:17px 0;margin-bottom:16px;gap:9px}
dialog h2{line-height:1.2;margin-top:4px}
dialog header div{flex:1;min-width:0}
dialog .metric{padding:13px}
dialog .metric strong{font-size:22px}
#content{display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}
#content .muted{font-size:13px}
.prompt{white-space:pre-wrap}
.check{padding:12px 14px;border-radius:10px}
.check code{font-size:14px;white-space:pre-wrap}
#screenshot{color:var(--violet)}
img{display:block;max-width:100%;border-radius:12px;margin-top:10px}
@media(max-width:1080px){
  #groups{grid-template-columns:repeat(3,minmax(0,1fr))}
  #filters{grid-template-columns:repeat(4,minmax(0,1fr))}
  #matrix{grid-template-columns:minmax(0,1fr)}
}
@media(max-width:910px){
  .summary{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media(max-width:640px){
  main,body>header,footer{width:91%}
  header{padding:15px 0}
  #stamp{font-size:11px}
  .intro{margin-top:22px}
  #groups,#filters{grid-template-columns:repeat(2,minmax(0,1fr))}
  .summary,#groups,.duo{gap:7px}
  .metric,.group{padding:12px}
  .metric strong{font-size:21px}
  .cell{grid-template-columns:22px minmax(0,1fr) minmax(0,38%);gap:10px;padding:12px 9px}
  .cell small{font-size:11px}
  .time{display:none}
  .symbol{width:22px;height:22px}
  input,select{padding-inline:7px;font-size:16px}
  dialog{padding-inline:12px}
  dialog h2{font-size:19px}
  .duo small{font-size:12px}
  .duo .metric{padding:10px}
}
@media(max-width:490px){
  .summary{grid-template-columns:minmax(0,1fr)}
  .summary .metric{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px;align-items:center}
  .summary .metric strong{grid-column:2;grid-row:1/3;margin:0;font-size:18px}
  .summary .metric small:first-child{color:var(--fg);font-weight:600}
  .summary .metric small:last-child{font-size:12px}
  .summary .hero strong{font-size:28px}
  .group{font-size:13px;gap:6px}
}
</style>
</head>
<body>
<header><b>Jotcade</b><span id="stamp"></span></header>
<main>
<div class="intro">
<div class="eyebrow">Studio &nbsp; / &nbsp; OpenAI · Staging</div>
<h1>Jocuri reușite din prima</h1>
<p class="muted">O singură apăsare pe „Generate game” pentru fiecare prompt. Reparațiile automate din aceeași cerere sunt incluse în rezultat.</p>
</div>
<div id="summary" class="summary">
<div class="metric hero"><small id="rate"></small><strong id="score"></strong><small id="progress"></small></div>
</div>
<div id="groups" aria-label="Validări din totalul planificat pe grup"></div>
<small id="verified"></small>
<div hidden id="erratum" style="margin-top:18px;border-left:3px solid #f8c779;padding:4px 16px;line-height:1.5"></div>
<div id="causes"><small>Eșecuri pe etape</small></div>
<details><summary>Cum interpretăm rezultatele</summary>
<p>Fiecare joc pornește dintr-o conversație nouă. Reușita cere salvarea unei ciorne private, verificările interne, patru probe independente cu stare finală și punctaj exacte, pornirea previzualizării fără erori în pagină și zece editări locale succesive de lumină și sunet. Comenzile probelor rămân locale.</p>
<p>Numitorul include toate prompturile planificate. O trimitere duplicată, incompletă sau fără corespondență sigură rămâne neconfirmată. O cerere Studio poate include mai multe apeluri OpenAI. Numărul de reparații reflectă doar informația raportată de Studio. Costurile însumează estimările disponibile, inclusiv pentru cererile eșuate.</p>
<p>Timpul până la joc începe la apăsare și include generarea, salvarea, simularea și pornirea previzualizării. Mediana și percentila 95 folosesc toate previzualizările cronometrate. SwiftShader redă cadrul în browser. Contrastul arată doar că există conținut vizual. Probele automate nu evaluează calitatea artistică, fluiditatea pe GPU sau toate traseele posibile.</p>
<p>Acest lot măsoară jocuri Creative cu reguli verificabile prin taste și clicuri. Rezultatele descriu strict aceste cereri. Grupurile de limbă, format și complexitate includ aceleași jocuri.</p>
</details>
<section id="list"><h2>Rezultate pe joc</h2><small aria-live="polite" id="count"></small></section>
<form id="filters">
<label>Caută<input id="query" type="search" placeholder="Titlu, mecanică, ID"></label>
<label>Validare<select id="status"><option value="">Toate</option><option value="pass">Validat</option><option value="fail">Eșec</option><option value="unknown">Neconfirmat</option></select></label>
<label>Dificultate<select id="difficulty"><option value="">Toate</option><option value="regular">Standard</option><option value="complex">Complex</option></select></label>
<label>Limbă<select id="language"><option value="">Toate</option><option value="ro">RO</option><option value="en">EN</option></select></label>
<label>Format<select id="format"><option value="">Toate</option><option value="2d">2D</option><option value="3d">3D</option></select></label>
<label>Reparație<select id="repair"><option value="">Toate</option><option value="direct">Fără reparație</option><option value="repaired">Automată</option><option value="unknown">Necunoscută</option></select></label>
<label>Etapă eșuată<select id="phase"><option value="">Toate</option></select></label>
<button type="button" id="reset">Resetează</button>
</form>
<div id="matrix"></div>
</main>
<footer>Deschide un joc pentru a vedea promptul, comenzile și rezultatele. Capturile disponibile se află în același director cu raportul.</footer>
<dialog id="details" aria-labelledby="title"><header><div><span id="detailcode"></span><h2 id="title"></h2></div><button id="close">Închide</button></header><div id="content"></div></dialog>
<script>`

export function report(data){
  const json=JSON.stringify(data).replaceAll('<','\\u003c')
  return documentTemplate+'('+interactive.toString()+')('+json+')</script></body></html>\n'
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [tag,...extra]=process.argv.slice(2)
  if(!tag||!validTag(tag)||extra.length)throw Error('Use one batch tag, e.g. node scripts/studio-report76.mjs first76')
  const {matrix}=await import('./studio-prompts76.mjs')
  if(Object.keys(matrix).length!==100)throw Error('Expected 100 prompt definitions')
  const dir=new URL('../local-report/quality/',import.meta.url)
  const {trials}=JSON.parse(readFileSync(new URL('matrix-'+tag+'-trials.json',dir),'utf8'))
  const data=compile(matrix,tag,trials,image=>existsSync(new URL(image,dir)))
  if(tag==='first76'&&existsSync(new URL('audit76.json',dir))){
    const {corrected,raw,adjusted,late}=JSON.parse(readFileSync(new URL('audit76.json',dir),'utf8'))
    for(const note of late??[]){
      const row=data.rows.find(r=>r.id===note.id)
      if(row&&row.checks[note.index-1]?.pass===false&&number(note.tick)!==null)row.lateTick=note.tick
    }
    const r=data.rows.find(row=>row.id==='complex-17')
    if(raw.n===100&&raw.passed===data.rows.filter(r=>r.status==='pass').length&&adjusted===raw.passed+1&&
      corrected?.id===r.id&&corrected.edits===10&&corrected.corrected===true&&corrected.original===false&&
      corrected.hash===createHash('sha256').update(JSON.stringify(matrix[r.id])).digest('hex')&&
      r.status==='fail'&&r.checks[2].actual==='won'&&r.checks[2].observed===195)data.erratum=true
  }
  writeFileSync(new URL('first76.html',dir),report(data))
  const count=status=>data.rows.filter(r=>r.status===status).length
  console.log({tag,pass:count('pass'),fail:count('fail'),unknown:count('unknown'),sent:data.sent,costMicros:data.cost,unpriced:data.unpriced})
}
