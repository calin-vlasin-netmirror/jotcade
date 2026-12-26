// Build a local, portable and anonymized evidence pack. Reads only controlled
// QA material. No signed URLs, account ids, Worker bindings or raw logs in it.
import {readFileSync,writeFileSync} from 'node:fs'
import {zipSync} from 'fflate'
import {strict as assert} from 'node:assert'
import {cases} from './creator-cases.mjs'
import {gates,ledger,base,data} from './quality-ledger.mjs'

const [version,shards='g',profile='after']=process.argv.slice(2)
assert(/^0\.1\.\d+$/.test(version))
const draft=process.argv.includes('--draft')
const folder=base+'/showcase'
const games=data(folder+'/games.json')
const {rounds,metered,summary:s}=ledger()
const audit=gates(shards,profile)
const {passed,flows,charts,flight}=audit
if(!draft){
  const touch=data(base+'/touch-offline.json')
  assert.deepEqual(touch.map(t=>t.name),['pearlbound','lighthouse'])
  assert(touch.every(t=>t.phase==='won'&&t.scores.at(-1)>1000))
  audit.offlineScores=touch.map(t=>t.scores.at(-1))
  const browsers=data('local-report/guest-staging/results.json')
  assert.deepEqual(browsers.map(b=>b.name).sort(),['chromium','firefox','webkit'])
  for(const b of browsers){
    assert(b.switched&&!b.errors.length&&!b.blocked.length)
    for(const game of ['pearl','orbit']){
      assert(b.checks.some(c=>c.game===game&&c.widths.includes(320)&&c.widths.includes(1366)&&c.score===(game==='pearl'?100:50)))
    }
  }
  audit.guestBrowsers=browsers.map(b=>({name:b.name,version:b.version,widths:b.checks[0].widths}))
}
const jobs=flows.filter(x=>x.status==='passed')
assert(draft||jobs.length===flows.length&&jobs.length>=30&&audit.deployed&&charts.every(c=>!c.errors&&!c.overflow))
const read=p=>readFileSync(p,'utf8')
const assets=new Set(['games.json'])
function image(name,path){
  assert(/^[a-z0-9.-]+$/.test(name))
  writeFileSync(folder+'/'+name,readFileSync(path))
  assets.add(name)
  return name
}
image('jotcade.svg','public/jotcade.svg')
for(const f of ['lighthouse.png','pearlbound.png'])assets.add(f)
for(const k of ['before','after']){
  image(k+'.png','local-report/hud-layout/orchard-r9-864'+(k==='before'?'-before':'')+'.png')
  image('world-'+k+'.png','local-report/world-markers/'+k+'-960.png')
}
image('dock-before.png',base+'/station-r11.png')
image('dock-after.png',base+'/station-r14.png')
const phones=[
  ['playthrough/second-390','Alege comenzi și rezultat'],
  ['recovery/restorable-320','Recuperează o propunere'],
  ['route-finder/pearlbound-without','Elimină o comandă'],
  ['balance/lighthouse-result-390','Compară recompensele'],
].map(([p,title],i)=>[image('studio-'+i+'.png','local-report/'+p+'.png'),title])
for(const k of ['2d','3d'])image(k+'.webm','local-report/highlights-native/'+k+'.webm')

