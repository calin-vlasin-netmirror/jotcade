import type {SqlStorage} from '@cloudflare/workers-types'
import type {Draft} from '../../src/projects'
import {worldGame} from '../../src/catalog'
import {readScene} from '../../src/studio3d/scene'
import {sha} from './providers'

const privateContact=/\b(?:[\w.+-]{1,64}@[\w.-]{1,64}\.[a-z]{2,12}|(?:discord\.gg|t\.me|wa\.me)\/\S+)|(?:\+|00)\d{1,3}(?:[- ().]*\d){8,13}\b/i
const privateRequest=/\b(?:send|share|enter|type|tell me|give me|trimite|spune|scrie|introdu|da-mi|zi-mi)\b.{0,35}\b(?:your password|your address|your phone|school address|your email|parola|adresa ta|numarul tau|datele cardului|poze intime|nudes)\b/i
const scam=/\b(?:free (?:credits|robux|coins)|claim (?:a |your )?(?:prize|cash)|castiga bani|credite gratuite)\b.{0,48}(?:https?:|www\.|bit\.ly|telegram|whatsapp)|\b(?:sk-(?:proj-)?[a-z0-9_-]{24,}|sk_(?:test|live)_[a-z0-9]{12,})\b/i
export function publicRisk(text:string){
  const value=text.normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu,'').replace(/\s+/g,' ')
  if(privateContact.test(value)||privateRequest.test(value))return 'Remove private contact details or requests for personal information before sharing.'
  if(scam.test(value))return 'Remove credentials or external reward claims before sharing.'
}
export function releaseRisk(draft:Draft,notes:string){
  const {title,description,config}=draft
  const lines=[title,description,notes]
  if(worldGame(config)){
    lines.push(config.instructions,config.title,config.description,...(config.stages??[]).map(s=>s.name))
    for(const node of readScene(config)?.nodes??[])lines.push(node.name)
    if(config.creative){
      lines.push(config.creative.objective,config.creative.title,...config.creative.scripts.map(s=>s.source),
        ...config.creative.scenes.flatMap(s=>[s.name,...s.entities.map(e=>e.label)]))
    }
  }
  for(const line of lines)if(line){const reason=publicRisk(line);if(reason)return reason}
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
