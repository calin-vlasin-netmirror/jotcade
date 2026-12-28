import {Gamepad2} from 'lucide-react'
import {copy,label,type Locale} from './rewards'
import {actions,movement,pointer,type ControlGuide} from './controlGuide'
import {keyboardBindings} from './keyboard'
import './control-help.css'

export const howTo={en:'How to play',ro:'Cum se joacă',es:'Cómo jugar',fr:'Comment jouer',de:'Spielanleitung'} as const
const move={en:'Move',ro:'Mișcare',es:'Mover',fr:'Bouger',de:'Bewegen'}
const tap={en:'Tap or click',ro:'Atinge sau fă clic',es:'Toca o haz clic',fr:'Touchez ou cliquez',de:'Tippen oder klicken'}
const gamepad={en:'Gamepad controls',ro:'Comenzi gamepad',es:'Controles del mando',fr:'Commandes de la manette',de:'Gamepad-Steuerung'}
const stick={en:'Left stick or D-pad',ro:'Joystick stâng sau D-pad',es:'Stick izquierdo o cruceta',fr:'Stick gauche ou croix directionnelle',de:'Linker Stick oder Steuerkreuz'}
const slide={
  en:'Slide your thumb across the arrows to steer. Return to the centre to stop.',
  ro:'Glisează degetul peste săgeți ca să schimbi direcția. Revino în centru ca să te oprești.',
  es:'Desliza el dedo sobre las flechas para moverte. Vuelve al centro para parar.',
  fr:'Glissez le pouce sur les flèches pour vous diriger. Revenez au centre pour vous arrêter.',
  de:'Streiche mit dem Daumen über die Pfeile zum Lenken. In der Mitte hältst du an.',
}
const keyNames=[
  {id:'A',key:'Space / F',bit:16,pad:'A / × · RB · RT'},
  {id:'B',key:'E',bit:32,pad:'B / ○ · X / □'},
  {id:'C',key:'Q',bit:64,pad:'Y / △ · LB'},
]

export function ControlRows({guide,locale,pressed=0,compact=false}:{
  guide:ControlGuide;locale:Locale;pressed?:number;compact?:boolean
}){
  const info=copy[locale]
  const arrows=[['←',1,'A','Left'],['↑',4,'W','Up'],['↓',8,'S','Down'],['→',2,'D','Right']] as const
  const used=arrows.filter(([,bit])=>guide.mask&bit)
  const directions=used.map(([name])=>name).join(' ')
  const keys=keyboardBindings(guide.keyboard)
  const enabledArrows=used.filter(a=>keys.has('Arrow'+a[3]))
  const letters=used.filter(a=>keys.has('Key'+a[2]))
  const movementName=guide.names.get(guide.mask&movement)
  return <div className="control-rows" data-compact={compact} lang={locale}>
    {!!(guide.mask&movement)&&<div data-pressed={!!(pressed&movement)}>
      {!!enabledArrows.length&&<kbd>{enabledArrows.map(a=>a[0]).join(' ')}</kbd>}
      {!!letters.length&&<kbd>{letters.length===4?'WASD':letters.map(a=>a[2]).join(' ')}</kbd>}
      {!compact&&<span>{movementName?label(movementName,locale):move[locale]}</span>}
    </div>}
    {keyNames.map(({id,key,bit})=>{
      if(!(guide.mask&bit))return null
      const name=guide.names.get(bit)
      return <div key={id} data-pressed={!!(pressed&bit)}>
        <b>{id}</b><kbd>{key}</kbd>
        {!compact&&<span>{name?label(name,locale):info.action+' '+id}</span>}
        {compact&&name&&label(name,locale).length<=10&&<span>{label(name,locale)}</span>}
      </div>
    })}
    {!!(guide.mask&pointer)&&<div data-pressed={!!(pressed&pointer)}>
      <kbd>{tap[locale]}</kbd>
      {!compact&&guide.names.has(pointer)&&<span>{label(guide.names.get(pointer)!,locale)}</span>}
    </div>}
    <div><kbd>P</kbd><span>{info.pause}</span></div>
    {!compact&&used.length>2&&<p className="slide-hint">{slide[locale]}</p>}
    {!compact&&!!(guide.mask&(movement|actions))&&<details className="gamepad-help" onToggle={e=>{
      const section=e.currentTarget
      if(section.open&&section.closest('dialog'))section.scrollIntoView({block:'nearest'})
    }}>
      <summary>{gamepad[locale]}</summary>
      {!!used.length&&<div><strong>{directions}</strong><span>{stick[locale]}</span></div>}
      {keyNames.map(({id,bit,pad})=>guide.mask&bit?<div key={id}><b>{id}</b><span>{pad}</span></div>:null)}
      <div><strong>Start</strong><span>{info.pause} / {info.continue}</span></div>
    </details>}
  </div>
}

export function LaunchControls({guide,locale}:{guide:ControlGuide;locale:Locale}){
  return <section className="play-help control-help" lang={locale}>
    <h2><Gamepad2 aria-hidden/>{howTo[locale]}</h2>
    <ControlRows guide={guide} locale={locale}/>
  </section>
}
