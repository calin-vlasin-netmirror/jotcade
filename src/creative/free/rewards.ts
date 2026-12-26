import type {CreativeProject} from '../types'
import type {FreeFrame} from './api'
import {HZ} from '../tape'

export const languages={en:'English',ro:'Română',es:'Español',fr:'Français',de:'Deutsch'}
export type Locale=keyof typeof languages
export const localeKey='jotcade.free.language'
export function preference():Locale{
  try{
    const value=localStorage.getItem(localeKey)
    return value&&Object.hasOwn(languages,value)?value as Locale:'en'
  }catch{return 'en'}
}
export const copy={
  en:{paused:'Paused',won:'You win!',lost:'Game over',loading:'Loading game…',resume:'Resume',
    score:'Score',pause:'Pause',continue:'Continue',restart:'Restart',again:'Play again',exit:'Exit',save:'Save & exit',
    mute:'Mute sound',unmute:'Unmute sound',action:'Action',Left:'Left',Right:'Right',Up:'Up',Down:'Down',
    controls:'Arrows or WASD · Space or F (A) · E (B) · Q (C) · Click or tap · P to pause',
    awards:'Achievements',unlocked:'Unlocked',saved:'On this browser · unchanged by restarting',
    cloud:'Saved to your account for this release',
    intro:'Use the controls below the game on touchscreens. Pause with P to take a break.'},
  ro:{paused:'Pauză',won:'Ai câștigat!',lost:'Joc încheiat',loading:'Se încarcă…',resume:'Continuă',
    score:'Scor',pause:'Pauză',continue:'Continuă',restart:'Reîncepe',again:'Joacă din nou',exit:'Ieși',save:'Salvează și ieși',
    mute:'Oprește sunetul',unmute:'Pornește sunetul',action:'Acțiune',Left:'Stânga',Right:'Dreapta',Up:'Sus',Down:'Jos',
    controls:'Săgeți sau WASD · Spațiu sau F (A) · E (B) · Q (C) · Clic sau atingere · P pentru pauză',
    awards:'Realizări',unlocked:'Deblocat',saved:'În acest browser · se păstrează când reîncepi',
    cloud:'Salvate în cont pentru această versiune',
    intro:'Pe telefon folosește comenzile de sub joc. Pe tastatură apasă P pentru pauză.'},
  es:{paused:'En pausa',won:'¡Ganaste!',lost:'Fin de la partida',loading:'Cargando…',resume:'Continuar',
    score:'Puntos',pause:'Pausa',continue:'Continuar',restart:'Reiniciar',again:'Volver a jugar',exit:'Salir',save:'Guardar y salir',
    mute:'Silenciar',unmute:'Activar sonido',action:'Acción',Left:'Izquierda',Right:'Derecha',Up:'Arriba',Down:'Abajo',
    controls:'Flechas o WASD · Espacio o F (A) · E (B) · Q (C) · Clic o toque · P para pausar',
    awards:'Logros',unlocked:'Desbloqueado',saved:'En este navegador · se conservan al reiniciar',
    cloud:'Guardados en tu cuenta para esta versión',
    intro:'Usa los controles bajo el juego en pantallas táctiles. Pulsa P para pausar.'},
  fr:{paused:'En pause',won:'Victoire !',lost:'Partie terminée',loading:'Chargement…',resume:'Reprendre',
    score:'Score',pause:'Pause',continue:'Continuer',restart:'Recommencer',again:'Rejouer',exit:'Quitter',save:'Enregistrer et quitter',
    mute:'Couper le son',unmute:'Activer le son',action:'Action',Left:'Gauche',Right:'Droite',Up:'Haut',Down:'Bas',
    controls:'Flèches ou WASD · Espace ou F (A) · E (B) · Q (C) · Clic ou toucher · P pour la pause',
    awards:'Succès',unlocked:'Débloqué',saved:'Dans ce navigateur · conservés au redémarrage',
    cloud:'Enregistrés dans votre compte pour cette version',
    intro:'Sur écran tactile, utilisez les commandes sous le jeu. Appuyez sur P pour une pause.'},
  de:{paused:'Pausiert',won:'Gewonnen!',lost:'Spiel vorbei',loading:'Spiel lädt…',resume:'Fortsetzen',
    score:'Punkte',pause:'Pause',continue:'Weiter',restart:'Neustart',again:'Noch einmal',exit:'Verlassen',save:'Speichern und beenden',
    mute:'Ton aus',unmute:'Ton an',action:'Aktion',Left:'Links',Right:'Rechts',Up:'Oben',Down:'Unten',
    controls:'Pfeiltasten oder WASD · Leertaste oder F (A) · E (B) · Q (C) · Klick oder Tippen · P für Pause',
    awards:'Erfolge',unlocked:'Freigeschaltet',saved:'In diesem Browser · bleiben beim Neustart erhalten',
    cloud:'Für diese Version im Konto gespeichert',
    intro:'Auf dem Touchscreen stehen die Tasten unter dem Spiel. Drücke P für eine Pause.'}
}
const ro:Record<string,string>={
  'Hold Up + A to drive and blast, or hold the road':'Ține apăsat Sus + A sau ține degetul pe drum',
  'Collect the yellow cells for bonus points':'Adună cristalele galbene pentru puncte bonus',
  'Final run · Cross before the timer expires':'Ultima cursă · Treci linia înainte să expire timpul',
  'UP   Drive      LEFT / RIGHT   Steer      A   Pulse':'SUS   Accelerează    STÂNGA / DREAPTA   Virează    A   Puls',
  'Tidal docks':'Docurile','Glass market':'Piața de sticlă','Solar bridge':'Podul solar',
  'DRAG  OR  USE  ARROWS':'TRAGE SAU FOLOSEȘTE SĂGEȚILE',
  'HOLD UP  OR  TOUCH TO DRIVE':'ȚINE SUS SAU ATINGE ECRANUL',
  'Steer with arrows or drag your ship. Blasters fire automatically. Clear the drone formation before it reaches the station.':'Mișcă nava cu săgețile sau trage de ea. Armele trag automat. Distruge dronele înainte să ajungă la stație.',
  'Accelerate with Up and steer with Left and Right. Finish 600 m in 45 seconds. Collect gems and dodge the striped barriers.':'Accelerează cu Sus și virează cu Stânga sau Dreapta. Parcurge 600 m în 45 de secunde. Adună cristale și evită barierele.',
  'Cross three districts in 90 seconds. Hold Up to drive, steer with Left / Right and hold A to break barriers. Or hold the road to steer and blast. Either driver can finish.':'Traversează trei cartiere în 90 de secunde. Accelerează cu Sus, virează cu Stânga sau Dreapta și sparge barierele cu A. Pe telefon ține degetul pe drum. Oricare șofer poate termina cursa.'
}
export function label(text:string,locale:Locale){
  // Optional creator-authored translations are resolved only when rendering.
  if(text.includes('[[')){
    const parts=text.split(/\[\[(ro|es|fr|de)\]\]/)
    if(parts.length>1){
      for(let i=1;i<parts.length;i+=2)if(parts[i]===locale&&parts[i+1].trim())return parts[i+1].trim()
      return parts[0].trim()
    }
  }
  return locale==='ro'&&Object.hasOwn(ro,text)?ro[text]:text
}
export function localizedFrame(frame:FreeFrame,locale:Locale):FreeFrame{
  let commands=frame.commands
  for(let k=0;k<commands.length;k++){
    const command=commands[k],a=command.args
    if((command.op!=='text'&&command.op!=='worldLabel')||typeof a[0]!=='string')continue
    const value=label(a[0],locale)
    if(value===a[0])continue
    if(commands===frame.commands)commands=commands.slice()
    commands[k]={...command,args:[value,...a.slice(1)]}
  }
  return commands===frame.commands?frame:{...frame,commands}
}
export const badges=[
  {bit:1,en:['On the board','Increase your score.'],ro:['Primele puncte','Mărește-ți scorul.'],
    es:['Primeros puntos','Aumenta tu puntuación.'],fr:['Premiers points','Augmentez votre score.'],de:['Erste Punkte','Erhöhe deinen Punktestand.']},
  {bit:2,en:['First clear','Win a game.'],ro:['Prima victorie','Câștigă o rundă.'],
    es:['Primera victoria','Gana una partida.'],fr:['Première victoire','Gagnez une partie.'],de:['Erster Sieg','Gewinne ein Spiel.']},
  {bit:4,en:['Quick finish','Win within 60 seconds of game time.'],ro:['Contra cronometru','Câștigă în cel mult 60 de secunde de joc.'],
    es:['Contrarreloj','Gana en 60 segundos o menos.'],fr:['Contre la montre','Gagnez en 60 secondes ou moins.'],de:['Blitzsieg','Gewinne in höchstens 60 Sekunden.']},
] as const
export function rewardKey(project:CreativeProject){
  const text=JSON.stringify([project.format,project.title,project.scripts.filter(f=>f.id!=='draw')])
  let n=2166136261
  for(let i=0;i<text.length;i++)n=Math.imul(n^text.charCodeAt(i),16777619)
  return 'jotcade.free.awards.'+(n>>>0).toString(36)
}
export function loadRewards(key:string){
  try{return Math.max(0,Number(localStorage.getItem(key)))&7}catch{return 0}
}
type Result=Pick<FreeFrame,'tick'|'score'|'status'>
export function earned(previous:Result|undefined,current:Result){
  if(!previous||previous.status!=='running'||current.tick<=previous.tick||current.tick<1)return 0
  let mask=current.score>previous.score?1:0
  if(current.status==='won')mask|=current.tick<=60*HZ?6:2
  return mask
}
