import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {expect,test} from 'vitest'
import CloudStudio from './CloudStudio'
import type {BuildRecord,Milestone} from './jobs'
import type {BalanceReport} from './balance'

const frame={width:960,height:540,input:'Click to move',ticks:[5,20,45],renderer:'WebGL2'}
const before={matches:4,blueWins:4,redWins:0,meanSeconds:165,clockDecisions:2,earlyFinishes:0,sweeps:2}
const candidate={...before,blueWins:2,redWins:2,clockDecisions:0,sweeps:0}
const adjusted:BalanceReport={
  status:'adjusted',reason:'Closer split in both sets.',changes:[{setting:'towerHp',from:1400,to:1680}],
  before,candidate,holdout:{before,candidate},matches:16,ticks:26_400,
}
function render(saved:Partial<Milestone>,engine:BuildRecord['engine']='arena',job:Partial<BuildRecord>={}){
  const initial:BuildRecord={
    id:'test',engine,seq:1,status:'complete',mode:'autonomous',phase:'build',prompt:'A new game',
    format:'3d',design:{title:'Glacier',concept:'Ice arena',format:'3d',controls:'Click',goal:'Break the core',
      art:'Snow',audio:'Quiet',constraints:[],roles:[{role:'qa',brief:'Verify'}],
      steps:[{title:'Opening',prompt:'Build a snowy map',acceptance:'Click to move',roles:['qa']}]},
    milestones:[{title:'Opening',summary:'Visible lane.',frames:3,repaired:false,version:1,
      ticks:600,runs:4,elapsedMs:8000,issues:[],won:false,...saved}],
    version:1,index:1,created:1,updated:2,costMicros:1234,calls:3,unknown:0,repairs:0,...job,
  }
  const noop=()=>{}
  return renderToStaticMarkup(createElement(CloudStudio,{initial,idea:'',format:'auto',guided:false,
    quickLimit:100,context:{previous:0,omitted:0},track:noop,close:noop,onQuick:noop,onChange:noop}))
}

test('browser evidence shows actual input, renderer, viewport and sampling time',()=>{
  const html=render({browser:frame,browserMs:2400,balance:adjusted})
  for(const label of ['Browser playtest','Click to move','960 × 540 · WebGL2','5 · 20 · 45','2,400 ms',
    '3 browser frames','Balance adjusted','Tower health','1400 → 1680','16 bot matches','Blue 4','Red 2',
    '2m 45s average','2 sweeps','0 early finishes','Recheck with fresh matches'])expect(html).toContain(label)
  expect(html).not.toContain('Win not observed')
})

test('a rejected balance trial never shows the proposed settings as applied',()=>{
  const html=render({browser:frame,balance:{...adjusted,status:'kept',reason:'No improvement.',changes:[]}})
  expect(html).toContain('Trial only')
  expect(html).toContain('Settings kept')
  expect(html).not.toContain('Applied')
  expect(html).not.toContain('cb-adjust')
})

test('an empty timed sample cannot claim wins or changes',()=>{
  const html=render({balance:{...adjusted,status:'limited',reason:'No completed pairs.',changes:[],
    matches:0,before:{...before,matches:0,blueWins:0}}})
  expect(html).toContain('Limited sample')
  expect(html).not.toContain('cb-winbar')
  expect(html).not.toContain('NaN')
})

test('a historic schematic capture never implies the team played in a browser',()=>{
  const html=render({browserMs:100},'fps')
  expect(html).toContain('Layout review only')
  expect(html).toContain('3 layout frames')
  expect(html).not.toContain('Browser playtest')
  expect(html).not.toContain('browser frames')
})

const reviewing:Partial<BuildRecord>={
  index:0,milestones:[],status:'running',phase:'review',version:1,playableVersion:1,projectId:'first-game',
}

test.each([undefined,'runner','arena','fps'] as const)('a %s draft can open before browser review without claiming a verified step',engine=>{
  const html=render({},engine,{...reviewing,engine})
  expect(html).toContain('Testing in background · 0 of 1 verified')
  expect(html).toContain('Private draft v1 saved')
  expect(html).toContain('href="/studio/first-game#preview"')
  expect(html).toContain('Play draft')
  expect(html).toContain('aria-label="Verified steps"')
  expect(html).not.toContain('Tested v1')
  expect(html).not.toContain('Open saved game')
  expect(html).not.toContain('0 of 1 saved')
})

test('a paused browser review keeps the draft accessible and preserves the earlier verified version',()=>{
  const html=render({},'fps',{...reviewing,mode:'professional',version:2,playableVersion:2,verifiedVersion:1,status:'stopped',
    error:'The second sample was inconclusive.'})
  expect(html).toContain('Review paused')
  expect(html).toContain('Browser review is incomplete')
  expect(html).toContain('The second sample was inconclusive.')
  expect(html).toContain('Retry review')
  expect(html).toContain('Play draft')
  expect(html).toContain('href="/studio/first-game#versions"')
  expect(html).toContain('View tested v1 in Versions')
  expect(html).not.toContain('Tested v2')
  expect(html).not.toContain('Build step 1')
})

test('a later manual edit blocks review retries and never presents the newer version as simulated',()=>{
  const html=render({},'runner',{...reviewing,status:'stopped',currentVersion:2})
  expect(html).toContain('Draft changed')
  expect(html).toContain('Open latest draft · v2')
  expect(html).not.toContain('Simulation passed')
  expect(html).not.toContain('Retry review')
  expect(html).not.toContain('Play draft')
})

test('professional approval stays separate from draft access once a step is verified',()=>{
  const html=render({},'arena',{projectId:'first-game',mode:'professional',phase:'build',status:'ready',
    verifiedVersion:1,design:{title:'Glacier',concept:'Ice arena',format:'3d',controls:'Click',goal:'Break the core',
      art:'Snow',audio:'Quiet',constraints:[],roles:[{role:'qa',brief:'Verify'}],steps:[
        {title:'Opening',prompt:'Build a snowy map',acceptance:'Click to move',roles:['qa']},
        {title:'Final',prompt:'Add a boss',acceptance:'Win the match',roles:['qa']}]}})
  expect(html).toContain('Paused · 1 of 2 verified')
  expect(html).toContain('Open draft · Tested v1')
  expect(html).toContain('Build step 2')
  expect(html).not.toContain('Play draft')
})
