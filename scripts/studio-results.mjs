// Offline snapshot. node scripts/studio-results.mjs live75 [retest1 retest2 ...]
import {createHash} from 'node:crypto'
import {readFileSync, existsSync, writeFileSync} from 'node:fs'
import {matrix} from './studio-prompts.mjs'
import {summarize} from './studio-benchmark.mjs'

const dir=new URL('../local-report/quality/',import.meta.url)
const tags=process.argv.slice(2)
if(!tags.length) tags.push('live75')
if(new Set(tags).size!==tags.length||tags.some(x=>!/^[a-z0-9-]{1,12}$/.test(x))) throw Error('Expected unique batch tags')
const topics=['Rover','Colete','Turn de apărare','Comerț în port','Relicvă','Livadă','Rună magică','Tren','Misiune spațială','Cheie','Scafandru','Pod','Negociere','Cursă','Far','Curier','Avion','Grădină','Robot','Expediție']
const themes=['Noapte polară','Amurg electric','Apus arămiu','Pădure cu felinare','Lagună albastră']
const cases=Object.entries(matrix).map(([id,{format,prompt,tests}])=>{
  const [,i,v]=id.split('-').map(Number)
  return {id,i,v,topic:topics[i-1],theme:themes[v-1],format:format.toUpperCase(),lang:prompt.startsWith('Creează')?'RO':'EN',prompt,tests}
}).sort((a,b)=>a.i-b.i||a.v-b.v)

const stages={routing:'Trimitere',generation:'Generare',save:'Salvare','scenario replay':'Simulare',render:'Randare','independent checks':'Verificări independente','serial edits':'Editări locale',complete:'Finalizat'}
const safe=x=>typeof x==='string'&&/^[a-z_]{1,60}$/.test(x)?x:undefined
const number=x=>Number.isSafeInteger(x)&&x>=0?x:undefined
const digest=id=>createHash('sha256').update(JSON.stringify(matrix[id])).digest('hex')