const number=(n,digits=0)=>n.toLocaleString('ro-RO',{maximumFractionDigits:digits,minimumFractionDigits:digits})
const usd=n=>number(n/1e6,6)+' USD'
const pct=(a,b)=>number(100*(a-b)/a)
const kb=b=>number(b/1000,1)+' KB'
const home=charts.find(c=>c.route==='home'&&c.width===390)
const edit=metered.findLast(r=>r.ok&&r.name==='remix')
const tab={'home':'Acasă','discover':'Explore','studio':'Acces Studio','play':'Rooftop Rush','playground':'Remix 3D','pearl':'Remix 2D'}
const status={won:'Victorie',lost:'Înfrângere',running:'Jocul continuă'}
const safe=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const gestures={up:'↑',down:'↓',left:'←',right:'→',a:'Spațiu',b:'E',c:'Q',wait:'Așteaptă',tap:'Atinge'}
const showInputs=str=>safe(str.replace(/[a-z]+/g,x=>gestures[x]??x).replaceAll(';',' · '))
const list=(items,render)=>items.map(render).join('')
const errors=rounds.filter(r=>!r.ok)
function gallery(g){
  assets.add(g.name+'.html');assets.add(g.name+'.png');assets.add(g.name+'.jotcade.json')
  const prompt=cases[g.name]?.prompt
  return `<article data-kind="${g.format}"><a tabindex="-1" aria-hidden="true" href="${g.name}.html"><img loading="lazy" width="864" height="486" alt="" src="${g.name}.png"></a>
    <div class="gameinfo"><span class="strap">${g.format.toUpperCase()} &nbsp;·&nbsp; ${g.tag==='starter'?'Jotcade':g.tag==='remix'?'R17 · grafică refăcută manual':'OpenAI / '+g.tag.toUpperCase()}</span>
    <h3>${safe(g.title)}</h3><p>${safe(g.subtitle)}</p>
    ${g.proof?`<details><summary>Vezi secvența câștigătoare</summary><code>${showInputs(g.proof)}</code><p>${g.trials.length} trasee verificate independent. Duratele sunt în pași de simulare, 30 pe secundă.</p></details>`:''}
    ${prompt?`<details><summary>Vezi promptul original</summary><textarea aria-label="Prompt pentru ${safe(g.title)}" readonly rows="6">${safe(prompt)}</textarea><button class="copy" type="button">Copiază promptul</button><span role="status"></span></details>`:''}
    <div class="row"><a href="${g.name}.html" aria-label="Joacă ${safe(g.title)}">▶ &nbsp; Joacă</a><a download href="${g.name}.html" aria-label="Descarcă ${safe(g.title)} în format HTML">HTML ↓</a><a download href="${g.name}.jotcade.json" aria-label="Descarcă proiectul ${safe(g.title)}">Proiect JSON ↓</a></div></div></article>`
}
function compare(id,title,explanation){
  return `<figure><div class="comparison" id="${id||'hud'}"><img loading="lazy" alt="Înainte. ${safe(title)}" src="${id}before.png"><img loading="lazy" alt="După. ${safe(title)}" src="${id}after.png"></div>
    <input type="range" aria-label="${safe(title)}" aria-controls="${id||'hud'}" value="44" min="0" max="100">
    <figcaption class="legend"><b>Înainte</b><span>Glisează pentru comparație</span><b>După</b></figcaption>
    <p class="note">${safe(explanation)}</p></figure>`
}
const contents=`<!doctype html>
<html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><title>Jotcade · Teste și jocuri | ${version}</title><link rel="icon" href="jotcade.svg">
<style>${read('scripts/quality-report.css')}</style></head>
<body><header><div class="wordmark"><img src="jotcade.svg" alt="">Jotcade</div>
<nav aria-label="Raport"><a href="#joaca">Jocuri</a><a href="#studio">Studio</a><a href="#masuratori">Performanță</a><a href="#teste">Teste</a></nav>
<b class="good">${draft?'Verificare locală':'Staging'} · v${version}</b></header>
<main>
<div class="hero">
  <div><div class="strap">Atelierul creatorului &nbsp;/&nbsp; Raport de testare</div>
  <h1>De la idee<br>la <em>joc.</em></h1>
  <p class="intro">Încearcă un joc, schimbă-i regulile și verifică rezultatul. Ai ${games.length} exemple jucabile offline, fiecare cu un proiect editabil. Două pot fi personalizate direct pe site, fără cont.</p>
  <div class="buttons"><a class="btn" href="https://staging.jotcade.com/try#orbit.Lagoon.90.2">Editează 3D ↗</a>
  <a class="btn sub" href="https://staging.jotcade.com/try#pearl.Strong.36.100">Editează 2D ↗</a></div></div>
  <figure><a href="lighthouse.html"><img src="lighthouse.png" alt="Deschide Northlight Keeper, joc 3D offline" width="960" height="540"></a>
  <figcaption><strong>Northlight Keeper</strong><a href="lighthouse.html">Joacă offline →</a></figcaption></figure>
</div>
<div class="stats">
<div><strong>${number(passed)}</strong><span>teste automate trecute</span></div>
<div><strong>${jobs.length}/${flows.length}</strong><span>verificări locale, inclusiv compilarea</span></div>
<div><strong>−${pct(home.from,home.to)}%</strong><span>trafic la deschiderea paginii principale, 390 px</span></div>
<div><strong>${number(s.total/1e6,2)} USD</strong><span>cost OpenAI estimat din rapoarte</span></div></div>
<section id="joaca"><div class="strap">01 &nbsp;/&nbsp; Biblioteca de test</div><h2>Deschide un joc</h2>
<p class="intro">Fișierele se deschid direct în browserul de pe calculator. Pentru 3D ai nevoie de WebGL 2. Exemplele OpenAI provin din testele private pe staging. La Orbital Courier am refăcut manual grafica, titlul și descrierea. Am păstrat regulile și testele din R17. Varianta originală a picat verificarea vizuală. Jocurile sunt scurte, create pentru a izola câte o combinație de reguli.</p>
<p class="note"><b>HTML</b> deschide jocul offline. Pentru a-l modifica, descarcă <b>Proiect JSON</b>, intră în <a href="https://staging.jotcade.com/studio">Studio</a> și alege <b>Creative</b>. În <b>Start from a game</b>, alege <b>Import project</b> și salvează o copie privată. Importul păstrează regulile jocului. O nouă generare din același prompt poate da alt rezultat și consumă credite.</p>
<div class="filters" role="group" aria-label="Dimensiune"><button data-filter="all" aria-pressed="true">Toate · ${games.length}</button>
<button data-filter="2d" aria-pressed="false">2D</button><button data-filter="3d" aria-pressed="false">3D</button></div>
<div class="games">${list(games,gallery)}</div></section>
<section id="studio"><div class="strap">02 &nbsp;/&nbsp; O încercare de cinci minute</div>
<div class="split"><div><h2>Ce se schimbă dacă sari un pas?</h2>
<ol class="steps"><li>Deschide <a href="https://staging.jotcade.com/try#pearl">Pearlbound</a>, modifică valoarea unei perle și încearcă jocul.</li>
<li>Salvează o copie privată. În <b>Test game</b> alege <b>Find a win</b>, apoi <b>Show replay</b>. Căutarea pornește de la traseele salvate.</li>
<li>Deschide <b>What if I skip a move?</b> și rejoacă o variantă. Verifică dacă o comandă poate lipsi. O căutare scurtă poate rata soluții.</li>
<li>Folosește <b>Pin check</b>, apoi <b>Balance</b> și <b>Compare runs</b>. Aplică schimbarea doar după comparație.</li></ol></div>
${compare('','Alinierea textelor','Aceeași scenă generată, la 864 px. Din 48 de cadre comparate, doar cinci au avut nevoie de repoziționări.')}
</div><div class="phones">${list(phones,([src,cap])=>`<figure><a href="${src}"><img loading="lazy" src="${src}" alt="${cap}"></a><figcaption>${cap}</figcaption></figure>`)}</div></section>
<section><div class="strap">03 &nbsp;/&nbsp; Ce vede jucătorul</div><div class="split">
${compare('world-','Etichete cu ancoră 3D','Comparație controlată pe aceeași scenă, cu marcajele schimbate în copia de test. Geometria rămâne identică.')}
<div><h2>Etichete legate de obiecte</h2><p class="intro">La primul joc cu drona, regulile funcționau. Numele celor trei docuri ajungeau însă în același colț. Comanda <code>worldLabel</code> proiectează acum eticheta în funcție de poziția obiectului și a camerei. Nu verifică dacă un alt obiect ascunde marcajul.</p>
<p class="note">Pe site, verifică imaginile din <b>Art Studio</b> înainte de generare. Un cer personalizat poate ascunde fundalul selectat.</p></div></div>
<div class="split" style="margin-top:2rem">
<div><h2>Unde au ajuns docurile?</h2><p class="intro">Același prompt a cerut trei platforme și un cer cu stele. În R11, am putut câștiga jocul, dar scena afișa apă, iar etichetele se suprapuneau. Am înregistrat o eroare vizuală.</p>
<p class="note">În R14, jocul reparat automat afișează cele trei stații în spațiu. Verificarea include acum și suprafețele desenate efectiv. Cele patru probe de joc au trecut. Acestea sunt două generări diferite. Compoziția unei scene poate varia între încercări.</p>
<a href="station.html">Încearcă jocul cu drona →</a></div>
${compare('dock-','Două generări reale pentru același prompt','R11 și R14, capturi din joc pe staging. Primul rezultat a fost exclus din galerie.')}
</div>
<div class="clips">${list(['2d','3d'],kind=>`<figure><video controls muted playsinline preload="metadata" src="${kind}.webm"></video>
<figcaption>Secvență capturată din rejucare · ${kind.toUpperCase()} · WebM fără sunet</figcaption></figure>`)}</div></section>
<section id="masuratori"><div class="strap">04 &nbsp;/&nbsp; Performanță</div><h2>Mai puțin de încărcat</h2>
<p class="intro">Măsurători în Chromium pe staging, în sesiuni noi. Sunt incluse resursele încărcate în afara documentului HTML. JavaScript folosește o estimare gzip din același build. Coloana CLS măsoară cât se deplasează elementele la încărcare.</p>
<div class="table" tabindex="0" role="region" aria-label="Transfer în funcție de lățime"><table><thead><tr><th>Pagină</th><th>Ecran</th><th>Inițial</th><th>Acum</th><th>JS gzip</th><th>CLS</th></tr></thead><tbody>
${list(charts,c=>`<tr><td>${tab[c.route]}</td><td>${c.width} px</td><td>${c.from?kb(c.from):'—'}</td><td class="${c.from&&c.to<c.from?'good':''}">${kb(c.to)}</td><td>${kb(c.js)}</td><td>${number(c.cls,4)}</td></tr>`)}
</tbody></table></div>
<p class="note">Pentru paginile noi  nu există valoare inițială. Ecranele mobile au fost emulate. Rezultatele de laborator variază în funcție de conexiune și de celelalte procese de pe calculator.</p>
${audit.guestBrowsers?`<p class="note"><b>Jocuri fără cont</b> · ${audit.guestBrowsers.map(b=>safe(b.name+' '+b.version.split('.')[0])).join(' / ')}. Am verificat opțiunile din link, trecerea între jocuri și dispunerea la ${audit.guestBrowsers[0].widths.join(', ')} px. Am obținut 100 de puncte în Pearlbound și 50 în Northlight Keeper în fiecare browser.</p>`:''}
${audit.offlineScores?`<p class="note"><b>Jocuri offline</b> · Am câștigat și cele două jocuri demonstrative cu atingeri simulate în Chromium la 390 px, fără rețea. Am obținut ${number(audit.offlineScores[0])} de puncte în Pearlbound și ${number(audit.offlineScores[1])} în Northlight Keeper. Bonusurile pot varia cu timpul de joc.</p>`:''}
<p class="note"><b>Randare pe RTX 3060 Laptop</b> · Northlight Keeper, 960 × 540, profil Medium. Pentru ${flight.gpu.n} cadre după încălzire, percentila 95 a fost de ${number(flight.gpu.p95,2)} ms pe GPU și ${number(flight.cpu.p95,2)} ms pe CPU. Victoria a fost înregistrată la pasul ${flight.result.tick}, cu ${number(flight.result.score)} de puncte. Acești timpi descriu randarea din acest test.</p></section>
<section id="teste"><div class="strap">05 &nbsp;/&nbsp; Dovezi și limite</div><h2>Ce a ieșit la teste</h2>
<p class="intro">În evaluările private cu OpenAI, ${s.passed} din ${s.attempts} încercări contorizate au încheiat întregul scenariu. Am inclus respingerile și reluările. Am adăugat prompturi pe parcurs și am repetat unele cazuri dificile după corecții. Eșantionul de evaluare nu estimează rata generală de succes a platformei.</p>
<p class="note">Am verificat și manual imaginile din testele orbitale. Am reclasificat trei rezultate pentru erori de decor sau mișcare. La R17, testul nou a semnalat și cele două nave decorative care apăreau în plus. Calitatea vizuală a celorlalte jocuri poate varia. În unele scene, etichetele sunt mici sau combină româna și engleza.</p>
<p class="note">La testul cu balize din R12, am schimbat în copia locală recompensa de la 45 la 81 de puncte. Rejucarea aceleiași secvențe a dat exact noul scor.</p>
<p class="note">În cazul editării verificate pe ${edit.tag.toUpperCase()}, recompensa a crescut de la 250 la 400 de puncte pentru fiecare cristal. La pasul ${edit.comparison.tick}, totalul a crescut de la ${number(edit.comparison.before)} la ${number(edit.comparison.after)}. Comenzile de desen au rămas identice la fiecare pas.</p>
<p class="note">${audit.guest175?'Pe staging, un vizitator a câștigat 175 de puncte în versiunea 2 a jocului generat și editat în română. Am retras linkul nelistat și am verificat că jocul nu mai poate fi accesat prin el. ':''}Testele live folosesc conturi temporare. Toate conturile create în această serie au fost eliminate.</p>
<p class="note">Separat de tabel, am rulat ${audit.e2e.length} fluxuri Studio. ${audit.e2e.filter(r=>r.ok).length} au trecut integral. Un flux poate include două cereri contorizate. În proba E, jocul a funcționat la creare, dar modificarea recompensei a fost respinsă deoarece verificarea a rămas la valoarea veche. Modificarea testului se face acum doar la cerere explicită, cu aceeași secvență și același moment al victoriei.</p>
<div class="table" tabindex="0" role="region" aria-label="Runde plătite"><table><thead><tr><th>Rundă</th><th>Reușite</th><th>Încercări</th><th>Cost estimat</th></tr></thead><tbody>
${list(s.recent,r=>`<tr><td>${r.tag.toUpperCase()}</td><td class="${r.passed===r.n?'good':'attention'}">${r.passed}</td><td>${r.n}</td><td>${usd(r.cost)}</td></tr>`)}
</tbody></table></div>
<p class="note">Totalul de ${usd(s.total)} include și ${s.otherReceipts} cereri din testele separate de creare, editare și publicare. Costurile sunt estimări Jotcade, inclusiv revizuirile interne. Nu am modificat plafonul contului.</p>
<details class="ledger"><summary>Toate încercările oprite sau cu discrepanțe · ${errors.length}</summary><ul>
${list(errors,t=>`<li>${safe(t.tag+' / '+t.name)} · ${safe(t.diagnostic||t.stage)} · ${t.status||'fără generare'} · ${t.costMicros==null?'fără consum':usd(t.costMicros)}</li>`)}
</ul><p>O eroare de configurare anterioară generării apare separat. Un răspuns 200 cu o discrepanță nu este marcat drept succes.</p></details>
<details class="ledger"><summary>Testele locale și durata lor · ${jobs.length}/${flows.length}</summary><ul>
${list(flows,f=>`<li>${safe(f.name)} · ${number(f.elapsed/1000,1)} s · ${f.status==='passed'?'trecut':'de investigat'}</li>`)}</ul></details>
${audit.focused?.length?`<p class="note">Verificări locale repetate după ajustările pentru ecrane mici · ${audit.focused.filter(f=>f.status==='passed').length}/${audit.focused.length}.</p>`:''}
<details class="ledger"><summary>Comenzi și rezultate pentru jocurile incluse</summary>${list(games.filter(g=>g.trials.length),g=>`<h3>${safe(g.title)}</h3><ul>${list(g.trials,t=>`<li><code>${showInputs(t.actions)}</code> · ${status[t.actual]} · ${t.observed} p · pasul ${t.tick}</li>`)}</ul>`)}
<p>Două verificări din scenariul „contract” au fost incluse în prompt. Scenariile de evaluare sunt păstrate în afara jocurilor.</p></details>
<p class="note">Aceste probe verifică reguli, trasee scurte și operații în browser. Nu demonstrează că orice joc poate fi construit, că fiecare rezultat e fidel vizual sau că serviciul este pregătit pentru trafic de producție. <a href="metrics.json">Date agregate JSON</a></p>
</section></main>
<footer><strong>Documentație consultată</strong><br>
<a href="https://developers.openai.com/api/docs/guides/evaluation-best-practices/">OpenAI · Evaluare</a>
<a href="https://create.roblox.com/docs/production/game-design/onboarding">Roblox · Primele minute</a>
<a href="https://itch.io/docs/creators/quality-guidelines">itch.io · Prezentare</a>
<a href="https://dev.epicgames.com/documentation/en-us/fortnite/publishing-from-the-creator-portal-in-fortnite-creative">Epic · Publicare</a>
<a href="https://web.dev/articles/vitals">Web Vitals</a>
<a href="https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/captureStream">MDN · Captură</a>
</footer>
<script>
for(const copy of document.querySelectorAll('button.copy'))copy.addEventListener('click',async()=>{
  const source=copy.previousElementSibling,notice=copy.nextElementSibling
  try{await navigator.clipboard.writeText(source.value);notice.textContent='Copiat'}
  catch{source.focus();source.select();notice.textContent='Text selectat. Copiază cu Ctrl+C sau ⌘C.'}
})
for(const input of document.querySelectorAll('input[type=range]')){
  const update=()=>document.getElementById(input.getAttribute('aria-controls')).style.setProperty('--cut',input.value+'%')
  input.addEventListener('input',update)
  update()
}
for(const button of document.querySelectorAll('[data-filter]'))button.addEventListener('click',()=>{
  for(const peer of document.querySelectorAll('[data-filter]'))peer.setAttribute('aria-pressed',String(peer===button))
  for(const card of document.querySelectorAll('[data-kind]'))card.hidden=button.dataset.filter!=='all'&&card.dataset.kind!==button.dataset.filter
})
</script></body></html>`
writeFileSync(folder+'/index.html',contents)
writeFileSync(folder+'/metrics.json',JSON.stringify({version,...audit},null,2))
assets.add('metrics.json')
assets.add('index.html')
if(!draft){
  const files=Object.fromEntries([...assets].map(file=>['Jotcade/'+file,readFileSync(folder+'/'+file)]))
  writeFileSync(base+'/Jotcade.zip',zipSync(files,{level:5}))
}
console.log({version,games:games.length,passed,flows:jobs.length,cost:s.total,attempts:s.attempts,completed:s.passed})
