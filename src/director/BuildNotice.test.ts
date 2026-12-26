import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {afterEach,beforeEach,expect,test,vi} from 'vitest'
import {BuildNotice,noticeHandles,playableDraft} from './BuildNotice'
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

const first:BuildRecord={...complete,status:'running',phase:'review',index:0,verifiedVersion:undefined,playableVersion:1}
function notice(job:BuildRecord){
  const noop=()=>{}
  return renderToStaticMarkup(createElement(BuildNotice,{job,change:noop,open:noop,dismiss:noop}))
}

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