// Export only aggregate receipts and known test fields. No API messages, account data, IDs or stack traces.
function readBatch(tag){
  const {trials}=JSON.parse(readFileSync(new URL('matrix-'+tag+'-trials.json',dir),'utf8'))
  const rows={}, receipts=trials.filter(r=>r?.submitted===true)
  const auditFile=['visual','base'].map(s=>new URL('matrix-'+tag+'-audit-'+s+'.json',dir)).find(path=>existsSync(path))
  const audit=auditFile?JSON.parse(readFileSync(auditFile,'utf8')):null
  const observations=new Map()
  if(audit?.summary?.tag===tag)for(const record of audit.results){
    const flags=new Set(record.review.map(signal=>signal.id))
    observations.set(record.name,[
      ...(record.hard.length?['Simularea extinsă a detectat o problemă.']:[]),
      ...(flags.has('objective-language')||flags.has('hud-language')?['Verifică limba obiectivului și a interfeței.']:[]),
      ...(flags.has('possible-key-alias')||flags.has('hold-prompt')||flags.has('control-guide')?['Verifică indicațiile pentru tastatură.']:[]),
      ...(flags.has('early-open-reset')?['O încercare de deschidere înainte de final nu resetează codul. Verifică dacă aceasta trebuie să conteze drept greșeală.']:[]),
      ...([...flags].some(id=>id.startsWith('replace-')||id.startsWith('out-of-order-'))?['Și o secvență alternativă a dus la victorie. Verifică dacă regulile permit asta.']:[]),
      ...([...flags].some(id=>id.startsWith('no-draw-difference-'))?['Verifică feedbackul vizual după fiecare acțiune.']:[]),
      ...(audit.summary.humanReview?.silentAmongPassing.includes(record.name)?['Imaginea a rămas identică cu cea de repaus înainte de victorie.']:[]),
    ])
  }
  const counts=new Map()
  for(const r of receipts) counts.set(r.id,(counts.get(r.id)||0)+1)
  for(const r of receipts){
    const {id}=r
    if(typeof id!=='string'||!Object.hasOwn(matrix,id)||r.tag!==tag||counts.get(id)!==1||r.hash!==digest(id)||typeof r.ok!=='boolean') continue
    const expected=matrix[id]
    if(r.format!==expected.format||r.language!==(expected.prompt.startsWith('Creează')?'ro':'en'))continue
    const file=id+'-'+tag+'.png'
    const checks=expected.tests.map(([actions,expect,score])=>{
      if(!Array.isArray(r.checks))return
      const matches=r.checks.filter(c=>c?.actions===actions&&c.expect===expect&&c.score===score)
      const [check]=matches
      if(matches.length===1&&typeof check.pass==='boolean') return {pass:check.pass,actual:safe(check.actual),observed:number(check.observed)}
    })
    // A green cell needs the full success evidence produced by studio-batch.
    // Unmatched receipts still contribute to usage, never to the success rate.
    if(r.ok&&(r.stage!=='complete'||!r.saved||r.frame?.nonFlat!==true||r.track?.passed!==10||r.pageErrors!==0||
      !checks.every((c,i)=>c?.pass&&c.actual===expected.tests[i][1]&&c.observed===expected.tests[i][2])))continue
    rows[id]={ok:r.ok,signals:observations.get(id)||[],stage:typeof r.stage==='string'&&Object.hasOwn(stages,r.stage)?stages[r.stage]:'Necunoscută',diagnostic:safe(r.diagnostic),code:safe(r.code),
      status:number(r.status),generationMs:number(r.generationMs),playableMs:number(r.playableMs),tokens:number(r.tokens),
      costMicros:number(r.costMicros),repaired:r.repaired===true,pageErrors:number(r.pageErrors),saved:r.saved===true,
      frame:r.frame&&typeof r.frame.nonFlat==='boolean'?{nonFlat:r.frame.nonFlat,contrast:number(r.frame.contrast),bins:number(r.frame.bins)}:undefined,
      screenshot:r.frame&&existsSync(new URL(file,dir))?file:undefined,
      track:r.track&&number(r.track.passed)!==undefined?{passed:r.track.passed}:undefined,
      local:r.local?{passed:number(r.local.passed),total:number(r.local.total)}:undefined,checks}
  }
  const sample=Object.values(rows)
  const summary=summarize(sample.map(r=>({...r,checks:r.checks.filter(Boolean)})))
  const usage=summarize(receipts.map(r=>({costMicros:number(r.costMicros)})))
  return {tag,rows,summary,sent:receipts.length,unknown:receipts.length-sample.length,unsent:trials.length-receipts.length,
    cost:usage.payable,tokens:receipts.reduce((n,r)=>n+(number(r.tokens)??0),0),unknownTokens:receipts.filter(r=>number(r.tokens)===undefined).length}
}
const batches=tags.map(readBatch)
const data=JSON.stringify({batches,cases,themes,stamp:new Date().toISOString().slice(0,16).replace('T',' ')}).replaceAll('<','\\u003c')

