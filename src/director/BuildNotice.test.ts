import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {afterEach,beforeEach,expect,test,vi} from 'vitest'
import {noticeHandles} from './noticeHandles'
import {BuildNotice,BuildTurn,playableDraft,playDuringBuild} from './BuildNotice'
import {previewTarget,BuildPreviewStatus} from './BuildPreview'
import type {Project} from '../projects'
import type {BuildRecord} from './jobs'

function storage(){
  const entries=new Map<string,string>()
  return {
    getItem:(key:string)=>entries.get(key)??null,
    setItem:(key:string,value:string)=>{entries.set(key,value)},
  }
}
const complete:BuildRecord={
  id:'build-one',mode:'autonomous',phase:'build',status:'complete',projectId:'project-one',
  seq:4,prompt:'Private request',format:'auto',index:1,version:1,verifiedVersion:1,
  milestones:[],calls:3,repairs:0,costMicros:5000,unknown:0,created:1,updated:4,
}
beforeEach(()=>{
  vi.stubGlobal('sessionStorage',storage())
  vi.stubGlobal('localStorage',storage())
})
afterEach(()=>{vi.unstubAllGlobals()})

test('a completed build follows its chat on reload and never follows the owner into New chat',async()=>{
  const chat=noticeHandles('alice','original')
  chat.save(complete.id,true)
  const read=vi.fn(async()=>complete)
  expect(await noticeHandles('alice','original').restore(read)).toEqual({job:complete,active:false})
  expect(await noticeHandles('alice','new').restore(read)).toEqual({job:undefined,active:false})
  expect(await noticeHandles('bob','original').restore(read)).toBeUndefined()
  expect(read).toHaveBeenCalledTimes(2)
  expect(sessionStorage.getItem(chat.key)).toBe(complete.id)
})

test.each(['running','ready','stopped'] as const)('a %s job in another chat keeps My builds discoverable without a misleading banner',async status=>{
  const record={...complete,status}
  const original=noticeHandles('alice','original')
  original.save(record.id,true)
  const fresh=noticeHandles('alice','new')
  expect(await fresh.restore(async()=>record)).toEqual({active:true,job:undefined})
  expect(await original.restore(async()=>record)).toEqual({active:true,job:record})
})

test('opening the correct project can resume a build across tabs but another project cannot',async()=>{
  noticeHandles('alice','original').save(complete.id,true)
  vi.stubGlobal('sessionStorage',storage())
  expect((await noticeHandles('alice','project-one','project-one').restore(async()=>complete))?.job).toEqual(complete)
  const other=noticeHandles('alice','project-two','project-two')
  expect(await other.restore(async()=>complete)).toBeUndefined()
  other.save(complete.id)
  expect(await other.restore(async()=>complete)).toBeUndefined()
})

test('switching to a quick generation or hiding a banner detaches the old result across reloads',async()=>{
  const project=noticeHandles('alice','project-one','project-one')
  const tab=sessionStorage
  project.save(complete.id,true)
  project.save('')
  expect((await project.restore(async()=>complete))?.job).toBeUndefined()
  vi.stubGlobal('sessionStorage',storage())
  expect((await project.restore(async()=>complete))?.job).toEqual(complete)
  vi.stubGlobal('sessionStorage',tab)
  const next={...complete,id:'second'}
  project.save(next.id,true)
  expect((await project.restore(async()=>next))?.job).toEqual(next)
})

test('cancelled and mismatched server responses cannot attach to a chat',async()=>{
  const chat=noticeHandles('alice','thread')
  chat.save(complete.id,true)
  expect(await chat.restore(async()=>({...complete,id:'unrelated'}))).toBeUndefined()
  expect(await chat.restore(async()=>({...complete,status:'cancelled'}))).toBeUndefined()
})

test('an owner-checked server binding recovers without tab storage and respects dismissal',async()=>{
  const chat=noticeHandles('alice','thread')
  const read=vi.fn(async()=>complete)
  expect(await chat.restore(read,complete.id)).toEqual({job:complete,active:false})
  expect(read).toHaveBeenCalledWith(complete.id)
  chat.save('')
  expect((await chat.restore(read,complete.id))?.job).toBeUndefined()
})

const first:BuildRecord={...complete,status:'running',phase:'review',index:0,verifiedVersion:undefined,playableVersion:1}
function notice(job:BuildRecord){
  const noop=()=>{}
  return renderToStaticMarkup(createElement(BuildNotice,{job,change:noop,open:noop,dismiss:noop}))
}

