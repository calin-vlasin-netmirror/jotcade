import {adviceFor,aggregate,checkLab} from '../creatorInsightsMetrics'
import type {Experiment} from '../optimization'
import type {CreativeProject} from './types'
import {readDials,applyDials} from './free/tuning'
import {runLab} from './lab'

function easier(key:string){
  if(/^(?:tune)?(?:playerHealth|playerLives|startingLives|startingHealth|playerShield|roundTime|timeLimit|roundDuration|startingTime|startHealth)(?:Ticks|Seconds)?$/i.test(key))return 1
  if(/^(?:tune)?(?:enemyDamage|enemySpeed|hazardDamage|bossDamage|monsterSpeed|opponentSpeed)$/i.test(key))return -1
  return 0
}

export function proposal(project:CreativeProject,data:Experiment,release:number,sameDraft:boolean){
  checkLab(data)
  if(data.release!==release)throw Error('The live release changed. Reopen Studio for the latest results.')
  const {starts,verified,wins}=aggregate(data.groups)
  const advice=adviceFor(data)
  const low=verified>=10&&verified*2>=starts&&wins*2<verified
  const suggestion=advice.prompt??(low?'Inspect the first demanding interaction. Propose one small change that makes it easier to learn. Keep scoring and controls unchanged.':undefined)
  const prompt=suggestion?'Release '+release+' had '+starts+' starts, '+verified+' verified results and '+wins+' wins. '+suggestion+
    ' Treat this as a hypothesis. Compare the same input replays and keep the public version unchanged.':undefined
  const base={starts,verified,wins,summary:advice.summary,prompt:sameDraft?prompt:undefined}
  if(!sameDraft||!low||data.mode==='test'||/device|touch|desktop/.test(advice.summary))return {...base,patch:undefined}
  for(const dial of readDials(project)){
    const direction=easier(dial.key)
    if(!direction||!dial.value||dial.inferred)continue
    const steps=Math.max(1,Math.round(dial.value*.1/dial.step))
    const value=Number((dial.value+direction*steps*dial.step).toFixed(4))
    if(value<=0||value<dial.min||value>dial.max||Math.abs(dial.value-value)>dial.value*.25)continue
    try{
      const next=applyDials(project,new Map([[dial.key,value]]))
      const before=runLab({project,summary:true}),after=runLab({project:next,summary:true})
      const rows=before.rows.map((row,i)=>({actions:row.actions,before:row.outcome,after:after.rows[i].outcome}))
      const safe=before.rows.length>0&&before.rows.every((row,i)=>row.passed&&after.rows[i]?.passed&&
        (row.status!=='won'||after.rows[i].status==='won')&&(row.status==='lost'||after.rows[i].status!=='lost'))
      return {...base,patch:{label:dial.label,unit:dial.unit,from:dial.value,value,rows,warmup:before.source==='warmup',next:safe?next:undefined}}
    }catch{continue}
  }
  return {...base,patch:undefined}
}
