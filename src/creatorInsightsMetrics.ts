import {analyze,type Experiment,type Group,type Segment} from './optimization'

type Rounds={starts:number;finishes:number;wins:number}
type Audience=Omit<Experiment['retention'],'guests'>
export type ReleaseRounds=Rounds&{number:number}
export type Insights=Rounds&Audience&{players:number;releases:ReleaseRounds[]}

const count=(n:number)=>Number.isSafeInteger(n)&&n>=0
const counts=(r:Rounds)=>r&&count(r.starts)&&count(r.finishes)&&count(r.wins)&&r.wins<=r.finishes
const audience=(a:Audience)=>a&&count(a.eligible1)&&count(a.returned1)&&a.returned1<=a.eligible1
  &&count(a.eligible7)&&count(a.returned7)&&a.returned7<=a.eligible7
const stageOrRelease=(n:number)=>count(n)&&n>0

// Play totals and verified results are independent counters, particularly on
// older releases. Only the lab uses starts and finishes from matched tickets.
export function checkInsights(data:Insights){
  if(!data||!counts(data)||!audience(data)||!count(data.players)||!Array.isArray(data.releases)||
    !data.releases.every(r=>counts(r)&&stageOrRelease(r.number)))
    throw Error('Some round totals are unavailable. Please reload the report.')
  return data
}

export function checkLab(data:Experiment){
  if(!data||!stageOrRelease(data.release)||!['off','test','hint'].includes(data.mode)||
    !Array.isArray(data.groups)||!data.groups.every(g=>g&&typeof g.arm==='string'&&typeof g.device==='string'&&
      g.release===data.release&&count(g.starts)&&count(g.verified)&&g.verified<=g.starts&&count(g.wins)&&g.wins<=g.verified&&count(g.seconds))||
    !Array.isArray(data.spots)||!data.spots.every(s=>s&&stageOrRelease(s.stage)&&Number.isInteger(s.cell)&&s.cell>=-1&&s.cell<=99&&count(s.losses))||
    !Array.isArray(data.channels)||!data.channels.every(c=>c&&typeof c.channel==='string'&&count(c.starts)&&count(c.verified)&&c.verified<=c.starts)||
    !audience(data.retention)||!count(data.retention.guests))
    throw Error('The lab report is incomplete. Please reopen the lab.')
  return data
}
export const num=(n:number)=>n.toLocaleString('en-US')
export const rate=(n:number,total:number)=>total?Math.round(n/total*100)+'%':'—'

export function comparison(latest:ReleaseRounds,prior:ReleaseRounds){
  if(!latest.finishes||!prior.finishes)return
  const difference=100*(latest.wins/latest.finishes-prior.wins/prior.finishes)
  const points=Math.round(Math.abs(difference)*10)/10
  if(!points)return 'About the same as release '+prior.number+'.'
  return num(points)+' percentage '+(points===1?'point':'points')+(difference>0?' higher':' lower')+' than release '+prior.number+'.'
}

export function aggregate(groups:Group[]){
  return groups.reduce((t,g)=>({
    starts:t.starts+g.starts,verified:t.verified+g.verified,wins:t.wins+g.wins,seconds:t.seconds+g.seconds,
  }),{starts:0,verified:0,wins:0,seconds:0})
}

export function devices(groups:Group[]){
  return [...new Set(groups.map(g=>g.device))].map(device=>({device,...aggregate(groups.filter(g=>g.device===device))}))
    .sort((a,b)=>b.starts-a.starts||a.device.localeCompare(b.device))
}

export function adviceFor(data:Experiment){
  const {groups,spots}=data
  const {starts,verified,wins}=aggregate(groups)
  if(starts<10)return {
    summary:starts===0?'No tracked starts yet. Share a link below, then check back after ten starts.':
      'Gather '+(10-starts)+(starts===9?' more start':' more starts')+' on this release before testing changes.',
  }
  const smallest=devices(groups).filter(d=>['touch','desktop'].includes(d.device)&&d.starts>=10&&d.verified*2<d.starts)
    .sort((a,b)=>a.verified/a.starts-b.verified/b.starts)[0]
  if(smallest&&verified*2>=starts){
    const label=smallest.device==='touch'?'touch':'desktop'
    return {
      summary:'Only '+num(smallest.verified)+' of '+num(smallest.starts)+' '+label+' starts have a verified result. Try the first interaction on that device before changing difficulty.',
      prompt:'Check the opening on '+label+'. Make the first action and goal clear for that device. Preserve the rest of the controls, art and difficulty. Verify that the first action works on touch and desktop.',
    }
  }
  // The server intentionally falls back to stage 1 and cell -1 for programs
  // that expose no position. Do not recommend an edit to a fictional level.
  const placed=spots.filter(s=>s.cell>=0)
  if(verified*2>=starts&&verified<10)return {
    summary:'Only '+num(verified)+' results are verified. Wait for ten verified finishes before changing difficulty.',
  }
  if(verified*2>=starts&&placed.length===0&&spots.length&&wins*2<verified)return {
    summary:'Most verified rounds ended in a loss. The game did not report positions. Try a full run to identify the first difficult action.',
  }
  return analyze(groups,placed)
}

export function zone(cell:number){
  if(cell<0)return 'Position unavailable'
  const x=(cell%10)*10,y=Math.floor(cell/10)*10
  return 'X '+x+'–'+(x+10)+'% · Y '+y+'–'+(y+10)+'%'
}
export function stageLosses(spots:Segment[],stage:number){
  const sample=spots.filter(s=>s.stage===stage)
  return {
    cells:sample.filter(s=>s.cell>=0).sort((a,b)=>b.losses-a.losses||a.cell-b.cell),
    missing:sample.reduce((n,s)=>n+(s.cell<0?s.losses:0),0),
    total:sample.reduce((n,s)=>n+s.losses,0),
  }
}
