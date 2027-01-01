import {tokenizer,tokTypes,type Token} from 'acorn'
import type {SqlStorage} from '@cloudflare/workers-types'
import type {Draft} from '../../src/projects'
import {worldGame} from '../../src/catalog'
import {readScene} from '../../src/studio3d/scene'
import {sha} from './providers'

const privateContact=/\b(?:[\w.+-]{1,64}@[\w.-]{1,64}\.[a-z]{2,12}|(?:discord\.gg|t\.me|wa\.me)\/\S+)/i
const phone=/(\+|(?<!\d[.,]?)00)([1-9]\d{0,2}(?:[- ().]*\d){8,13})\b/
// Outside a string, a plus sign after a value is arithmetic.
const codePhone=/(?<![\w.)\]])\+[1-9]\d{0,2}(?:[- ().]*\d){8,13}\b/
const privateRequest=/\b(?:send|share|enter|type|tell me|give me|trimite|spune|scrie|introdu|da-mi|zi-mi)\b.{0,35}\b(?:your password|your address|your phone|school address|your email|parola|adresa ta|numarul tau|datele cardului|poze intime|nudes)\b/i
const scam=/\b(?:free (?:credits|robux|coins)|claim (?:a |your )?(?:prize|cash)|castiga bani|credite gratuite)\b.{0,48}(?:https?:|www\.|bit\.ly|telegram|whatsapp)|\b(?:sk-(?:proj-)?[a-z0-9_-]{24,}|sk_(?:test|live)_[a-z0-9]{12,})\b/i
const contactRisk='Remove private contact details or requests for personal information before sharing.'
const normalized=(text:string)=>text.normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu,'').replace(/\s+/g,' ')
function wordRisk(value:string){
  if(privateContact.test(value)||privateRequest.test(value))return contactRisk
  if(scam.test(value))return 'Remove credentials or external reward claims before sharing.'
}
export function publicRisk(text:string){
  const value=normalized(text)
  return phone.test(value)?contactRisk:wordRisk(value)
}
// One line of a string in a script. Tile maps and number tables live there too:
// skip rows that repeat a tile or two, and a leading 00 with no words around it.
function displaysPhone(line:string,drawn:boolean){
  return [...line.matchAll(new RegExp(phone,'g'))].some(({0:match,1:prefix,2:digits,index})=>
    new Set(digits.replace(/\D/g,'')).size>2&&(prefix==='+'||
      !/\w/.test(line[index-1]??'')&&(drawn||/\p{L}{2}/u.test(line.replace(match,'')))))
}
// Decimals, seeds and arithmetic are ordinary game code. Check the strings a
// script can show to players, then its comments, never the numbers in between.
function scriptPhone(source:string){
  let notes:string[]=[]
  try{
    for(const token of tokenizer(source,{ecmaVersion:2022,onComment:(_,text)=>{notes.push(text)}})){
      if(token.type!==tokTypes.string&&token.type!==tokTypes.template)continue
      const {value}=token as Token&{value:unknown}
      const drawn=/\b(?:text|worldLabel|tutorial)\s*\(\s*\x60?$/.test(source.slice(Math.max(0,token.start-24),token.start))
      if(typeof value==='string'&&value.split('\n').some(line=>displaysPhone(normalized(line),drawn)))return true
    }
  }catch{notes=[source]}
  return notes.some(text=>codePhone.test(normalized(text)))
}
export function releaseRisk(draft:Draft,notes:string){
  const {title,description,config}=draft
  const lines=[title,description,notes]
  if(worldGame(config)){
    lines.push(config.instructions,config.title,config.description,...(config.stages??[]).map(s=>s.name))
    for(const node of readScene(config)?.nodes??[])lines.push(node.name)
    for(const {title,story} of Object.values(config.arena?.cast??{}))lines.push(title??'',story??'')
    if(config.creative){
      const {objective,title,scripts,scenes,format}=config.creative
      lines.push(objective,title,...scenes.flatMap(s=>[s.name,...s.entities.map(e=>e.label)]))
      for(const {source} of scripts){
        // Older rule files are plain lines. Their messages have no quotes.
        if(!format)lines.push(...source.split('\n'))
        else if(scriptPhone(source))return contactRisk
        const reason=wordRisk(normalized(source))
        if(reason)return reason
      }
    }
  }
  for(const line of lines)if(line){const reason=publicRisk(line);if(reason)return reason}
}
const hidden=new Set(['prompt','memory','artwork','id'])
/** Every line of a release that a player could read, for the automatic check. */
export function publicStrings(...parts:unknown[]):string[]{
  const lines=new Set<string>()
  const add=(text:string)=>{
    for(const line of text.split('\n')){
      const value=line.normalize('NFKC').replace(/\p{Cf}/gu,'').replace(/\s+/g,' ').trim()
      // Encoded pictures and sounds are long and have no spaces.
      if(/\p{L}{3}/u.test(value)&&(value.length<=160||value.includes(' ')))lines.add(value)
    }
  }
  const script=(source:string)=>{
    const found:string[]=[]
    try{
      for(const token of tokenizer(source,{ecmaVersion:2022})){
        const {value}=token as Token&{value:unknown}
        if((token.type===tokTypes.string||token.type===tokTypes.template)&&typeof value==='string')found.push(value)
      }
      // Older rule files are plain sentences without quotes.
      found.length?found.forEach(add):add(source)
    }catch{add(source)}
  }
  const walk=(value:unknown,key='')=>{
    if(typeof value==='string')(key==='source'?script:add)(value)
    else if(Array.isArray(value))value.forEach(v=>walk(v))
    else if(value&&typeof value==='object')for(const [k,v] of Object.entries(value))if(!hidden.has(k)||key==='cast')walk(v,k)
  }
  parts.forEach(part=>walk(part))
  return [...lines]
}
export function initSignals(db:SqlStorage){
  db.exec('CREATE TABLE IF NOT EXISTS replay_signal (signature TEXT PRIMARY KEY, expires INTEGER, repeats INTEGER)')
  db.exec('CREATE INDEX IF NOT EXISTS replay_expiry ON replay_signal(expires)')
}
// A repeated tape can also mean an easy stage. Surface a count, never deny or penalize the player.
export function trackRepeat(db:SqlStorage,browser:string,game:string,release:number,tape:unknown,now:number){
  if(typeof tape!=='string'||tape.length<8)return
  db.exec('DELETE FROM replay_signal WHERE rowid IN (SELECT rowid FROM replay_signal WHERE expires<=? LIMIT 32)',now)
  const digest=sha(JSON.stringify([browser,game,release,tape,Math.floor(now/3600000)]))
  db.exec('INSERT INTO replay_signal VALUES(?,?,1) ON CONFLICT(signature) DO UPDATE SET repeats=repeats+1',digest,now+3600000)
}
export function serviceSignals(db:SqlStorage,now:number){
  const since=now-86400000
  const {cost,stale,failures,requests}=db.exec<{cost:number;stale:number;failures:number;requests:number}>(`SELECT coalesce(sum(cost),0) cost,
    count(*) FILTER(WHERE held>0 AND started<?) stale, count(*) FILTER(WHERE success=0) failures, count(*) requests
    FROM ai_usage WHERE started>=?`,now-300000,since).one()
  const {published}=db.exec<{published:number}>('SELECT count(*) published FROM game_releases WHERE published>=?',since).one()
  const {safety}=db.exec<{safety:number}>("SELECT count(*) safety FROM game_issues WHERE resolved IS NULL AND topic IN ('fraud','safety')").one()
  const {patterns}=db.exec<{patterns:number}>('SELECT count(*) patterns FROM replay_signal WHERE expires>? AND repeats>=5',now).one()
  return {cost,published,stale,requests,failures,safety,patterns}
}
