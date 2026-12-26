import { ChevronDown, CircleCheck, CircleHelp, Wrench } from 'lucide-react'
import type { PlaytestCombination, PlaytestReport } from './playtest'
import './playtest-panel.css'

const reasons = {
  validation:'Studio repaired a game file and ran the checks again.',
  simulation:'Studio repaired a problem found during simulated play and tested again.',
  prompt:'Studio revised the game to address a prompt mismatch and tested again.',
}

function MechanicsBreakdown({mechanics,tests}:PlaytestCombination){
  const labels=new Map(mechanics.map(({id,label})=>[id,label]))
  return <div className="playtest-combination" data-testid="playtest-combination">
    <div>
      <b>Planned mechanics</b>
      <ol aria-label="Planned mechanics">
        {mechanics.map(({id,label,dependsOn})=><li key={id}>
          <bdi>{label}</bdi>
          {dependsOn.length>0&&<p>Uses {dependsOn.map((key,index)=>
            <span key={key}>{index>0&&' · '}<bdi>{labels.get(key)}</bdi></span>)}</p>}
        </li>)}
      </ol>
    </div>
    <div>
      <b>Simulated interactions</b>
      {tests.length ? <ul aria-label="Simulated interactions">
        {tests.map(({actions,field,outcome,passed,ticks},index)=><li key={index}>
          <div>
            <span data-match={passed?'matched':'unverified'}>{passed?'Passed':'Needs review'}</span>
            <code>{field}</code>
          </div>
          <p dir="auto">{outcome}</p>
          <small><code>{actions.replace(/;\s*/g,' → ')}</code> · {ticks} {ticks===1?'tick':'ticks'}</small>
        </li>)}
      </ul> : <p>No interactions were simulated. Try combining the mechanics in Preview.</p>}
    </div>
  </div>
}

export function PlaytestPanel({report,version}:{report:PlaytestReport;version?:number}) {
  const {runs,ticks,won,repaired,repairReason,checks,combination}=report
  const matched=checks.filter(item=>item.status==='matched').length
  const partial=report.status==='partial' || !checks.length || matched<checks.length || !runs || !ticks ||
    combination?.tests.some(test=>!test.passed)
  const Icon=partial?CircleHelp:CircleCheck
  return <details className="playtest-panel" data-testid="playtest-report" data-status={partial?'partial':'passed'}>
    <summary>
      <Icon aria-hidden="true"/>
      <span role="status">
        <strong>Playtest · {partial?'Needs review':'Checks passed'}</strong>
        <small>{version?'Draft v'+version:'Proposed changes'} · {runs} simulated {runs===1?'run':'runs'}
          {combination && ' · '+combination.mechanics.length+(combination.mechanics.length===1?' mechanic':' mechanics')}
          {!won && ' · No win observed'}</small>
      </span>
      {repaired && <span className="playtest-repair"><Wrench aria-hidden="true"/>{report.repairCount?report.repairCount+' repairs':'Repaired'}</span>}
      <ChevronDown aria-hidden="true"/>
    </summary>
    <div className="playtest-body">
      {repaired && <p>{repairReason ? reasons[repairReason] : 'Studio applied a repair and repeated the checks.'}</p>}
      <p><b>Simulation</b> · {ticks.toLocaleString('en-US')} steps. {won?'A simulated player won.':'No win observed in these runs.'}</p>
      {combination&&<MechanicsBreakdown {...combination}/>}
      {checks.length ? <>
        <b>Prompt and gameplay checks · {matched} of {checks.length} matched</b>
        <ul>
          {checks.map(({requirement,evidence,status},i)=><li key={i}>
            <span data-match={status}>{status==='matched'?'Matched':'Unverified'}</span>
            <div><b dir="auto">{requirement}</b><p dir="auto">{evidence}</p></div>
          </li>)}
        </ul>
      </> : <p><b>AI prompt review</b> · No prompt checks available.</p>}
      <p>Automated checks cover a sample of play. Try the controls and objectives before publishing.</p>
    </div>
  </details>
}
