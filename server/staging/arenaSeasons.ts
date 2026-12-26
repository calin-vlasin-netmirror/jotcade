import type {SqlStorage} from '@cloudflare/workers-types'

export const seasonMonth=(now:number)=>new Date(now).toISOString().slice(0,7)

export function initSeasons(db:SqlStorage){
  db.exec('CREATE TABLE IF NOT EXISTS arena_monthly(game TEXT NOT NULL REFERENCES game_identities(game_id) ON DELETE CASCADE,version INTEGER NOT NULL,month TEXT NOT NULL,player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,wins INTEGER NOT NULL,losses INTEGER NOT NULL,rating INTEGER NOT NULL,PRIMARY KEY(game,version,month,player))')
  db.exec('CREATE INDEX IF NOT EXISTS arena_monthly_leaders ON arena_monthly(game,version,month,rating DESC,wins DESC)')
}

export function eloDelta(ratings:number[],winner:number){
  return Math.min(31,Math.max(1,Math.round(32/(1+10**((ratings[winner]-ratings[1-winner])/400)))))
}

// Runs only on a validated, ranked match inside the same idempotent
// transaction as the lifetime ladder. Matchmaking uses lifetime Elo.
export function updateSeason(db:SqlStorage,game:string,version:number,now:number,teams:string[][],winner:number){
  const month=seasonMonth(now)
  const params=[game,version,month] as const
  const ratings=teams.map(team=>team.map(player=>db.exec<{rating:number}>('SELECT rating FROM arena_monthly WHERE game=? AND version=? AND month=? AND player=?',...params,player).toArray()[0]?.rating??1000))
  const points=eloDelta(ratings.map(team=>team.reduce((v,x)=>v+x,0)/team.length),winner)
  teams.forEach((team,i)=>{
    const won=Number(i===winner)
    team.forEach((player,index)=>{
      const next=Math.max(0,ratings[i][index]+(won?points:-points))
      db.exec('INSERT INTO arena_monthly VALUES(?,?,?,?,?,?,?) ON CONFLICT(game,version,month,player) DO UPDATE SET wins=wins+excluded.wins,losses=losses+excluded.losses,rating=excluded.rating',
        ...params,player,won,1-won,next)
    })
  })
}

export function monthly(db:SqlStorage,game:string,version:number,player:string|null,now:number){
  const month=seasonMonth(now)
  const args=[game,version,month] as const
  const self=player?(db.exec('SELECT rating,wins,losses FROM arena_monthly WHERE game=? AND version=? AND month=? AND player=?',...args,player).toArray()[0]??{rating:1000,wins:0,losses:0}):null
  return {month,self,rankings:db.exec(
    'SELECT p.username AS name,l.wins,l.losses,l.rating FROM arena_monthly l JOIN players p ON l.player=p.id WHERE game=? AND version=? AND month=? AND NOT EXISTS (SELECT 1 FROM user_limits u WHERE u.username=p.username AND u.suspended=1) ORDER BY rating DESC,wins DESC,p.username LIMIT 30',
    ...args).toArray()}
}
