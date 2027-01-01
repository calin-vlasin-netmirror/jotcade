import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {expect,test} from 'vitest'
import CloudStudio from './CloudStudio'
import {BuildTurn} from './BuildNotice'
import type {BuildRecord,Milestone} from './jobs'
import {previewTarget} from './BuildPreview'
import type {BalanceReport} from './balance'
import {undoneReasons} from '../arena/project'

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
  return renderToStaticMarkup(createElement(CloudStudio,{chatThread:'test',chatCursor:0,initial,idea:'',format:'auto',guided:false,
    quickLimit:100,context:{previous:0,omitted:0},track:noop,close:noop,onQuick:noop,onChange:noop}))
}

test.each([
  ['evaluator','Test issue'],['gameplay','Gameplay issue reproduced'],['unverified','Check inconclusive'],
  ['service','Service interruption'],['budget','Spending limit'],['implementation','Build issue'],
] as const)('shows the trusted stop category %s independently of error text', (diagnosis,label)=>{
  const html=render({},undefined,{index:0,phase:'verify',status:'stopped',diagnosis,error:'Check did not pass.'})
  expect(html).toContain(label)
  expect(html).toContain('Retry checks')
  if(diagnosis!=='gameplay')expect(html).not.toContain('Gameplay issue reproduced')
})
test('explains the observed direction before and after an edit and preserves earlier diagnoses',()=>{
  const before={tick:9,tracking:true,left:112.5,right:-118,leftPixels:400,rightPixels:409,distinctPixels:533}
  const direction={before:[before],after:[{...before,left:-118,right:112.5}],leftInput:1,rightInput:2}
  const html=render({browser:{...frame,direction}},undefined,{directionFix:{baseVersion:6,file:'steer',revisedTests:1},
    diagnostics:[{phase:'review',step:1,version:7,diagnosis:'unverified',detail:'Missing ArrowRight sample <safe>',attempt:2}],
    costMicros:0,version:7,index:1,verifiedVersion:7})
  for(const text of ['Check history · 1','Browser review · Step 1 · Attempt 2 · v7','Missing ArrowRight sample &lt;safe&gt;',
    'Movement relative to the track','Tick 9 · ← 113 / → -118','Tick 9 · ← -118 / → 113','Arrow controls · from v6',
    '1 generated check updated','No AI charge'])expect(html).toContain(text)
})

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

test('a provisional preview is playable without claiming simulation passed',()=>{
  const job={...reviewing,phase:'verify'} as const
  const running=render({},'runner',job)
  expect(running).toContain('Play while checks continue in the background.')
  expect(running).not.toContain('Simulation passed')
  const paused=render({},'runner',{...job,status:'stopped'})
  expect(paused).toContain('Checks paused')
  expect(paused).toContain('Retry checks')
  expect(paused).not.toContain('Retry review')
})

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

const fixing:Partial<BuildRecord>={
  ...reviewing,phase:'build',verifiedVersion:1,playableVersion:undefined,
  costMicros:208200,automaticCostMicros:42200,calls:8,repairs:4,unknown:1,
  recovery:{attempt:2,limit:3,reason:'The jump missed an obstacle.'},
  progress:{strategy:'split',part:1,parts:2,label:'Check jump timing'},
}

