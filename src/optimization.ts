export type Segment={stage:number;cell:number;losses:number}
export type Group={release:number;arm:string;device:string;starts:number;wins:number;verified:number;seconds:number}
export type Experiment={mode:'off'|'test'|'hint';release:number;groups:Group[];spots:Segment[];channels:{channel:string;starts:number;verified:number}[];retention:{guests:number;eligible1:number;returned1:number;eligible7:number;returned7:number}}
export function analyze(groups:Group[],spots:Segment[]){
  const n=groups.reduce((v,g)=>v+g.starts,0)
  const verified=groups.reduce((v,g)=>v+g.verified,0)
  const wins=groups.reduce((v,g)=>v+g.wins,0)
  const hot=[...spots].sort((a,b)=>b.losses-a.losses)[0]
  if(n<10)return {summary:'Waiting for ten new rounds before suggesting changes.'}
  if(verified*2<n)return {summary:'Less than half the starts have a verified result. Check for slow loading, difficult controls or unfinished rounds.',
    prompt:'Improve the first 10 seconds. Clearly show the objective and controls, and add an easy first interaction. Preserve all other mechanics and the art style. Test touch and keyboard play.'}
  if(hot&&hot.losses>=3&&wins*2<verified){
    const zone=hot.cell<0?'':' near '+(hot.cell%10*10)+'–'+(hot.cell%10*10+10)+'% of the map width'
    return {summary:hot.losses+' verified losses on stage '+hot.stage+zone+'. Try a gentler approach.',
      prompt:'On stage '+hot.stage+zone+' there were '+hot.losses+' losses in '+verified+' verified rounds. Inspect that section, make the obstacle easier to anticipate and slightly reduce its difficulty. Preserve the other levels and visual style. Retest the route.'}
  }
  if(wins>=verified*.9)return {summary:'At least 90% of verified runs ended in a win. Try an optional challenge.',
    prompt:'Add one optional harder scoring opportunity for repeat players. Keep the main path, controls and art unchanged. Verify both paths.'}
  return {summary:'Collect more results or compare the opening hint against the original experience.'}
}
export const optimizationKey=(id:string)=>'jotcade.optimize.'+id
export function compareOpenings(groups:Group[]){
  return ['A','B'].map(arm=>{
    const sample=groups.filter(g=>g.arm===arm)
    const n=sample.reduce((v,g)=>v+g.starts,0)
    const wins=sample.reduce((v,g)=>v+g.wins,0)
    return {arm,n,wins,percent:n?Math.round(100*wins/n):null}
  })
}
export function readOptimization(id:string){
  try{return sessionStorage.getItem(optimizationKey(id))?.slice(0,600)||''}catch{return ''}
}
