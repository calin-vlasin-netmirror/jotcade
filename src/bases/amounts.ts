// "Every 1 jumps" reads like a mistake. These are the causes of a rule when
// the amount is one, by the sentence for any other amount.
const single:Record<string,string>={
  // English
  'Every # laps':'Every lap','Every # things you collect':'Everything you collect','Every # overtakes':'Every overtake','After # hits':'After every hit','Every # jumps':'Every jump',
  'Every # seconds':'Every second','Press E every # s':'Press E every second','Press Q every # s':'Press Q every second','Every # enemies beaten':'Every enemy beaten','Every # checkpoints':'Every checkpoint',
  'Every # throws':'Every throw','Every # hits':'Every hit','After # misses':'After every miss','Every # stages':'Every stage','Every # defeated enemies':'Every defeated enemy',
  'After # hits on the core':'After every hit on the core','Every # new buildings':'Every new building','Every # upgrades':'Every upgrade','Every # waves':'Every wave','Every # deliveries':'Every delivery',
  'Tap the meter every # s':'Tap the meter every second','Every # defeats':'Every defeat','Every # pickups':'Every pickup','After # quick defeats':'After a quick defeat','Every # near misses':'Every near miss','Every # right moves':'Every right move','After # mistakes':'After every mistake','Every # moves':'Every move','# right in a row':'Every right answer',
  // Romanian
  'La fiecare # ture':'La fiecare tură','La fiecare # lucruri adunate':'La fiecare lucru adunat','La fiecare # depășiri':'La fiecare depășire','După # lovituri':'După fiecare lovitură','La fiecare # sărituri':'La fiecare săritură',
  'La fiecare # secunde':'La fiecare secundă','Apasă E la fiecare # s':'Apasă E la fiecare secundă','Apasă Q la fiecare # s':'Apasă Q la fiecare secundă','La fiecare # inamici învinși':'La fiecare inamic învins','La fiecare # steaguri':'La fiecare steag',
  'La fiecare # aruncări':'La fiecare aruncare','La fiecare # lovituri':'La fiecare lovitură','După # ratări':'După fiecare ratare','La fiecare # etape':'La fiecare etapă','După # lovituri în bază':'După fiecare lovitură în bază',
  'La fiecare # clădiri noi':'La fiecare clădire nouă','La fiecare # îmbunătățiri':'La fiecare îmbunătățire','La fiecare # valuri':'La fiecare val','La fiecare # livrări':'La fiecare livrare','Atinge indicatorul la # s':'Atinge indicatorul în fiecare secundă',
  'La fiecare # mutări bune':'La fiecare mutare bună','După # greșeli':'După fiecare greșeală','La fiecare # mutări':'La fiecare mutare','# corecte la rând':'La fiecare răspuns corect','La fiecare # obiecte adunate':'La fiecare obiect adunat',
  'După # victorii rapide':'După o victorie rapidă','La fiecare # focuri evitate la limită':'La fiecare foc evitat la limită',
  // Spanish
  'Cada # vueltas':'Cada vuelta','Cada # cosas recogidas':'Cada cosa recogida','Cada # adelantamientos':'Cada adelantamiento','Tras # golpes':'Tras cada golpe','Cada # saltos':'Cada salto',
  'Cada # segundos':'Cada segundo','Pulsa E cada # s':'Pulsa E cada segundo','Pulsa Q cada # s':'Pulsa Q cada segundo','Cada # enemigos vencidos':'Cada enemigo vencido','Cada # banderas':'Cada bandera',
  'Cada # tiros':'Cada tiro','Cada # aciertos':'Cada acierto','Tras # fallos':'Tras cada fallo','Cada # etapas':'Cada etapa','Tras # golpes a la base':'Tras cada golpe a la base',
  'Cada # edificios nuevos':'Cada edificio nuevo','Cada # mejoras':'Cada mejora','Cada # oleadas':'Cada oleada','Cada # entregas':'Cada entrega','Toca el medidor cada # s':'Toca el medidor cada segundo',
  'Tras # errores':'Tras cada error','Cada # movimientos':'Cada movimiento','# aciertos seguidos':'Cada acierto','Cada # objetos':'Cada objeto','Tras # victorias rápidas':'Tras una victoria rápida',
  'Cada # disparos esquivados por poco':'Cada disparo esquivado por poco',
  // French
  'Tous les # tours':'À chaque tour','Tous les # objets':'À chaque objet','Tous les # dépassements':'À chaque dépassement','Après # chocs':'Après chaque choc','Tous les # sauts':'À chaque saut',
  'Toutes les # secondes':'Chaque seconde','Appuie sur E toutes les # s':'Appuie sur E chaque seconde','Appuie sur Q toutes les # s':'Appuie sur Q chaque seconde','Tous les # ennemis battus':'À chaque ennemi battu','Tous les # drapeaux':'À chaque drapeau',
  'Tous les # tirs':'À chaque tir','Toutes les # réussites':'À chaque réussite','Après # échecs':'Après chaque échec','Toutes les # étapes':'À chaque étape','Tous les # ennemis vaincus':'À chaque ennemi vaincu',
  'Après # coups sur la base':'Après chaque coup sur la base','Tous les # bâtiments':'À chaque bâtiment','Toutes les # améliorations':'À chaque amélioration','Toutes les # vagues':'À chaque vague','Toutes les # livraisons':'À chaque livraison',
  'Touche la jauge toutes les # s':'Touche la jauge chaque seconde','Tous les # bons coups':'À chaque bon coup','Après # erreurs':'Après chaque erreur','Tous les # coups':'À chaque coup','# bons coups de suite':'À chaque bon coup',
  'Après # victoires rapides':'Après une victoire rapide','Tous les # tirs évités de peu':'À chaque tir évité de peu',
  // German
  'Alle # Runden':'Jede Runde','Alle # Fundstücke':'Bei jedem Fundstück','Alle # Überholungen':'Bei jeder Überholung','Nach # Treffern':'Nach jedem Treffer','Alle # Sprünge':'Bei jedem Sprung',
  'Alle # Sekunden':'Jede Sekunde','Drücke alle # s E':'Drücke jede Sekunde E','Drücke alle # s Q':'Drücke jede Sekunde Q','Alle # besiegten Gegner':'Bei jedem besiegten Gegner','Alle # Flaggen':'Bei jeder Flagge',
  'Alle # Würfe':'Bei jedem Wurf','Alle # Treffer':'Bei jedem Treffer','Nach # Fehlwürfen':'Nach jedem Fehlwurf','Nach # Treffern auf die Basis':'Nach jedem Treffer auf die Basis','Alle # neuen Gebäude':'Bei jedem neuen Gebäude',
  'Alle # Verbesserungen':'Bei jeder Verbesserung','Alle # Wellen':'Bei jeder Welle','Alle # Lieferungen':'Bei jeder Lieferung','Tippe alle # s auf die Anzeige':'Tippe jede Sekunde auf die Anzeige','Alle # richtigen Züge':'Bei jedem richtigen Zug',
  'Nach # Fehlern':'Nach jedem Fehler','Alle # Züge':'Bei jedem Zug','# richtige in Folge':'Bei jeder richtigen Antwort','Nach # schnellen Siegen':'Nach einem schnellen Sieg','Alle # knappen Ausweicher':'Bei jedem knappen Ausweicher',
}
/** The cause of a rule with its amount, "Every # laps" and 3 make "Every 3 laps". */
export const amount=(cause:string,every:number)=>every===1&&single[cause]||cause.replace('#',String(every))