test('automatic work keeps the current verified game playable and the inclusive price visible',()=>{
  const html=render({},'runner',fixing)
  expect(html).toContain('Building part 1 of 2')
  expect(html).toContain('Check jump timing')
  expect(html).toContain('Tested v1')
  expect(html).toContain('href="/studio/first-game#preview"')
  expect(html).toContain('Play draft')
  expect(html.match(/#preview/g)).toHaveLength(1)
  expect(html).not.toContain('Retry step')
  expect(html).not.toContain('Browser review is incomplete')
  expect(html).toContain('Continue in background')
  expect(html).toContain('<summary>OpenAI ~$0.2082 + pending usage · Details</summary>')
  expect(html).toContain('includes ~$0.0422')
  expect(html).toContain('8 cloud operations · 4 repairs across this build')
  expect(html).toContain('Automatic rebuild 2 of 3')
  expect(html).not.toContain('class="cb-step" open')
})

test('a stopped automatic build does not imply further work or hide the cost of retrying',()=>{
  const html=render({},'runner',{...fixing,status:'stopped',error:fixing.recovery!.reason})
  expect(html).toContain('Build paused')
  expect(html).toContain('No automatic retries are running.')
  expect(html).toContain('more paid requests')
  expect(html).toContain('Play draft')
  expect(html).toContain('Retry step')
  expect(html).not.toContain('Building part')
  expect(html).not.toContain('Continue in background')
  expect(html.match(/The jump missed an obstacle/g)).toHaveLength(1)
})

test('a cost pause leaves the earlier problem visible outside billing details',()=>{
  const html=render({},'runner',{...fixing,status:'stopped',
    error:'Automatic repairs cost more than twice the initial build for this step.'})
  const summary=html.split('<details class="cb-usage">')[0]
  expect(summary).toContain('Still unverified · Click to move')
  expect(summary).toContain('Previous attempt')
  expect(summary).toContain('The jump missed an obstacle.')
  expect(summary).toContain('Why Studio paused')
  expect(summary).toContain('Automatic repairs cost more')
  expect(html.match(/The jump missed an obstacle/g)).toHaveLength(1)
  expect(html).not.toContain('This version passed its checks')
})

test('an existing version can be checked without implying it was changed or passed',()=>{
  const checking:Partial<BuildRecord>={index:0,milestones:[],phase:'build',status:'running',
    projectId:'first-game',version:2,verificationOnly:true}
  const active=render({},undefined,checking)
  expect(active).toContain('Checking saved draft')
  expect(active).toContain('Verification only · Studio checks v2 first.')
  expect(active).not.toContain('No game changes were needed.')
  expect(active).not.toContain('Tested v2')
  const paused=render({},undefined,{...checking,status:'stopped'})
  expect(paused).toContain('Retry checks')
  expect(paused).not.toContain('Retry step')
  const legacy=render({},undefined,{...checking,status:'stopped',
    recovery:{attempt:1,limit:1,reason:'No playable change.'}})
  expect(legacy).toContain('Retry checks')
  expect(legacy).toContain('No playable change.')
  expect(render({},undefined,{...checking,status:'ready'})).toContain('Check step 1')
  expect(render({},undefined,{...checking,phase:'repair'})).not.toContain('Verification only')
})

test('a finished game opens directly while the saved appearance and browser evidence stay in optional details',()=>{
  const art={ticks:[0,8],contrast:117,subjects:[{role:'player' as const,drawn:2,visible:1,peakPixels:1234,seenAt:[8]}]}
  const html=render({browser:{...frame,art}},'arena',{projectId:'first-game',verifiedVersion:1,
    memory:{format:'3d',title:'Glacier',objective:'Protect the core',decisions:[],verified:[],mechanics:[],
      visual:{palette:['#abc'],scenery:['ice'],subjects:['archer']}}})
  const [main,details]=html.split('<details class="cb-details">')
  expect(main).toContain('Play draft')
  expect(main).toContain('Your private draft is ready to play.')
  expect(main).toContain('OpenAI ~$0.0012')
  expect(html.match(/#preview/g)).toHaveLength(1)
  expect(main).not.toContain('Browser playtest')
  expect(details).toContain('contrast 117/255')
  expect(details).toContain('1 of 2 drawn frames · 1,234 pixels at peak')
  expect(details).toContain('Saved appearance')
  expect(details).toContain('archer')
  expect(details).toContain('#abc')
})

test('measured boost and visual response belong only to the tested version',()=>{
  const step:Partial<Milestone>={verificationOnly:true,won:true,issues:['Confirm the soundtrack'],
    browser:{...frame,response:{tick:45,pixels:1275}},
    evidence:[{role:'Speed boost',passed:true,note:'With boost 18 m, without boost 12 m.'}]}
  const html=render(step)
  const summary=html.split('<details class="cb-usage">')[0]
  expect(summary).toContain('Checked on v1')
  expect(summary).toContain('No game changes were needed.')
  expect(summary).toContain('Victory observed')
  expect(summary).toContain('Input changed the screen')
  expect(summary).toContain('Speed boost · Measured')
  expect(summary).toContain('With boost 18 m, without boost 12 m.')
  expect(summary).toContain('1 item needs manual review')
  expect(html).toContain('1,275 pixels at tick 45')
  expect(html).toContain('Checked without changes')
  const stale=render(step,undefined,{currentVersion:2})
  expect(stale).not.toContain('Check results for v1')
  expect(stale).not.toContain('Checked on v2')
})

test('a missing or unverified boost comparison cannot claim speed gain',()=>{
  const html=render({evidence:[{role:'Speed boost',passed:false,note:'No comparison.'}]})
  expect(html).toContain('Speed boost · Unverified')
  expect(html).not.toContain('Speed boost · Measured')
  expect(html).not.toContain('Victory observed')
  expect(html).not.toContain('Input changed the screen')
  expect(render({})).not.toContain('Speed boost')
})

test('only a fresh Auto build offers automatic routing with an explicit Creative alternative',()=>{
  const noop=()=>{}
  const picker=(allowAuto:boolean,engine?:BuildRecord['engine'])=>renderToStaticMarkup(createElement(CloudStudio,{
    chatThread:'test',chatCursor:0,
    allowAuto,idea:'A pursuit through the dunes',format:'auto',engine,guided:true,quickLimit:100,
    context:{previous:0,omitted:0},track:noop,close:noop,onQuick:noop,onChange:noop,
  }))
  const auto=picker(true)
  expect(auto).toContain('<option value="auto" selected="">Auto · Match my idea</option>')
  expect(auto).toContain('<option value="creative">')
  expect(auto).toContain('up to 3 automatic rebuilds per step')
  expect(picker(false)).not.toContain('Match my idea')
  expect(picker(true,'runner')).not.toContain('Match my idea')
})

const unverified:Partial<BuildRecord>={...reviewing,phase:'build',status:'stopped',mode:'autonomous',version:3,verifiedVersion:2,playableVersion:3,
  diagnosis:'unverified',error:'No check confirmed the finish.',unproven:{version:3,base:2,step:0,reason:'No check confirmed the finish.'}}
test('an unverified step asks the creator to keep it, go back or try again, and shows that it was free',()=>{
  const html=render({},undefined,{...unverified,coins:20,coinCap:250,tier:'medium'})
  for(const text of ['Your decision needed','Unverified draft v3 saved','This step used no coins.','Keep draft','Go back to v2','Retry step',
    'A retry starts again from v2.','No check confirmed the finish.','Play draft'])expect(html).toContain(text)
  expect(html).not.toContain('Tested v3')
  // Testers create without coins. The first version of a game has nothing before it.
  const first=render({},undefined,{...unverified,version:1,playableVersion:1,verifiedVersion:undefined,
    unproven:{version:1,base:0,step:0,reason:'Unclear.'}})
  expect(first).toContain('Keep draft')
  expect(first).not.toContain('Go back to')
  expect(first).not.toContain('used no coins')
})
test('a kept step stays marked as unverified in the finished build',()=>{
  const kept={title:'Opening',version:3,unverified:true,repaired:false,frames:0,summary:'No check confirmed the finish.',
    ticks:400,runs:3,won:false,elapsedMs:10,issues:['No check confirmed the finish.'],issueCount:1}
  const job:Partial<BuildRecord>={projectId:'first-game',mode:'autonomous',index:1,status:'complete',version:3,verifiedVersion:2,milestones:[kept]}
  const html=render({},undefined,job)
  for(const text of ['0 of 1 verified','1 kept unverified','Kept unverified · v3','You kept this version. No check confirmed its last step.',
    'href="/studio/first-game#preview"','aria-label="Finished steps"'])expect(html).toContain(text)
  expect(html).not.toContain('Tested v3')
  expect(html).not.toContain('Checked on v3')
})
test('a version that the test player won says so, although one check stayed open',()=>{
  const open={title:'Opening',version:3,unverified:true,repaired:false,frames:0,summary:'The picture was not sure.',
    ticks:400,runs:3,won:true,elapsedMs:10,issues:['The picture was not sure.'],issueCount:1}
  const html=render({},undefined,{projectId:'first-game',mode:'autonomous',index:1,status:'complete',version:3,verifiedVersion:2,milestones:[open]})
  expect(html).toContain('The test player won this version. One check stayed open.')
  expect(html).toContain('Won by the test player · One check open · v3')
  expect(html).not.toContain('You kept this version')
  expect(html).not.toContain('Kept unverified')
  expect(html).not.toContain('Tested v3')
})
test('a wish that a change left out is shown with its reason, in the steps and in the chat',()=>{
  const undone=['Painted heroes','Talking animals','A second map','Voices'].map(want=>({want,why:'The battle engine cannot do this yet.'}))
  const html=render({undone:undone.slice(0,2)})
  expect(html).toContain(' · 2 not done')
  expect(html).toContain('<b>Not done</b> <q dir="auto" translate="no">Talking animals</q> The battle engine cannot do this yet.')
  expect(html).not.toContain('to check manually')
  const turn=(job:Partial<BuildRecord>,paint?:()=>void)=>renderToStaticMarkup(createElement(BuildTurn,{saved:true,open:()=>{},paint,
    job:{id:'test',mode:'autonomous',status:'complete',phase:'build',prompt:'x',format:'3d',seq:1,version:2,verifiedVersion:2,index:1,
      created:1,updated:2,costMicros:0,calls:1,unknown:0,repairs:0,
      milestones:[{title:'Step',summary:'',frames:1,repaired:false,version:2,ticks:1,runs:1,elapsedMs:1,issues:[],won:false,undone}],...job}}))
  const chat=turn({})
  expect(chat).toContain('<p>Your private game is ready to play.</p><p><b>Not done</b> <q dir="auto" translate="no">Painted heroes</q>')
  expect(chat).toContain('A second map')
  expect(chat).not.toContain('Voices')
  expect(chat).toContain('<small>1 more in the build details.</small>')
  // A build that still runs has nothing to report yet.
  expect(turn({status:'running',verifiedVersion:1})).not.toContain('Not done')
  // A wish for paintings leads to the window that makes them, where there is one.
  const painted=[{title:'Step',summary:'',frames:1,repaired:false,version:2,ticks:1,runs:1,elapsedMs:1,issues:[],won:false,
    undone:[{want:'Comic heroes',why:undoneReasons.painted}]}] as unknown as BuildRecord['milestones']
  expect(turn({milestones:painted},()=>{})).toContain('>Paint heroes</button>')
  expect(turn({milestones:painted})).not.toContain('>Paint heroes</button>')
  expect(turn({},()=>{})).not.toContain('>Paint heroes</button>')
})
test('the preview follows the version that a decision leaves, tested or not',()=>{
  const job={...unverified,id:'a',projectId:'first-game',milestones:[]} as unknown as BuildRecord
  expect(previewTarget(job)).toMatchObject({version:3,verified:false})
  expect(previewTarget({...job,unproven:undefined,playableVersion:undefined,version:4,verifiedVersion:4,restored:4})).toMatchObject({version:4,verified:true})
  expect(previewTarget({...job,unproven:undefined,playableVersion:undefined,version:4,verifiedVersion:4})).toBeUndefined()
})
