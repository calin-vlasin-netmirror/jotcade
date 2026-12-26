import type {Team} from '../types'

export type Appearance={hero:string;team:Team;kills:number;deaths:number}
export type Result={winner:Team;seconds:number;atLimit:boolean;heroes:Appearance[]}
export type HeroStats={id:string;picks:number;wins:number;kills:number;deaths:number;pairs:number;pairedWins:number}
export type Snapshot={
  done:number;rounds:number;blue:number;decisions:number;seconds:number;blueSweeps:number;redSweeps:number
  pairs:number;results:HeroStats[]
}

// Mix consecutive indices so the first picks in our deterministic drafts
// vary as much as later picks. Repeat the same schedule after every edit.
export function draftSeed(index:number){
  let x=index+8701
  x=Math.imul(x^(x>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  return (x^(x>>>16))>>>0
}

// Keep raw picks separate from the unit of comparison. A mirror is not a
// new independent draft. A hero on both teams carries no matchup signal.
export function report(games:Result[],rounds:number):Snapshot{
  const stats=new Map<string,HeroStats>()
  let blue=0,decisions=0,seconds=0,blueSweeps=0,redSweeps=0
  games.forEach((game,n)=>{
    blue+=Number(game.winner===0)
    decisions+=Number(game.atLimit)
    seconds+=game.seconds
    for(const h of game.heroes){
      const entry=stats.get(h.hero)??{id:h.hero,picks:0,wins:0,kills:0,deaths:0,pairs:0,pairedWins:0}
      entry.picks++
      entry.wins+=Number(h.team===game.winner)
      entry.kills+=h.kills
      entry.deaths+=h.deaths
      stats.set(h.hero,entry)
    }
    if(n%2===0)return
    const first=games[n-1]
    if(first.winner===game.winner){
      if(game.winner===0)blueSweeps++
      else redSweeps++
    }
    for(const id of new Set(first.heroes.map(h=>h.hero))){
      const team=first.heroes.find(h=>h.hero===id)!.team
      if(first.heroes.some(h=>h.hero===id&&h.team!==team))continue
      const entry=stats.get(id)!
      entry.pairs++
      entry.pairedWins+=Number(first.winner===team)+Number(game.winner!==team)
    }
  })
  return {done:games.length,rounds,blue,decisions,seconds:Math.round(seconds/Math.max(1,games.length)),
    blueSweeps,redSweeps,pairs:Math.floor(games.length/2),
    results:[...stats.values()].sort((a,b)=>b.pairs-a.pairs||b.picks-a.picks||a.id.localeCompare(b.id))}
}

// Each complete pair contributes 0, 0.5 or 1. A conservative per-metric
// Hoeffding band assumes independent drafts. Individual seats are correlated.
export function estimate(wins:number,pairs:number){
  if(!pairs)return
  const rate=wins/(pairs*2),delta=Math.sqrt(Math.log(40)/(2*pairs))
  return {percent:Math.round(wins*100/(pairs*2)),low:Math.max(0,Math.floor((rate-delta)*100)),high:Math.min(100,Math.ceil((rate+delta)*100))}
}
export function summary(r:Snapshot){
  return 'Review these '+r.done+' local bot matches. Blue wins '+r.blue+', red wins '+(r.done-r.blue)+
    ', at time limit '+r.decisions+', mean length '+r.seconds+'s. '+
    r.pairs+' complete side-swapped draft pairs. Blue swept '+r.blueSweeps+', red swept '+r.redSweeps+
    '. Suggest one change to test. Treat small samples and repeated heroes cautiously. Each row gives raw wins/picks, kills/deaths, then paired wins/games when the hero was on one team only. '+
    r.results.map(h=>h.id+' '+h.wins+'/'+h.picks+' '+h.kills+'/'+h.deaths+' '+h.pairedWins+'/'+(2*h.pairs)).join('. ')
}
