import type {SqlStorage} from '@cloudflare/workers-types'
import {productionBuild} from '../deploymentTarget'
import {tryingCoins} from './coins'

// The staging gate can be open to everyone. Open test mode has no spending
// limits, so it then stays with the people who were already invited: creators
// from before the opening and anyone who still signs in through the gate.
export type OpenAccessEnv={STAGING_ACCESS?:string;STAGING_TEST_MODE?:string;CREATOR_ACCESS?:string}
/** Who may create games: anyone, only people with an invitation code, or only through Cloudflare Access. */
export const creatorAccess=(env:OpenAccessEnv):'open'|'invite'|'closed'=>env.CREATOR_ACCESS==='invite'?'invite':
  env.CREATOR_ACCESS==='open'||!productionBuild?'open':'closed'
/** Whether visitors reach the site without a shared gate. */
export const openSite=(env:OpenAccessEnv)=>productionBuild?creatorAccess(env)!=='closed':env.STAGING_ACCESS==='public'

export function initTesters(db:SqlStorage,env:OpenAccessEnv){
  db.exec('CREATE TABLE IF NOT EXISTS open_testers (username TEXT PRIMARY KEY REFERENCES accounts(username) ON DELETE CASCADE)')
  db.exec('CREATE TABLE IF NOT EXISTS open_since (id INTEGER PRIMARY KEY CHECK(id=1), at INTEGER NOT NULL)')
  if(!openSite(env)||db.exec('SELECT 1 FROM open_since').toArray().length)return
  // Runs once, before the first request without a gate. Accounts from before
  // player profiles existed have no profile row and are creators.
  db.exec(`INSERT OR IGNORE INTO open_testers SELECT a.username FROM accounts a
    LEFT JOIN players p ON p.username=a.username WHERE coalesce(p.creator,1)=1`)
  db.exec('INSERT INTO open_since VALUES(1,?)',Date.now())
}
export const trust=(db:SqlStorage,username:string)=>{db.exec('INSERT OR IGNORE INTO open_testers VALUES(?)',username)}

/** Whether this account was invited to test without request and spending limits. */
export function testerFor(db:SqlStorage,env:OpenAccessEnv,username?:string|null){
  if(env.STAGING_TEST_MODE!=='open')return false
  return !openSite(env)||!!username&&db.exec('SELECT 1 FROM open_testers WHERE username=?',username).toArray().length>0
}
/** Testers can switch to coins, to see exactly what a new creator sees. */
export const unlimitedFor=(db:SqlStorage,env:OpenAccessEnv,username?:string|null)=>
  testerFor(db,env,username)&&!(username&&tryingCoins(db,username))