const html=`<!doctype html>
<html lang="ro"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' file:">
<title>Jotcade · Benchmark Studio</title>
<style>
:root{color-scheme:dark;--lime:#c1fc59;--fg:#f6f7fb;--muted:#acb4c3;--line:#2e323e;--bg:#101116;--panel:#181a21;--fail:#ffad8d}
*{box-sizing:border-box}
body{background:var(--bg);color:var(--fg);margin:auto;max-width:1160px;padding:0 clamp(14px,4vw,54px) 56px;font:15px/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums}
header,.flex{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
header{padding:22px 0;border-bottom:1px solid var(--line);justify-content:space-between}
.logo{font-size:22px;font-weight:900;letter-spacing:-1px}
.logo:before{content:"J";display:inline-block;text-align:center;color:var(--bg);background:var(--lime);border-radius:10px 10px 10px 3px;margin-right:9px;width:34px;transform:rotate(-7deg)}
small,.note,footer{color:var(--muted);font-size:13px}
h1,h2,h3,p{margin:0}
h1{font-size:clamp(30px,5vw,45px);line-height:1.13;letter-spacing:-.05em;margin:30px 0 10px}
h2{margin:24px 0 10px;font-size:21px;letter-spacing:-.5px}
h3{font-size:16px;margin-bottom:6px}
em,a{color:var(--lime);font-style:normal}
a{display:inline-block;margin-top:8px}
.bad{color:var(--fail)}
button,input,select{font:inherit;font-size:14px;border:1px solid var(--line);background:var(--panel);color:inherit;border-radius:10px;min-width:0;padding:9px 12px}
button,select{cursor:pointer}
button:hover,select:hover{border-color:var(--lime)}
:focus-visible{outline:2px solid white;outline-offset:2px}
.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:12px 0}
.bar{display:flex;background:var(--line);height:6px;border-radius:6px;overflow:hidden}
.bar span{background:var(--lime)}
.bar span+span{background:var(--fail)}
.slice{display:flex;flex-wrap:wrap;gap:4px 20px;margin:13px 0 4px}
.slice>*{white-space:nowrap}
.causes button{font-size:13px;padding:5px 8px;background:var(--bg);display:inline-block;text-align:left}
article,section{background:var(--panel);border:1px solid var(--line);border-radius:15px;padding:16px;min-width:0}
strong{display:block;font-size:clamp(21px,2.6vw,31px);letter-spacing:-.04em;margin:6px 0}
article:first-child strong{color:var(--lime)}
section{margin:14px 0}
section p+p,section p+small{display:block;margin-top:6px}
.toolbar>*{flex:auto}
.toolbar input{flex:2 1 155px}
#legend{display:flex;gap:14px;flex-wrap:wrap;margin:14px 0 10px;color:var(--muted);font-size:13px}
#count{margin-left:auto}
.grid{display:grid;grid-template-columns:1.4fr repeat(5,1fr);align-items:center;gap:6px;margin-top:6px}
.grid>b{font-size:14px;line-height:1.25}
.grid small{display:block;font-weight:400}
.grid.head{font-size:12px;color:var(--muted);text-align:center;position:sticky;top:0;background:var(--bg);padding:10px 0;z-index:1}
.cell{padding:0;height:43px;font-weight:650;color:var(--muted);background:#1c1f27}
.cell.pass{background:#263524;color:var(--lime);border-color:#314528}
.cell.fail{background:#3b2828;color:var(--fail);border-color:#553533}
.cell:hover{border-color:white}
.cell:disabled{opacity:.15;cursor:auto;border-color:transparent}
footer{margin-top:24px;padding-top:18px;border-top:1px solid var(--line)}
dialog{background:var(--bg);color:var(--fg);border:1px solid #494d58;border-radius:18px;padding:0 20px 8px;width:min(94vw,670px);max-height:91dvh;overflow:auto;overflow-wrap:anywhere}
dialog::backdrop{background:#040508c9}
dialog header{position:sticky;top:0;background:var(--bg);padding:15px 0;flex-wrap:nowrap}
dialog h2{margin:0}
#close{font-size:20px;padding:4px 13px}
#prompt{margin:14px 0;white-space:pre-wrap}
.check{padding:9px 0;border-bottom:1px solid var(--line);display:grid;grid-template-columns:1fr 1.2fr;gap:4px;font-size:14px}
.check small{grid-column:1/-1}
body:has(dialog[open]){overflow:hidden}
@media(max-width:760px){
.metrics{grid-template-columns:1fr 1fr}
article{padding:12px}
.grid{grid-template-columns:1.8fr repeat(5,1fr);gap:4px}
.grid>b{font-size:12px;overflow-wrap:anywhere}
.grid.head span{font-size:0}
.grid.head span:before{content:attr(data-code);font-size:12px}
.cell{font-size:12px}
.slice{font-size:13px;gap:5px 12px}
.toolbar input{flex-basis:100%}
#legend{gap:9px}
dialog{padding:0 12px}
small,.note{font-size:12px}
}
</style>
<body>
<header><span class="logo">Jotcade</span><small id="date"></small></header>
<main>
<h1>Studio · Generarea jocurilor</h1>
<p class="note">100 de prompturi OpenAI în Studio · 20 de scenarii cu câte 5 variante · Română și engleză · 2D și 3D</p>
<div id="overview"></div>
<div id="budget"></div>
${existsSync(new URL('gpu75.md',dir))?'<a href="gpu75.md">Raport separat pe GPU real ↗</a>':''}
<div id="totals"></div>
<h2 id="scenarios">Rezultate pe scenarii</h2>
<div class="toolbar flex">
<select id="view" aria-label="Lot" hidden><option value="latest">Ultima probă</option><option value="first">Prima rulare</option></select>
<input id="query" type="search" aria-label="Caută în prompturi" placeholder="Caută o mecanică sau un cod…">
<select id="status" aria-label="Rezultat"><option value="">Toate rezultatele</option><option value="fail">Eșecuri</option><option value="pass">Reușite</option><option value="unknown">Necunoscute</option></select>
<select id="lang" aria-label="Limbă"><option value="">RO + EN</option><option>RO</option><option>EN</option></select>
<select id="format" aria-label="Format"><option value="">2D + 3D</option><option>2D</option><option>3D</option></select>
<button id="reset">Resetează</button>
</div>
<div id="legend"><em>✓ Reușit</em><span class="bad">× Eșuat</span><span>· Necunoscut</span><span id="count"></span></div>
<div id="matrix"></div>
</main>
<footer>Selectează o celulă pentru prompt, comenzi, rezultate și captură, dacă este disponibilă. Semnalele din auditul extins sunt separate de verdictul inițial și apar în detalii. Verificările mecanicilor sunt automate. Ele testează două secvențe incomplete, o așteptare și o victorie cu punctaj exact. Latența include generarea, salvarea, simularea și pornirea previzualizării. Randarea folosește SwiftShader. Contrastul unui cadru confirmă doar prezența conținutului vizual. Stilul se evaluează manual. Fiecare serie de zece editări locale schimbă iluminarea și sunetul, fără cost OpenAI.</footer>
<dialog id="details" aria-labelledby="title"><header><h2 id="title"></h2><button aria-label="Închide" id="close">×</button></header><p id="prompt"></p><div id="runs"></div></dialog>
<script>
const {batches,cases,themes,stamp}=${data}
const el=id=>document.getElementById(id)
const first=batches[0]
const latest=Object.assign({},...batches.map(b=>b.rows))
const fmt=(n,d=0)=>n.toLocaleString('ro-RO',{minimumFractionDigits:d,maximumFractionDigits:d})
const time=ms=>Number.isFinite(ms)?fmt(ms/1000,1)+' s':'—'
const money=n=>Number.isSafeInteger(n)?fmt(n/1e6,6)+' USD':'necunoscut'
const outcome=r=>!r?'unknown':r.ok?'pass':'fail'
const label={pass:'Reușit',fail:'Eșuat',unknown:'Necunoscut'}
const symbol={pass:'✓',fail:'×',unknown:'·'}
const sum=field=>batches.reduce((n,b)=>n+field(b),0)
const lower=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
const diagnostics={playtest_trigger:'Declanșarea acțiunii',playtest_input:'Comenzi',playtest_geometry:'Geometrie',playtest_interaction:'Interacțiune',playtest_points:'Punctaj',playtest_objective:'Obiectiv',playtest_win:'Victorie',playtest_loss:'Înfrângere',playtest_progress:'Progres',playtest_draw:'Afișare'}
const reason=r=>r.diagnostic||r.code||(r.frame&&!r.frame.nonFlat?'Cadru uniform':r.pageErrors?'Eroare în pagină':r.checks.some(c=>c&&!c.pass)?'Rezultat neașteptat':r.stage)
const explanation=key=>diagnostics[key]||key
const card=(title,value,detail)=>'<article><small>'+title+'</small><strong>'+value+'</strong><small>'+detail+'</small></article>'
const units=(n,one,many)=>fmt(n)+(n===1?' '+one:((n%100>=20||n>0&&n%100===0)?' de ':' ')+many)
const costText=(n,unknown,total)=> (unknown===total?'Cost necunoscut':money(n))+(unknown?' · '+unknown+' fără estimare':'')
const budget=b=>costText(b.cost.estimatedCostMicros,b.cost.unknown,b.sent)
const delta=(base,r)=>!base||!r?'Fără pereche':base.ok===r.ok?'Neschimbat':r.ok?'Recuperat':'Regresie'
const tally=(list,f)=>list.filter(f).length
const retest=c=>batches.slice(1).filter(b=>b.rows[c.id]).map(b=>delta(first.rows[c.id],b.rows[c.id]))
const rowName=(b,i)=>i?'Retestare '+i+' · '+b.tag:'Prima rulare · '+b.tag
el('date').textContent='Staging  /  '+stamp+' UTC'

const {passed,total,timeToPlayableMs:t,requirements:q,frames,privateEditTracks:tracks}=first.summary
const tried=Object.values(first.rows)
const rejected=tried.filter(r=>!r.ok)
const ratio=(n,d)=>d?fmt(n*100/d,1)+'%':'—'
const failures=new Map()
for(const row of rejected) failures.set(reason(row),(failures.get(reason(row))||0)+1)
const splits=rows=>['RO','EN','2D','3D'].map(g=>{
  const subset=cases.filter(c=>c.lang===g||c.format===g).map(c=>rows[c.id]).filter(Boolean)
  return '<span>'+g+' '+tally(subset,r=>r.ok)+'/'+subset.length+'</span>'
})
const excluded=b=>(b.unknown?' · '+units(b.unknown,'rezultat','rezultate')+' fără corespondență sigură':'')+(b.unsent?' · '+units(b.unsent,'cerere netrimisă','cereri netrimise'):'')
el('totals').innerHTML='<h2>'+rowName(first,0)+'</h2><div class="bar" aria-hidden="true"><span style="width:'+passed+'%"></span><span style="width:'+rejected.length+'%"></span></div><div class="metrics">'+
  card('Jocuri validate',passed+' / '+total,'<span class="bad">'+units(rejected.length,'eșec','eșecuri')+'</span> · '+(cases.length-total)+' fără rezultat')+
  card('Verificări reușite',ratio(q.matched,q.observed),q.matched+' din '+q.observed+' măsurate · '+(cases.length*4-q.observed)+' lipsă')+
  card('Până la joc · mediană',time(t.p50),'P95  '+time(t.p95)+' · '+units(t.n,'măsurătoare','măsurători'))+
  card('Cost estimat · USD',first.sent>first.cost.unknown?fmt(first.cost.estimatedCostMicros/1e6,6):'—',units(first.sent,'trimitere','trimiteri')+' · '+first.cost.unknown+' fără estimare')+
  '</div><div class="slice">'+splits(first.rows).join('')+'</div><p class="note">'+frames.nonFlat+'/'+frames.observed+' cadre cu contrast · '+tracks.verifiedTen+'/'+tracks.measured+' serii de 10 editări locale reușite · '+tally(tried,r=>r.repaired)+' cu reparații automate raportate'+excluded(first)+'</p>'+
  (rejected.length?'<section><h3>Unde s-au oprit jocurile</h3><div class="causes flex">'+[...failures].sort((a,b)=>b[1]-a[1]).map(([key,n])=>'<button data-code="'+key+'" title="Filtrează după '+key+'"><span class="bad">'+n+'</span> · '+explanation(key)+'</button>').join('')+'</div></section>':'')
const sent=sum(b=>b.sent),unknown=sum(b=>b.unknownTokens)
el('budget').innerHTML='<section><h3>Consum OpenAI · toate rulările</h3><p><em>'+costText(sum(b=>b.cost.estimatedCostMicros),sum(b=>b.cost.unknown),sent)+'</em> · '+units(sent,'prompt trimis','prompturi trimise')+' · '+(unknown===sent?'Tokeni necunoscuți':units(sum(b=>b.tokens),'token raportat','tokeni raportați'))+(unknown?' · '+unknown+' fără număr de tokeni':'')+'</p><small>Estimări din răspunsurile furnizorului, inclusiv cererile eșuate. Verificările și editările locale sunt gratuite.</small></section>'
if(batches.length>1){
  const all=Object.values(latest)
  const repeated=cases.filter(c=>retest(c).length)
  const recovered=tally(repeated,c=>delta(first.rows[c.id],latest[c.id])==='Recuperat')
  const regressed=tally(repeated,c=>delta(first.rows[c.id],latest[c.id])==='Regresie')
  const valid=tally(all,r=>r.ok)
  const checks=all.flatMap(r=>r.checks.filter(Boolean))
  const latencies=all.map(r=>r.playableMs).filter(Number.isFinite).sort((a,b)=>a-b)
  const durationAt=p=>time(latencies[Math.ceil(latencies.length*p)-1])
  el('overview').innerHTML='<section><h3>Ultima probă disponibilă pentru fiecare prompt</h3><div class="metrics">'+
    card('Jocuri validate',valid+' / '+all.length,'Rezultate combinate')+
    card('Retestate',repeated.length,'Prompturi distincte')+
    card('Recuperate',recovered,'Față de primul rezultat')+
    card('Regresii',regressed,'Au trecut inițial')+
    '</div><div class="slice">'+splits(latest).join('')+'</div>'+
    '<p class="note">'+tally(checks,c=>c.pass)+' din '+(cases.length*4)+' verificări planificate reușite · '+(cases.length*4-checks.length)+' fără rezultat · '+tally(all,r=>r.track?.passed===10)+' serii de 10 editări locale reușite · Timp până la joc pentru '+latencies.length+' rezultate, mediană '+durationAt(.5)+' și P95 '+durationAt(.95)+'</p>'+
    '<p class="note">Pentru '+(all.length-repeated.length)+' prompturi s-a păstrat proba inițială. Fiecare retestare înlocuiește rezultatul precedent, inclusiv când noua încercare a eșuat. Loturile individuale apar mai jos.</p></section>'
  el('view').hidden=false
  el('view').onchange=render
  el('totals').innerHTML+='<h2>Retestări față de prima rulare</h2><p class="note">Comparația folosește același ID și același conținut al testului. Fiecare lot se compară separat cu prima rulare.</p>'+
    batches.slice(1).map((b,i)=>{
      const changes=Object.entries(b.rows).map(([id,r])=>delta(first.rows[id],r))
      const count=k=>tally(changes,c=>c===k)
      return '<section><h3>'+rowName(b,i+1)+'</h3><p>Reușite '+b.summary.passed+'/'+b.summary.total+' · <em>'+units(count('Recuperat'),'recuperare','recuperări')+'</em> · <span class="bad">'+units(count('Regresie'),'regresie','regresii')+'</span> · '+count('Neschimbat')+' fără schimbări · '+count('Fără pereche')+' fără pereche</p><small>'+budget(b)+' · '+units(b.sent,'trimitere','trimiteri')+' · P50 '+time(b.summary.timeToPlayableMs.p50)+' · P95 '+time(b.summary.timeToPlayableMs.p95)+excluded(b)+'</small></section>'
    }).join('')
  el('status').insertAdjacentHTML('beforeend','<option value="retested">Retestate</option><option value="Recuperat">Recuperate</option><option value="Regresie">Regresii</option>')
  el('legend').insertAdjacentHTML('beforeend','<span>↻ Retestat</span>')
}
function render(){
  const query=lower(el('query').value.trim())
  const filter=el('status').value
  let shown=0
  const recent=batches.length>1&&el('view').value==='latest'
  let html='<div class="grid head"><span data-code="Scenariu">'+(recent?'Ultima probă':'Prima rulare')+'</span>'+themes.map((name,i)=>'<span data-code="V'+(i+1)+'">'+name+'</span>').join('')+'</div>'
  for(let i=0;i<cases.length;i+=5){
    const group=cases.slice(i,i+5)
    let matched=false
    const cells=group.map(c=>{
      const r=(recent?latest:first.rows)[c.id],k=outcome(r),changes=retest(c),again=changes.length>0
      const show=(!filter||filter===k||filter==='retested'&&again||changes.includes(filter))&&(!el('lang').value||c.lang===el('lang').value)&&(!el('format').value||c.format===el('format').value)&&
          lower([c.topic,c.id,c.prompt,c.theme,r&&reason(r),r&&explanation(reason(r))].join(' ')).includes(query)
      if(show){shown++;matched=true}
      const title=c.topic+' · '+c.theme+' · '+c.format+' · '+label[k]+(again?' · Retestat':'')
      return '<button class="cell '+k+'" data-id="'+c.id+'" aria-label="'+title+'" title="'+title+'" '+(show?'':'disabled')+'>'+symbol[k]+' '+c.format+(again?' ↻':'')+'</button>'
    }).join('')
    if(matched)html+='<div class="grid"><b>'+group[0].topic+'<small>'+group[0].lang+'</small></b>'+cells+'</div>'
  }
  el('matrix').innerHTML=shown?html:'<p>Niciun rezultat pentru aceste filtre.</p>'
  el('count').textContent=shown+' din '+cases.length
}
const names={running:'în curs',won:'victorie',lost:'înfrângere'}
const state=(status,score)=>(names[status]||status||'—')+' · '+(score??'—')+' pct.'
const controls={a:'Spațiu',b:'E',c:'Q',left:'←',right:'→',up:'↑',down:'↓',wait:'Pauză'}
const commands=s=>s.replace(/[a-z]+/g,w=>controls[w]||w).replaceAll(';',' › ').replaceAll('+',' + ')
function show(c){
  el('title').textContent=c.topic+' · '+c.theme+' · '+c.format
  el('prompt').textContent=c.prompt
  el('runs').innerHTML=batches.map((b,i)=>{
    const r=b.rows[c.id]
    const heading='<section><h3>'+rowName(b,i)+'</h3>'
    if(!r&&i)return ''
    if(!r)return heading+'<p class="note">Rezultat necunoscut pentru acest prompt.</p></section>'
    const checks=c.tests.map(([actions,expect,score],index)=>{
      const check=r.checks[index]
      return '<div class="check"><b>'+commands(actions)+'</b><span class="'+(check&&!check.pass?'bad':'')+'">'+(!check?'· Nemăsurat':(check.pass?'✓ ':'× ')+state(check.actual,check.observed))+'</span><small>Așteptat — '+state(expect,score)+'</small></div>'
    }).join('')
    const details=[r.stage,r.status&&'HTTP '+r.status,r.code,r.diagnostic&&diagnostics[r.diagnostic],r.diagnostic,r.pageErrors&&r.pageErrors+' erori în pagină',r.repaired&&'Reparație automată',r.saved&&'Salvat privat'].filter(Boolean)
    const frame=r.frame?(r.frame.nonFlat?'Cadru vizibil':'Contrast insuficient')+' · contrast '+r.frame.contrast+' · '+r.frame.bins+' culori grupate':'Cadru nemăsurat'
    return heading+'<p class="'+(r.ok?'':'bad')+'">'+label[outcome(r)]+(i?' · '+delta(first.rows[c.id],r):'')+' · '+details.join(' · ')+'</p><p class="note">Generare '+time(r.generationMs)+' · Până la joc '+time(r.playableMs)+' · Cost '+money(r.costMicros)+' · '+(r.tokens??'—')+' tokeni</p>'+
      (r.signals.length?'<p class="bad">Audit separat · '+r.signals.join(' ')+'</p>':'')+
      checks+'<p class="note">'+frame+' · Teste interne '+(r.local?r.local.passed+'/'+r.local.total:'—')+' · Editări locale '+(r.track?r.track.passed+'/10':'—')+'</p>'+
      (r.screenshot?'<a target="_blank" rel="noopener" href="'+r.screenshot+'">Deschide captura jocului ↗</a>':'')+'</section>'
  }).join('')
  el('details').showModal()
  el('details').scrollTop=0
}
el('matrix').onclick=e=>{const cell=e.target.closest('button');if(cell)show(cases.find(c=>c.id===cell.dataset.id))}
el('close').onclick=()=>el('details').close()
const filters=['query','lang','format','status'].map(el)
filters.forEach(field=>field.oninput=render)
el('reset').onclick=()=>{filters.forEach(f=>f.value='');el('view').value='latest';render()}
document.querySelectorAll('.causes button').forEach(button=>button.onclick=()=>{
  el('reset').click()
  el('view').value='first'
  el('query').value=button.dataset.code
  el('status').value='fail'
  render()
  el('scenarios').scrollIntoView()
})
render()
</script></body></html>`
writeFileSync(new URL('benchmark75.html',dir),html)
console.log('local-report/quality/benchmark75.html',batches.map(({tag,sent,summary})=>({tag,sent,matched:summary.total,passed:summary.passed})))
