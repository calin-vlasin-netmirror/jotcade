import {arenaHeroes} from '../catalog'
import {growthLimits,heroLimits,matchLimits,spellLimits,validArena} from '../spec'
import {defaultGrowth,rule,ruleLimits,type ArenaSpec,type Hero} from '../types'
import {draftSeed,report,type Result} from './balanceReport'

// Looks for settings with which bot matches end by themselves, and with which
// no hero wins or loses far more than the others. Every draft is played from
// both sides, and both the game as it was and the offer play drafts that the
// search has not seen.
export type Change={who?:string;label:string;from:number;to:number;unit?:string}
/** `ends` is the share of matches that end before the time limit. */
export type Length={ends:number;seconds:number}
export type Rate={id:string;rate:number}
export type Offer={way:'towers'|'time'|'heroes';changes:Change[];spec:ArenaSpec;length:Length;heroes?:Rate[];better:boolean}
export type Tuning={now:Length;heroes:Rate[];length:'long'|'short'|'fine';uneven:boolean;before?:Rate[];offers:Offer[];matches:number}
/** Plays the drafts of these seeds both ways round, two results for each. */
export type Matches=(spec:ArenaSpec,seeds:number[])=>Promise<Result[]>

/** How much stronger or weaker than the others each hero makes a team, from wins of both sides of a draft. */
export function strengths(games:Result[],ids:string[]):Record<string,number>{
  const n=ids.length,grid=ids.map((_,k)=>ids.map((_,j)=>j===k?3:0)),sum=ids.map(()=>0)
  for(let k=0;k+1<games.length;k+=2){
    const first=games[k],second=games[k+1],row=ids.map(id=>first.heroes.reduce((s,h)=>s+(h.hero===id?h.team?-1:1:0),0))
    const won=(first.winner===0?.5:-.5)+(second.winner===1?.5:-.5)
    for(let a=0;a<n;a++)if(row[a]){sum[a]+=row[a]*won;for(let b=0;b<n;b++)grid[a][b]+=row[a]*row[b]}
  }
  // Gauss with the ridge above on the diagonal, so it always has one answer.
  for(let a=0;a<n;a++){
    for(let b=a+1;b<n;b++){
      const f=grid[b][a]/grid[a][a]
      if(f){for(let c=a;c<n;c++)grid[b][c]-=f*grid[a][c];sum[b]-=f*sum[a]}
    }
  }
  for(let a=n-1;a>=0;a--){for(let b=a+1;b<n;b++)sum[a]-=grid[a][b]*sum[b];sum[a]/=grid[a][a]}
  const mean=sum.reduce((s,v)=>s+v,0)/Math.max(1,n)
  return Object.fromEntries(ids.map((id,k)=>[id,sum[k]-mean]))
}

const clamp=(n:number,[low,high]:readonly [number,number])=>Math.min(high,Math.max(low,n))
/** Every number of a hero that makes it win: life, weapon, their growth and the power of its abilities. */
export function scaled(h:Hero,by:number):Hero{
  const grow={...defaultGrowth,...h.growth}
  return {...h,hp:Math.round(clamp(h.hp*by,heroLimits.hp)),damage:Math.round(clamp(h.damage*by,heroLimits.damage)),
    growth:{...h.growth,hp:Math.round(clamp(grow.hp*by,growthLimits.hp)),damage:Math.round(clamp(grow.damage*by,growthLimits.damage))},
    abilities:h.abilities.map(a=>({...a,power:Math.round(clamp(a.power*by,spellLimits.power))}))}
}
// Measured: how far a hero moves when all of its numbers change by the factor e.
// One of five in a team decides less than one of one.
const firstPull=(teamSize:number)=>teamSize===1?3.2:teamSize===2?1.7:teamSize===3?1.25:.95
const odd=.13
const lengthOf=(games:Result[]):Length=>{
  const r=report(games,games.length)
  return {ends:1-r.decisions/Math.max(1,r.done),seconds:r.seconds}
}
/** The share of matches a team wins with this hero, all others being equal. */
const rates=(power:Record<string,number>):Rate[]=>Object.entries(power).map(([id,v])=>({id,rate:clamp(.5+v/2,[0,1])})).sort((a,b)=>b.rate-a.rate)
const spread=(power:Record<string,number>)=>Math.sqrt(Object.values(power).reduce((s,v)=>s+v*v,0)/Math.max(1,Object.keys(power).length))
/** Drafts needed to tell the heroes apart: more for a long list and for small teams. */
export const drafts=(spec:ArenaSpec)=>Math.round(clamp(100*spec.heroes.length/(2*spec.teamSize),[60,300]))

