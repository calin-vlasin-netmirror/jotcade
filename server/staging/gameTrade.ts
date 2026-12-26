import type {SqlStorage} from '@cloudflare/workers-types'
import type {TradeHold} from '../../src/admin-types'

// Retain a hold if a game is deleted. The test wallet aggregates all sales by
// owner, so deleting the listing must not release a settlement under review.
export function initTradeHolds(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS game_trade_holds(
    id TEXT PRIMARY KEY,project TEXT UNIQUE REFERENCES projects(id) ON DELETE SET NULL,
    owner TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
    title TEXT NOT NULL,release INTEGER NOT NULL,held INTEGER NOT NULL)`)
  db.exec('CREATE INDEX IF NOT EXISTS trade_hold_owner ON game_trade_holds(owner)')
}

export function activeHolds(db:SqlStorage):TradeHold[]{
  return db.exec<Omit<TradeHold,'removed'>&{removed:number}>(`SELECT id,owner,title,release,held,
    (project IS NULL) removed FROM game_trade_holds ORDER BY held`).toArray().map(h=>({...h,removed:!!h.removed}))
}

export function salesPaused(db:SqlStorage,gameId:string){
  return !!db.exec(`SELECT 1 FROM game_identities i JOIN game_trade_holds h ON h.project=i.project
    WHERE i.game_id=?`,gameId).toArray().length
}

export function resumeSales(db:SqlStorage,id:string){
  return db.exec('DELETE FROM game_trade_holds WHERE id=? RETURNING id',id).toArray().length===1
}