test('direct changes stay attached to the current draft while private verification runs',()=>{
  const job:BuildRecord={...first,phase:'review',version:7,playableVersion:7,verifiedVersion:6,
    directionFix:{baseVersion:6,file:'steer',revisedTests:1},costMicros:0}
  const turn=(patch:Partial<BuildRecord>={},saved=false)=>renderToStaticMarkup(createElement(BuildTurn,
    {job:{...job,...patch},saved,open:()=>{}}))
  expect(turn()).toContain(job.prompt)
  expect(turn({},true)).not.toContain(job.prompt)
  expect(turn()).toContain('Private preview v7')
  expect(turn()).toContain('No AI charge')
  expect(turn({unknown:1})).not.toContain('No AI charge')
  expect(turn({costMicros:1})).not.toContain('No AI charge')
  expect(turn()).not.toContain('Tested v7')
  expect(turn({status:'stopped',diagnosis:'unverified'})).toContain('Some checks are still open')
  expect(turn({status:'complete',verifiedVersion:7,index:1})).toContain('Tested v7')
  expect(turn({currentVersion:8})).toBe('')
  expect(turn({mode:'professional'})).toBe('')
  expect(turn({status:'cancelled'})).toBe('')
})

test('the inline preview follows only versions from the active autonomous job',()=>{
  expect(previewTarget({...first,phase:'verify'})).toEqual({id:first.projectId,version:1,verified:false})
  expect(previewTarget(complete)).toEqual({id:first.projectId,version:1,verified:true})
  for(const patch of [{projectId:undefined},{mode:'professional'} as const,{currentVersion:2},{version:2},{playableVersion:undefined}]){
    expect(previewTarget({...first,...patch})).toBeUndefined()
  }
  expect(previewTarget({...complete,index:0,status:'running'})).toBeUndefined()
})

test('a playable version comes before full verification and is distinct from an upgrade waiting for play to stop',()=>{
  const game={id:first.projectId,version:1,reviewPending:true} as Project
  const render=(job:BuildRecord)=>renderToStaticMarkup(createElement(BuildPreviewStatus,{job,game,editor:true,open:()=>{}}))
  const provisional:BuildRecord={...first,phase:'verify'}
  expect(notice(provisional)).toContain('Testing in background')
  expect(notice({...provisional,status:'stopped'})).toContain('Checks paused')
  expect(render(provisional)).toContain('Private v1 · Checks pending')
  expect(render({...provisional,status:'stopped'})).toContain('Checks paused')
  expect(render({...first,phase:'repair'})).toContain('Repairing')
  expect(render(complete)).toContain('Verified')
  expect(render({...first,version:2,playableVersion:2})).toContain('Private v1 · v2 ready when you finish')
})

test('the first simulated version can be played without waiting for a verified milestone',()=>{
  const html=notice(first)
  expect(html).toContain('Testing in background')
  expect(html).toContain('v1 saved')
  expect(html).toContain('href="/studio/project-one#preview"')
  expect(html).toContain('Play draft')
  expect(html).not.toContain('Tested v1')
  expect(html).not.toContain('Draft ready')
})

test('the repair notice keeps both the new draft and the earlier tested version accessible',()=>{
  const html=notice({...first,phase:'repair',version:3,currentVersion:3,playableVersion:3,verifiedVersion:1})
  expect(html).toContain('Repairing in background')
  expect(html).toContain('Play draft')
  expect(html).toContain('href="/studio/project-one#versions">Tested v1')
  expect(html).not.toContain('Tested v3')
})

test('only the matching, still unverified project version gets a Play draft shortcut',()=>{
  for(const update of [{projectId:undefined},{playableVersion:undefined},{currentVersion:2},{version:2},{verifiedVersion:1}]){
    const job={...first,...update}
    expect(playableDraft(job)).toBeUndefined()
    expect(notice(job)).not.toContain('Play draft')
  }
  expect(notice({...first,currentVersion:2})).toContain('Open latest draft')
  expect(notice(complete)).toContain('Open draft')
})

test.each(['running','stopped'] as const)('a tested checkpoint stays one click away when a later step is %s',status=>{
  const job:BuildRecord={...complete,status,progress:{strategy:'split',part:2,parts:3,label:'Add collision detection'}}
  expect(playableDraft(job)).toBeUndefined()
  expect(playDuringBuild(job)).toEqual({version:1,href:'/studio/project-one#preview',tested:true})
  const html=notice(job)
  expect(html).toContain(status==='running'?'Building part 2 of 3':'Build paused')
  expect(html).toContain('v1 tested')
  expect(html).toContain('Play draft')
  expect(html.match(/#preview/g)).toHaveLength(1)
  expect(html).not.toContain('Open draft')
  expect(notice({...job,currentVersion:2})).not.toContain('Play draft')
  expect(notice({...job,currentVersion:2})).toContain('Tested v1')
})

test('progress describes the active strategy only while the job is building',()=>{
  const job:BuildRecord={...complete,status:'running',progress:{strategy:'alternative',part:1,parts:1,label:'New layout'}}
  expect(notice(job)).toContain('Trying a new approach')
  expect(notice({...job,phase:'review'})).toContain('Checking visuals')
  expect(notice({...job,currentVersion:3})).toContain('Draft changed')
  expect(notice({...job,pauseRequested:true})).toContain('Pausing after this step')
  expect(notice({...job,status:'complete'})).not.toContain('Trying a new approach')
})