export async function tune(spec:ArenaSpec,play:Matches,{tell}:{tell?:(part:Tuning)=>void}={}):Promise<Tuning>{
  let used=0,matches=0
  const games=async(of:ArenaSpec,n:number,from=used)=>{
    if(from===used)used+=n
    const all=await play(of,Array.from({length:n},(_,k)=>draftSeed(from+k)))
    matches+=all.length
    return all
  }
  const ids=[...new Set(spec.heroes)],many=drafts(spec),limit=spec.minutes*60
  const first=await games(spec,ids.length>1?many:30),now=lengthOf(first),power=ids.length>1?strengths(first,ids):{}
  const found:Tuning={now,heroes:rates(power),length:now.ends<.75?'long':now.seconds<limit*.3&&now.seconds<240?'short':'fine',uneven:false,offers:[],matches}
  const part=()=>{found.matches=matches;tell?.({...found,offers:[...found.offers]})}
  part()

  // Length: the smallest change with which nearly all matches end in time.
  const tries:[way:'towers'|'time',at:number[]][]=found.length==='long'?[['towers',[.8,.62,.48,.36,.26]],['time',[1.3,1.7,2.3,3.2]]]:found.length==='short'?[['towers',[1.4,2,3,4.5]]]:[]
  for(const [way,factors] of tries){
    let best:Offer|undefined
    for(const by of factors){
      const changes:Change[]=[],next={...spec}
      if(way==='time'){
        next.minutes=Math.round(clamp(spec.minutes*by,matchLimits.minutes))
        if(next.minutes!==spec.minutes)changes.push({label:'Match limit',from:spec.minutes,to:next.minutes,unit:' min'})
      }else{
        next.rules={...spec.rules}
        for(const [key,label] of [['towerHp','Tower health'],['coreHp','Core health']] as const){
          const from=rule(spec,key),[,low,high]=ruleLimits[key],to=Math.round(clamp(from*by,[low,high])/50)*50
          if(to!==from){next.rules[key]=to;changes.push({label,from,to})}
        }
      }
      if(!changes.length||!validArena(next)||best&&JSON.stringify(best.changes)===JSON.stringify(changes))break
      const length=lengthOf(await games(next,16)),better=found.length==='long'?length.ends>now.ends+.1:length.seconds>now.seconds*1.15&&length.ends>=.75
      if(better&&(!best||found.length==='short'||length.ends>best.length.ends))best={way,changes,spec:next,length,better}
      part()
      if(better&&(found.length==='long'?length.ends>=.88:length.seconds>=Math.min(240,limit*.45)))break
      if(found.length==='short'&&length.ends<.75)break
    }
    if(best)found.offers.push(best)
    part()
  }

  // Heroes: scale the ones that stand out, look again, and check with new drafts.
  const own=new Set((spec.customHeroes??[]).map(h=>h.id)),factor:Record<string,number>={}
  const far=(now:Record<string,number>)=>ids.filter(id=>Math.abs(now[id])>odd||factor[id]).sort((a,b)=>Math.abs(now[b])-Math.abs(now[a]))
  const build=():ArenaSpec=>{
    const changed=arenaHeroes(spec).filter(h=>factor[h.id]&&factor[h.id]!==1).map(h=>scaled(h,factor[h.id])),names=new Set(changed.map(h=>h.id))
    return {...spec,customHeroes:[...(spec.customHeroes??[]).filter(h=>!names.has(h.id)),...changed]}
  }
  let pull=firstPull(spec.teamSize)
  const step=(now:Record<string,number>,by:number,last=false)=>{
    let room=10-own.size-Object.keys(factor).filter(id=>!own.has(id)).length
    for(const id of far(now)){
      if(!factor[id]&&!own.has(id)&&room--<=0)continue
      factor[id]=Math.round(clamp((factor[id]??1)*Math.exp(-by*now[id]/pull),[.6,1.6])*100)/100
      // Not worth a line in the list.
      if(last&&Math.abs(factor[id]-1)<.05)factor[id]=1
    }
  }
  if(ids.length>1&&far(power).length){
    found.uneven=true;part()
    step(power,1)
    const second=strengths(await games(build(),many),ids);part()
    // How far they really moved tells how far to go from here.
    let moved=0,asked=0
    for(const [id,by] of Object.entries(factor)){const turn=Math.log(by);moved+=(second[id]-power[id])*turn;asked+=turn*turn}
    if(asked>.01)pull=clamp(moved/asked,[pull*.6,pull*2.5])
    step(second,.8,true)
    const from=used,after=await games(build(),many);part()
    const before=await games(spec,many,from),was=strengths(before,ids),is=strengths(after,ids)
    used=from+many
    found.before=rates(was)
    const changes=arenaHeroes(spec).filter(h=>factor[h.id]&&factor[h.id]!==1).map(h=>({who:h.name,label:'Health, damage and abilities',from:100,to:Math.round(factor[h.id]*100),unit:'%'}))
    const next=build()
    if(changes.length&&validArena(next))found.offers.push({way:'heroes',changes,spec:next,length:lengthOf(after),heroes:rates(is),better:spread(is)<spread(was)*.85})
  }
  part()
  return {...found,offers:found.offers.filter(one=>one.better)}
}
