import { compatibilitySource, worldGame, type GameConfig } from './catalog'
import { createMaze, solveMaze, stepMaze } from './game3d/maze'
import type { PlaytestReport } from './creative/playtest'
import type { Experiment } from './optimization'
import {timesOfDay,type ArenaSpec} from './arena/types'
import {direction} from './arena/direction'

export type DirectorStep={title:string;prompt:string;test:string}
export type VisualFix={palette:string;intensity:number;timeOfDay:typeof timesOfDay[number]}
export type DirectorReview={brief:string;observations:string;visual:string;steps:DirectorStep[];visualFix?:VisualFix}
export function applyVisualFix(spec:ArenaSpec,fix:VisualFix):ArenaSpec{
  return {...spec,art:{...direction(spec),palette:fix.palette,intensity:fix.intensity},timeOfDay:fix.timeOfDay}
}
export type DirectorDoc={revision:number;version:number;brief:string;steps:(DirectorStep & {done:boolean})[]}

// Restrict the AI review to aggregate outcomes for a single public release.
// Neither the device/experiment cohorts nor returning-player data leave Studio.
export function directorInsights({release,groups,spots}:Pick<Experiment,'release'|'groups'|'spots'>){
  const samples=groups.filter(g=>g.release===release)
  const total=(key:'starts'|'verified'|'wins'|'seconds')=>samples.reduce((sum,g)=>sum+g[key],0)
  const starts=total('starts'),verified=total('verified'),wins=total('wins')
  if(starts<10)return
  const peak=spots.filter(p=>p.losses>=3).sort((a,b)=>b.losses-a.losses)[0]
  return {release,starts,verified,wins,averageVerifiedSeconds:verified?Math.round(total('seconds')/verified):undefined,
    frequentLoss:peak&&{stage:peak.stage,losses:peak.losses,
      horizontalPercent:peak.cell<0?undefined:[peak.cell%10*10,peak.cell%10*10+10]}}
}

const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const safe=(v:unknown,max:number,optional=false):v is string=>typeof v==='string'&&v.length<=max&&
  (optional||!!v.trim())&&!/[<>\x60]|\p{Cc}|(?:https?:\/\/|www\.|javascript:|data:)/iu.test(v.replace(/[\r\n\t]/g,''))
function validSteps(v:unknown,saved:boolean){
  return Array.isArray(v)&&v.length<=4&&(saved||v.length>=2)&&v.every(step=>
    record(step)&&Object.keys(step).length===(saved?4:3)&&(!saved||typeof step.done==='boolean')&&
    safe(step.title,80)&&safe(step.prompt,460)&&safe(step.test,240))
}
export function validDirectorDoc(v:unknown):v is DirectorDoc {
  return record(v)&&Object.keys(v).length===4&&Number.isSafeInteger(v.version)&&Number(v.version)>0&&
    Number.isSafeInteger(v.revision)&&Number(v.revision)>=0&&
    safe(v.brief,900,true)&&validSteps(v.steps,true)
}
export function validDirectorReview(v:unknown,frame:boolean):v is DirectorReview {
  if(!record(v))return false
  if('visualFix' in v){
    const p=v.visualFix
    if(!frame||!record(p)||Object.keys(p).length!==3||typeof p.palette!=='string'||!/^#[a-f\d]{6}$/i.test(p.palette)||
      !Number.isInteger(p.intensity)||Number(p.intensity)<0||Number(p.intensity)>100||!timesOfDay.some(t=>t===p.timeOfDay))return false
  }
  return Object.keys(v).length===('visualFix' in v?5:4)&&safe(v.brief,900)&&safe(v.observations,700)&&
    (frame?safe(v.visual,520):v.visual==='')&&validSteps(v.steps,false)
}

// Count the implemented mechanics. Do not use generated titles, prompts or
// design notes as evidence that a mechanic works.
export function designFacts(config:GameConfig){
  if(!worldGame(config))return {engine:'Runner',facts:{jumps:config.jumpCount,seconds:config.durationSeconds,
    speed:config.speed,gaps:config.obstacles,points:config.pointsPerItem}}
  const {arena,creative,scene3d,stages}=config
  if(arena)return {engine:'MOBA',facts:{lanes:arena.lanes,heroes:arena.heroes.length,teamSize:arena.teamSize,
    fog:arena.fog,minutes:arena.minutes,difficulty:arena.difficulty,theme:arena.theme,
    weather:arena.weather??'dynamic',timeOfDay:arena.timeOfDay??'dynamic',style:arena.art?.style??'cinematic',
    landscape:arena.art?.landscape??'crossing',settlement:arena.art?.settlement??'citadel',wildlife:!!arena.art?.wildlife,
    palette:direction(arena).palette,intensity:direction(arena).intensity,
    bridges:!!arena.art?.bridges,boss:!!arena.art?.boss,weatherEffects:!!arena.art?.weatherEffects}}
  if(creative){
    const entities=creative.scenes.flatMap(scene=>scene.entities)
    return {engine:'Creative '+(creative.format?.toUpperCase()??'FPS'),facts:{
      files:creative.scripts.length,...(!creative.format?{
        maps:creative.scenes.length,doors:entities.filter(e=>e.kind==='door').length,
        guards:entities.filter(e=>e.kind==='guard').length,exits:entities.filter(e=>e.kind==='exit').length,
        items:entities.filter(e=>e.kind==='item').length}:{}),
      environments:creative.environments?.length??0}}
  }
  if(scene3d?.maze)return {engine:'Bunker FPS',facts:{size:scene3d.maze.size,keys:scene3d.maze.keys,
    guards:scene3d.maze.enemies,patrols:scene3d.maze.behavior==='patrol',ammo:scene3d.maze.ammo}}
  if(stages)return {engine:scene3d?'3D platformer':'2D platformer',facts:{
    stages:stages.length,worlds:new Set(stages.map(s=>s.world)).size,bosses:stages.filter(s=>s.boss).length,
    doubleJump:stages.filter(s=>s.doubleJump).length,dash:stages.filter(s=>s.dash).length,
    weapons:stages.filter(s=>s.weapon).length,movingPlatforms:stages.filter(s=>s.moving).length,
    patrols:stages.filter(s=>s.enemies).length,shop:!!config.shop,quests:!!config.quests,npcChat:!!config.npcChat}}
  return {engine:'Custom 2D',facts:{objects:config.objects.length,rules:config.rules.length,counters:config.variables.length,
    theme:config.theme,style:config.style??'pixel'}}
}

