import {accountAge,company} from './company'

export type Language='en'|'ro'
export type Page='terms'|'privacy'
type Section={title:string;text:string[];list?:string[]}
export type LegalText={title:string;intro:string;sections:Section[]}

const who={
  en:()=>[company.name||'[company name]',company.register||'[trade register number]',company.taxId||'[tax number]',company.address||'[registered office]'].join(', '),
  ro:()=>[company.name||'[numele firmei]',company.register||'[nr. registrul comerțului]',company.taxId||'[CUI]',company.address||'[sediul social]'].join(', '),
}
const mail={en:()=>company.email||'[contact address]',ro:()=>company.email||'[adresa de contact]'}

export const legal=(page:Page,language:Language):LegalText=>texts[page][language]()

const texts:Record<Page,Record<Language,()=>LegalText>>={
terms:{
en:()=>({title:'Terms of use',intro:'Jotcade lets you play browser games and make your own with AI. These terms apply when you use the site.',sections:[
  {title:'Who we are',text:['Jotcade is run by '+who.en()+'. Write to '+mail.en()+' with any question or complaint.']},
  {title:'Accounts',text:['You can play public games without an account. To make games, save progress or write reviews you need one, and you have to be at least '+accountAge+'.',
    'Keep your password to yourself. You can close your account at any time in My profile.']},
  {title:'Making games with AI',text:['When you describe a game, AI models write its rules, texts and pictures. The result can contain mistakes, and it can look like something another person receives. Play the game before you share it.',
    'You are responsible for what you ask for and what you publish. Do not enter personal data about other people, trade secrets, or characters, names, music and pictures you have no right to use.']},
  {title:'Who owns a game',text:['Between you and us, the games you make are yours, as far as the law gives rights over AI output. You may also use them outside Jotcade and for money. The shared parts of the engine, our ready-made art and our brand stay ours. You may use them inside your games.',
    'You allow us to store, copy, check and show your content so that the site works, and to show the games you publish on Jotcade and in links to it. This ends when you take a game offline, except for copies others were allowed to keep.']},
  {title:'What is not allowed',text:['Do not use Jotcade for:'],list:['sexual content, and any sexual content involving minors in particular','hate, threats, harassment, or praise of violence against real people',
    'encouraging self-harm or illegal activity','fraud, collecting passwords or payment details, spam or malware','copying the work, brand or likeness of others without permission','false play counts, reviews or contest entries, and attacks on the site or its limits']},
  {title:'Checks and decisions',text:['A program checks texts and pictures before a game goes public, and a person approves new public games. If we decline a game, remove content or close an account, we tell you why, unless the law forbids it.',
    'If you think a decision is wrong, write to us. A person looks at it again. You can also go to an out-of-court dispute body or to a court.',
    'To report a game, review or contest, use Report on its page, or write to us with the link and the reason.']},
  {title:'Coins',text:['Coins pay for AI work on Jotcade. The studio shows the price before a build starts. When a build fails, its coins come back.',
    'Free coins have no cash value and cannot be sold or moved to another account. Selling coins and plans is closed at the moment. Before it opens, this page will explain prices, taxes, withdrawal and refunds.']},
  {title:'Contests',text:['The organiser of a contest sets its rules and gives the prize. Jotcade provides the page and checks the scores. Ask the organiser about the prize or a winner.']},
  {title:'Availability and liability',text:['We work to keep the site running, but we cannot promise that it is always available or free of errors. Features can change. We announce changes that matter in advance where we can.',
    'Nothing here limits rights that consumer law gives you, or our liability for intent, gross negligence or injury. Otherwise we are liable for foreseeable damage caused by a breach of an essential duty.']},
  {title:'Changes and law',text:['If we change these terms in a way that matters, we tell account holders at least 15 days before. You can close your account if you do not agree.',
    'Romanian law applies. If you are a consumer in another EU country, you keep the protection of its mandatory rules and can go to its courts. Consumers in Romania can also write to ANPC (anpc.ro).']},
]}),
ro:()=>({title:'Termeni de utilizare',intro:'Pe Jotcade joci jocuri în browser și îți faci propriile jocuri cu AI. Acești termeni se aplică atunci când folosești site-ul.',sections:[
  {title:'Cine suntem',text:['Jotcade este administrat de '+who.ro()+'. Pentru întrebări sau reclamații scrie la '+mail.ro()+'.']},
  {title:'Conturi',text:['Jocurile publice se joacă fără cont. Ca să faci jocuri, să salvezi progresul sau să scrii recenzii ai nevoie de cont și de cel puțin '+accountAge+' ani.',
    'Păstrează parola doar pentru tine. Poți închide contul oricând, din My profile.']},
  {title:'Jocuri făcute cu AI',text:['Când descrii un joc, modele AI îi scriu regulile, textele și imaginile. Rezultatul poate conține greșeli și poate semăna cu ce primește altcineva. Joacă jocul înainte să îl distribui.',
    'Răspunzi pentru ce ceri și pentru ce publici. Nu introduce date personale ale altor oameni, secrete comerciale sau personaje, nume, muzică și imagini pe care nu ai dreptul să le folosești.']},
  {title:'Al cui este jocul',text:['Între tine și noi, jocurile pe care le faci sunt ale tale, în măsura în care legea recunoaște drepturi asupra rezultatelor AI. Le poți folosi și în afara Jotcade, inclusiv pentru bani. Părțile comune ale motorului, grafica noastră gata făcută și marca rămân ale noastre. Le poți folosi în jocurile tale.',
    'Ne permiți să stocăm, să copiem, să verificăm și să afișăm conținutul tău pentru ca site-ul să funcționeze și să arătăm jocurile publicate pe Jotcade și în linkurile către el. Permisiunea se încheie când scoți jocul de pe site, cu excepția copiilor pe care alții au avut voie să le păstreze.']},
  {title:'Ce nu este permis',text:['Nu folosi Jotcade pentru:'],list:['conținut sexual și, mai ales, orice conținut sexual cu minori','ură, amenințări, hărțuire sau lauda violenței împotriva unor oameni reali',
    'încurajarea autovătămării sau a unor fapte ilegale','fraudă, colectarea de parole sau date de plată, spam ori programe dăunătoare','copierea operei, mărcii sau imaginii altora fără acord','accesări, recenzii sau înscrieri false și atacuri asupra site-ului ori a limitelor lui']},
  {title:'Verificări și decizii',text:['Un program verifică textele și imaginile înainte ca un joc să devină public, iar un om aprobă jocurile publice noi. Dacă respingem un joc, ștergem conținut sau închidem un cont, îți spunem de ce, în afara cazurilor în care legea interzice acest lucru.',
    'Dacă ți se pare că o decizie este greșită, scrie-ne. Un om o analizează din nou. Te poți adresa și unui organism de soluționare extrajudiciară sau instanței.',
    'Ca să raportezi un joc, o recenzie sau un concurs, folosește Report din pagina lui ori scrie-ne linkul și motivul.']},
  {title:'Monede',text:['Monedele plătesc munca AI de pe Jotcade. Studioul arată prețul înainte să pornească o construcție. Dacă o construcție nu reușește, monedele se întorc.',
    'Monedele gratuite nu au valoare în bani și nu pot fi vândute sau mutate în alt cont. Vânzarea de monede și abonamente este închisă acum. Înainte să se deschidă, pagina aceasta va explica prețurile, taxele, retragerea și rambursările.']},
  {title:'Concursuri',text:['Organizatorul stabilește regulile concursului și oferă premiul. Jotcade oferă pagina și verifică scorurile. Pentru premiu sau câștigători întreabă organizatorul.']},
  {title:'Disponibilitate și răspundere',text:['Ne străduim ca site-ul să funcționeze, dar nu putem promite că este mereu disponibil sau fără erori. Funcțiile se pot schimba. Anunțăm din timp schimbările importante, când putem.',
    'Nimic de aici nu limitează drepturile pe care ți le dă legea ca și consumator sau răspunderea noastră pentru intenție, culpă gravă ori vătămare. În rest răspundem pentru prejudiciile previzibile cauzate de încălcarea unei obligații esențiale.']},
  {title:'Modificări și legea aplicabilă',text:['Dacă schimbăm termenii într-un mod important, anunțăm titularii de cont cu cel puțin 15 zile înainte. Dacă nu ești de acord, poți închide contul.',
    'Se aplică legea română. Dacă ești consumator în altă țară din UE, păstrezi protecția normelor ei obligatorii și te poți adresa instanțelor ei. Consumatorii din România se pot adresa și ANPC (anpc.ro).']},
]}),
},
privacy:{
en:()=>({title:'Privacy',intro:'What Jotcade keeps about you, why, and for how long. We show no advertising and use no tracking cookies.',sections:[
  {title:'Who is responsible',text:[who.en()+'. Write to '+mail.en()+' about your data.']},
  {title:'When you play without an account',text:['Progress and settings stay in your browser. We count starts and finished rounds of a game without a name. If you write a review, a comment or a report, we store the text.',
    'To stop abuse we count requests from an internet address for a limited time, from a minute to a day. We store a digest of the address, not the address. Our host sees the address in order to deliver the page.']},
  {title:'When you have an account',text:['We store your username, email address, a protected form of your password or your Google account number, and the dates of your sign-ins. We check your date of birth once and do not store it.',
    'We store what you make: requests to the AI, games and their versions, pictures, saves, reviews, contests, coins and their use. We need this to provide the service (GDPR art. 6(1)(b)). We prevent abuse and keep the site safe in our legitimate interest (art. 6(1)(f)).']},
  {title:'Contests',text:['An organiser can ask for a name and an email address. The organiser is responsible for them and we store them on their behalf. Names, addresses and recorded rounds are deleted 90 days after the contest ends. You can remove your entry earlier.']},
  {title:'Who else receives data',text:['We do not sell data. These companies work for us:'],list:['Cloudflare hosts the site, the database and the pictures.',
    'OpenAI and Anthropic receive your request and the game it is about when you use AI. OpenAI also receives texts and pictures for the check before publishing. We send no name, email address or username with them.',
    'Resend delivers our emails.','Google confirms who you are, if you sign in with Google.']},
  {title:'Outside the EU',text:['Some of these companies are in the United States. The transfer relies on the EU-US Data Privacy Framework or on the standard contractual clauses of the European Commission.']},
  {title:'How long',text:[],list:['Account and games: until you delete them or close the account.','Results of the content check: 180 days, without the content.','Backup copies: up to 30 days after a deletion.',
    'AI cost records: kept for our accounts, without your name after you close the account.','Records of decisions by an administrator: as long as they are needed to show why we decided.']},
  {title:'Cookies',text:['One cookie keeps you signed in for up to 7 days. A few others last from minutes to a day: Google sign-in, your invitation code, the age check, and proof that you played before a review. All are needed for the function you use, so there is no cookie banner.']},
  {title:'Automatic check',text:['A program compares texts and pictures with categories such as hate or sexual content. A game that it notices waits for a person, who decides.']},
  {title:'Your rights',text:['You can ask for a copy of your data, a correction, deletion, a limit on its use, or a file to take elsewhere, and you can object to uses based on our legitimate interest. Write to us. We answer within one month.',
    'You can also complain to your data protection authority. In Romania this is ANSPDCP (dataprotection.ro).']},
  {title:'Children',text:['Accounts are for people aged '+accountAge+' and over. If a younger child has an account, tell us and we delete it.']},
]}),
ro:()=>({title:'Confidențialitate',intro:'Ce păstrează Jotcade despre tine, de ce și cât timp. Nu afișăm reclame și nu folosim cookie-uri de urmărire.',sections:[
  {title:'Cine răspunde',text:[who.ro()+'. Pentru datele tale scrie la '+mail.ro()+'.']},
  {title:'Când joci fără cont',text:['Progresul și setările rămân în browserul tău. Numărăm pornirile și rundele terminate ale unui joc, fără nume. Dacă scrii o recenzie, un comentariu sau un raport, păstrăm textul.',
    'Ca să oprim abuzurile, numărăm cererile de la o adresă de internet pentru un timp limitat, de la un minut la o zi. Păstrăm o amprentă a adresei, nu adresa. Compania care ne găzduiește vede adresa ca să poată livra pagina.']},
  {title:'Când ai cont',text:['Păstrăm numele de utilizator, adresa de email, o formă protejată a parolei sau numărul contului tău Google și datele autentificărilor. Verificăm data nașterii o singură dată și nu o păstrăm.',
    'Păstrăm ce creezi: cererile către AI, jocurile și versiunile lor, imaginile, salvările, recenziile, concursurile, monedele și folosirea lor. Avem nevoie de ele ca să oferim serviciul (GDPR art. 6(1)(b)). Prevenim abuzurile și ținem site-ul în siguranță în interesul nostru legitim (art. 6(1)(f)).']},
  {title:'Concursuri',text:['Un organizator poate cere un nume și o adresă de email. El răspunde de ele, iar noi le păstrăm în numele lui. Numele, adresele și rundele înregistrate se șterg la 90 de zile după încheierea concursului. Îți poți retrage înscrierea și mai devreme.']},
  {title:'Cine mai primește date',text:['Nu vindem date. Aceste companii lucrează pentru noi:'],list:['Cloudflare găzduiește site-ul, baza de date și imaginile.',
    'OpenAI și Anthropic primesc cererea ta și jocul la care se referă atunci când folosești AI. OpenAI primește și textele și imaginile pentru verificarea dinaintea publicării. Nu trimitem odată cu ele numele, adresa de email sau numele de utilizator.',
    'Resend livrează emailurile noastre.','Google confirmă cine ești, dacă te autentifici cu Google.']},
  {title:'În afara UE',text:['Unele dintre aceste companii sunt în Statele Unite. Transferul se bazează pe cadrul UE-SUA privind confidențialitatea datelor sau pe clauzele contractuale standard ale Comisiei Europene.']},
  {title:'Cât timp',text:[],list:['Contul și jocurile: până le ștergi sau închizi contul.','Rezultatele verificării conținutului: 180 de zile, fără conținut.','Copiile de siguranță: până la 30 de zile după o ștergere.',
    'Evidența costurilor AI: rămâne în contabilitatea noastră, fără numele tău după ce închizi contul.','Evidența deciziilor unui administrator: cât timp este nevoie ca să arătăm de ce am decis așa.']},
  {title:'Cookie-uri',text:['Un cookie te ține autentificat cel mult 7 zile. Alte câteva durează de la minute la o zi: autentificarea Google, codul de invitație, verificarea vârstei și dovada că ai jucat înainte de o recenzie. Toate sunt necesare pentru funcția pe care o folosești, de aceea nu există un banner.']},
  {title:'Verificarea automată',text:['Un program compară textele și imaginile cu categorii precum ura sau conținutul sexual. Un joc care îi atrage atenția așteaptă un om, care decide.']},
  {title:'Drepturile tale',text:['Poți cere o copie a datelor, corectarea, ștergerea, limitarea folosirii lor sau un fișier pe care să îl duci în altă parte și te poți opune folosirii bazate pe interesul nostru legitim. Scrie-ne. Răspundem în cel mult o lună.',
    'Poți depune și o plângere la autoritatea pentru protecția datelor. În România aceasta este ANSPDCP (dataprotection.ro).']},
  {title:'Copii',text:['Conturile sunt pentru persoane de cel puțin '+accountAge+' ani. Dacă un copil mai mic are cont, spune-ne și îl ștergem.']},
]}),
},
}
