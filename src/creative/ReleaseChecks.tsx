import type {CreativeProject} from './types'
import {useLab} from './useLab'
import {usePins} from './usePins'
import {goal,moveList,labSummary} from './lab'
import './lab.css'

export function PinnedChecks({project,pinScope}:{project:CreativeProject;pinScope:string}){
  const pins=usePins(pinScope)
  const report=useLab(project,true,undefined,pins)
  if(!pins.length)return null
  if(!report)return <small role="status">{report===null?'Pinned checks could not finish.':'Checking pinned controls…'}</small>
  const failed=report.rows.filter(row=>!row.passed)
  return <details className="lab-release lab-pinned" data-warning={failed.length>0}>
    <summary>Pinned · {labSummary(report)}</summary>
    {report.rows.map((r,i)=><p key={i}>{r.passed?'Passed':'Review'} · {goal(r.check)} · {moveList(r.actions)}</p>)}
    {failed.length>0&&<p>Inspect these inputs under Test game → Pinned before saving.</p>}
  </details>
}

export default function ReleaseChecks({project,pinScope}:{project:CreativeProject;pinScope?:string}){
  const report=useLab(project,true)
  if(!report)return <small role="status">{report===null?'The local check could not finish. Try the preview before publishing.':'Running private checks…'}</small>
  const review=report.rows.some(r=>!r.passed)
  const won=report.rows.some(r=>r.status==='won')
  return <>
    {pinScope&&<PinnedChecks project={project} pinScope={pinScope}/>}
    <details className="lab-release" data-warning={review||!!report.notes.length}>
    <summary>Playtest · {labSummary(report)}{report.notes.length?' · Check visuals':''}</summary>
    {report.rows.map((r,i)=><p key={i}>{r.passed?'Passed':'Review'} · {goal(r.check)} · {r.ticks} {r.ticks===1?'tick':'ticks'}</p>)}
    {report.notes.map(note=><p key={note}>{note}</p>)}
    <p>{review?'Use Test game in Preview to inspect the inputs. ':''}
      {won?'A simulation reached victory.':'Victory has not been observed in these checks.'} Try a full run on your target device.</p>
  </details></>
}
