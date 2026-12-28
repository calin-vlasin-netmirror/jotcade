// Ready-made game formats. A kit turns a short list of choices into an ordinary
// editable Creative 2D project. No generator, network or account is involved.
export const kitIds=['catch','pop','lanes','glide','bricks','stack','swap','memory','snake','quiz'] as const
export type KitId=typeof kitIds[number]
export const lookIds=['night','reef','meadow','sunset','space','frost','paper','candy'] as const
export type LookId=typeof lookIds[number]
export const levels=['easy','normal','hard'] as const
export type Level=typeof levels[number]
export type Question={q:string;a:string[];right:number}
export type Role='hero'|'good'|'bad'
export type KitSpec={
  kit:KitId
  title:string
  // Shown in the top bar of the game, such as a studio, shop or event name.
  brand:string
  look:LookId
  // Optional brand colour. Text placed on it switches between ink and white.
  accent:string
  level:Level
  seconds:number
  // Points needed for a win. 0 uses the tested suggestion for the format.
  goal:number
  // True deals the same round to everyone. False varies it with the first input.
  same:boolean
  hero:string
  good:string
  bad:string
  questions:Question[]
}
export type Look={
  name:string
  // A painted backdrop, or a pair of gradient colours.
  scene:string|[string,string]
  panel:string;ink:string;accent:string;good:string;bad:string;tile:string
  mix:string[]
}
export type Colors=Omit<Look,'name'|'scene'>&{onAccent:string}
export type Kit={
  id:KitId
  name:string
  pitch:string
  // How to play, in the languages used by the player's text markers.
  objective:string
  controls:string
  seconds:number
  goal:(level:Level,seconds:number,spec:KitSpec)=>number
  roles:Partial<Record<Role,{label:string;choices:string[]}>>
  // Input expression that starts a round. Only the listed controls appear on touchscreens.
  begin:string
  build:(spec:KitSpec)=>{init:string;update:string;draw:string;helpers:string}
}