export function mazeCheck(config:GameConfig) {
  if(!worldGame(config)||!config.scene3d?.maze)return
  const {maze,seed}=config.scene3d
  const state=createMaze(maze,seed)
  const tape=solveMaze(maze,seed)
  for(const input of tape)stepMaze(state,input)
  return {won:state.status==='won',ticks:state.tick,keys:state.keys.filter(k=>k.taken).length,
    unlocked:state.doors.filter(d=>d.open).length,doors:state.doors.length}
}

export const factLabel=(k:string)=>k.replace(/[A-Z]/g,c=>' '+c.toLowerCase())
export function directorChecks(before:GameConfig,after:GameConfig,request='',report?:PlaytestReport){
  const old=designFacts(before),next=designFacts(after)
  const warnings:string[]=[]
  if(old.engine!==next.engine)warnings.push('Engine changed from '+old.engine+' to '+next.engine+'.')
  else for(const [k,v] of Object.entries(old.facts)){
    const n=next.facts[k as keyof typeof next.facts]
    if((v===true&&n===false)||(typeof v==='number'&&typeof n==='number'&&n<v))
      warnings.push(factLabel(k)+' · '+v+' → '+n)
  }
  const intent=request.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  const kept=compatibilitySource(before)===compatibilitySource(after)
  if(!kept&&/\b(?:keep|preserve|unchanged|pastreaz\w*|neschimb\w*)\b/.test(intent))
    warnings.push('Game rules or layout changed. Replay the part you asked to keep.')
  if(worldGame(after)){
    if(worldGame(before)){
      const preserve=/\b(?:keep|preserve|unchanged|pastreaz\w*|neschimb\w*)\b/.test(intent)
      const a=before.scene3d,b=after.scene3d
      if(a?.maze&&b?.maze&&!kept){
        const replay=mazeCheck(after)
        if(!replay?.won)warnings.push('Automated escape unconfirmed in this preview. Check the keys, guards and exit.')
        if(preserve&&(a.seed!==b.seed||a.maze.size!==b.maze.size))
          warnings.push('Maze layout changed. Compare the route from spawn to the first key.')
      }
      if(a&&b&&a.camera!==b.camera)
        warnings.push('Camera changed from '+a.camera+' to '+b.camera+' person. Check visibility and aiming.')
      if(preserve&&/\b(?:style|visuals?|appearance|art|stil\w*|aspect\w*|grafica)\b/.test(intent)&&
        (before.theme!==after.theme||before.style!==after.style||a?.style!==b?.style||a?.sky!==b?.sky||
         before.arena?.theme!==after.arena?.theme||
         before.creative?.scripts.find(f=>f.id==='draw')?.source!==after.creative?.scripts.find(f=>f.id==='draw')?.source))
        warnings.push('Visual settings or drawing code changed. Compare the opening scene against the saved version.')
    }
    const requested=intent.matchAll(/\b(\d{1,2})\s+(?:de )?(stages?|levels?|niveluri|nivele|stagii|worlds?|lumi|keys?|keycards?|chei|cartele|guards?|gardieni|paznici|rounds?|bullets?|gloante|cartuse)\b/g)
    for(const match of requested){
      // Relative edits and ranges are not absolute targets.
      if(/(?:\b(?:add|remove|plus|minus|from|by|adauga|elimina|scoate|inca|de la)|\d\s*[-–])\s*$/.test(intent.slice(0,match.index)))continue
      const [,amount,unit]=match
      const key=/^(world|lumi)/.test(unit)?'worlds':/^(key|chei|cartele)/.test(unit)?'keys':
        /^(guards?|gardieni|paznici)/.test(unit)?'guards':/^(round|bullet|gloante|cartuse)/.test(unit)?'ammo':'stages'
      const actual=next.facts[key as keyof typeof next.facts]
      if(typeof actual==='number'&&Number(amount)!==actual)warnings.push('Requested '+amount+' '+key+' · preview has '+actual+'.')
    }
    if(/\b(?:maze|labirint\w*)\b/.test(intent)&&!after.scene3d?.maze&&after.scene3d&&!after.creative)
      warnings.push('This route is a platform course. It does not have maze walls.')
    if(before!==after&&worldGame(before)&&before.creative&&after.creative){
      const files=after.creative.scripts.map(f=>f.id)
      const lost=before.creative.scripts.filter(f=>!files.includes(f.id))
      if(lost.length)warnings.push('Removed scripts · '+lost.map(f=>f.id).join(', '))
    }
  }
  if(report?.status==='partial')warnings.push('Playtesting left requirements unverified. Check the playtest report.')
  return {kept,warnings}
}
