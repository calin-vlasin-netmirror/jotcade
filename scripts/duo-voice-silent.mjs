// Chromium-only test with empty, never-written tracks. No microphone,
// audio samples, external ICE server or active account is needed.
import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
assert.equal(process.argv.length,2,'This test runs only locally.')
const code=buildSync({write:false,format:'iife',bundle:true,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},
  stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
    import {createRef} from 'react'
    import {createRoot} from 'react-dom/client'
    import {VoiceChannel} from './src/creative/duo/VoiceChannel'
    import {VoiceBroker} from './server/staging/duoVoice'
    const tracks=window.tracks=[]
    Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async constraints=>{
      if(constraints.video||!constraints.audio)throw Error('Expected audio-only permissions')
      const track=new MediaStreamTrackGenerator({kind:'audio'})
      tracks.push(track)
      return new MediaStream([track])
    }}})
    const refs=[createRef(),createRef()]
    const broker=new VoiceBroker({
      turn:{configured:false},occupants:()=>[],expires:()=>Date.now()+1000000,
      background:task=>task.catch(()=>{throw Error('Unexpected provider request')}),
      budget:async()=>false,
      broadcast:(i,m)=>queueMicrotask(()=>refs[i].current?.receive(m)),
    })
    createRoot(document.getElementById('app')).render(<>
      {[0,1].map(seat=><div key={seat} id={'p'+seat}><VoiceChannel ref={refs[seat]}
        seat={seat} send={s=>queueMicrotask(()=>broker.receive(seat,s))}/></div>)}
    </>)
  `}}).outputFiles[0].text
const browser=await chromium.launch({args:['--disable-audio-output']})
try{
  const page=await browser.newPage({permissions:[]})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.name))
  await page.route('**/*',r=>r.fulfill({status:200,contentType:'text/html',headers:{'Permissions-Policy':'microphone=(), camera=()'},
    body:'<!doctype html><div id="app"></div>'}))
  await page.goto('https://voice.invalid/')
  await page.addScriptTag({content:code})
  const a=page.locator('#p0'),b=page.locator('#p1')
  const tap=p=>p.getByTestId('duo-voice').click()
  const stop=p=>p.getByRole('button',{name:'Turn off voice & mic'}).click()
  const state=()=>page.evaluate(()=>window.tracks.map(t=>t.readyState))
  await a.getByTestId('duo-voice-route').selectOption('relay')
  await tap(a)
  await b.getByTestId('duo-decline').waitFor()
  assert.deepEqual(await state(),[])
  await tap(b)
  await a.getByText(/relay requires one signed-in/).waitFor()
  assert.deepEqual(await state(),[])
  await a.getByTestId('duo-voice-route').selectOption('direct')
  await tap(a)
  await b.getByTestId('duo-decline').click()
  assert.deepEqual(await state(),[])
  await tap(a)
  await b.getByTestId('duo-decline').waitFor()
  const start=performance.now()
  await tap(b)
  await Promise.all([a,b].map(p=>p.getByText(/Voice live/).waitFor({timeout:20000})))
  const elapsed=Math.round(performance.now()-start)
  assert.deepEqual(await state(),['live','live'])
  await stop(b)
  await a.getByTestId('duo-voice').waitFor()
  assert.deepEqual(await state(),['ended','ended'])
  assert.deepEqual(errors,[])
  console.log(JSON.stringify({emptyTracks:2,consentToConnectedMs:elapsed,ended:2,hardwareCapture:false}))
}finally{await browser.close()}
