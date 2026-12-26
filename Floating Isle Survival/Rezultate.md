# Floating Isle Survival

Joc 3D de supraviețuire generat în AI Developer pe staging Jotcade v0.1.56.

Deschide **Floating Isle Survival.html** într-un browser cu WebGL 2. Pentru editare în Jotcade, intră în Studio → Creative → Import project, selectează **Floating Isle Survival.jotcade.json** și apasă **Save private copy**. Fișierul cu sufixul **AI v8** păstrează versiunea generată înainte de ajustările manuale. **Plan Developer.json** documentează pașii și testele, separat de proiectul importabil.

## Cum se joacă

- Mișcă-te cu WASD sau cu săgețile. Sari cu Space. Adună obiectele trecând peste ele.
- Apasă E pentru a transforma un lemn într-un kit. Cu Q plasezi o turelă în locul în care te afli.
- Dacă ai minereu și un cristal, dar nu mai ai lemn, E îmbunătățește arma. Dacă ai lemn, jocul fabrică mai întâi un kit.
- Ține apăsat clicul pe joc pentru a trage spre cel mai apropiat adversar. Mișcă-te în timpul luptei cu bossul. Pe ecran tactil, A corespunde săriturii, B fabricării, C construcției. Ține apăsat pe teren pentru a trage.

## Testul cu OpenAI

Am pornit cu textul propus în conversație.

> Creează un joc 3D de supraviețuire pe o insulă plutitoare. Vreau resurse colectabile, crafting, construcții defensive, inventar, inamici care atacă în valuri și un boss. Împarte implementarea în pași și testează fiecare mecanică.

Planul inițial avea patru pași. Am împărțit lupta și apărarea bazei în pași separați, am precizat rețetele, comenzile, valorile și regulile atacurilor și am adăugat corecții. Am schimbat testele propuse de model când nu măsurau cerința. De exemplu, verificarea inițială a craftingului testa un câmp numit `state.name`. Verificarea folosită simulează culesul lemnului, fabricarea și amplasarea turelei.

Cele 12 cereri către serviciul de generare au produs un plan și 8 versiuni salvate. O propunere a fost respinsă de validator, una a picat testul pentru personajul vizibil și un răspuns a fost incomplet. Costul estimat cumulat din rapoartele Jotcade, inclusiv încercările nereușite, a fost 0,388573 USD. O cerere Jotcade poate include mai multe apeluri la model.

În v4 baza nu primea daune. În v5 și v6 bossul se rănea cu propriile proiectile. Corecțiile cerute în Developer au permis o victorie verificată în v8. În v9 am refăcut manual desenarea insulei și a interfeței, am aliniat resursele cu platformele înalte și am eliminat condiția care proteja baza când personajul stătea pe un nivel inferior. Am păstrat jocul fără sunet.

## Rezultate

Am rulat cele opt teste din AI Developer pe v9 și 13 verificări independente cu motorul Jotcade pe v8 și v9. Pentru testul din browser am reimportat proiectul final ca joc privat și am trimis exact aceleași comenzi la intrarea motorului. Jocul din staging a calculat starea, scorul și rezultatul. Captura **Victorie staging.png** arată v1 deoarece importul creează un proiect nou.

| Verificare | Rezultat observat |
|---|---|
| Săritură și gravitație | Personajul a revenit pe sol după salt. |
| Resurse insuficiente | Fără materiale, comenzile de crafting și construcție nu produc obiecte. |
| Colectare | Inventarul a primit un minereu, un lemn și un cristal. |
| Rețete | Lemnul a fost consumat pentru kit. Minereul și cristalul au fost consumate pentru armă. |
| Construcție | Kitul a fost consumat la plasarea turelei. |
| Reluare | Starea după reluare și cea după rejucarea comenzilor au fost identice. |
| Atacul inamicilor | Un jucător care a rămas pe loc a fost eliminat la pasul 315. |
| Baza neapărată | Baza a ajuns la zero la pasul 465, când jucătorul avea încă toate cele cinci puncte de viață. |
| Tir automat | Turela a obținut trei eliminări până la pasul 298, fără tir din partea jucătorului. |
| Îmbunătățirea armei | O lovitură a trecut de la 1 la 2 puncte de daună. |
| Proiectilele bossului | Jucătorul a pierdut două puncte de viață, iar bossul a rămas la 32 când jucătorul a încetat focul. |
| Atacul de aproape | Lovitura de contact a bossului a produs daune. |
| Partidă completă | Valuri de 4, 5 și 6 inamici. Bossul a apărut la pasul 551 și a fost învins la pasul 760. Scor 265, jucător 3/5, bază 12/12. |

O partidă câștigată a durat aproximativ 25,3 secunde de simulare la 30 de pași pe secundă. Este o demonstrație scurtă. Testele de browser pentru telefon au folosit emulare. Jocul a rămas privat, iar conturile temporare au fost șterse după export.
