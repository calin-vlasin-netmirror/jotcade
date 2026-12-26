import {forwardRef,useEffect,useImperativeHandle,useRef,useState} from 'react'
import type {VoiceNotice,VoiceRoute} from './protocol'
import {callAudio,mediaConfig} from './voice'

export type VoiceLink={receive:(v:VoiceNotice)=>void;drop:()=>void}
export const VoiceChannel=forwardRef<VoiceLink,{seat:0|1;send:(s:string)=>void}>(function VoiceChannel({seat,send},ref){
  const [notice,set]=useState('')
  const [requested,ask]=useState(false),[invited,invite]=useState(false)
  const [route,choose]=useState<VoiceRoute>('auto')
  const [peerChoice,peer]=useState<VoiceRoute>()
  const [hint,explain]=useState('')
  const opted=useRef(false),call=useRef<ReturnType<typeof callAudio>|null>(null)
  function release(){
    opted.current=false
    call.current?.close();call.current=null
  }
  function end(tell=true,message=''){
    release()
    if(tell)send('voice:off')
    ask(false);invite(false);set(message);peer(undefined);explain('')
  }
  useImperativeHandle(ref,()=>({
    drop:()=>end(false),
    receive(msg){
      if(msg.type==='signal'){void call.current?.receive(msg);return}
      if(!msg.consent[seat]){
        if(!msg.consent[1-seat])return end(false,msg.reason)
        if(!opted.current){invite(true);peer(msg.route)}
        return
      }
      if(!opted.current||document.hidden){end();return}
      if(!msg.session){
        if(msg.consent.every(Boolean))set('Checking voice connection · microphone off')
        return
      }
      if((route==='relay'&&msg.route!=='relay')||(route==='direct'&&msg.route!=='direct')||!mediaConfig(msg)){
        end(true,'No compatible voice route. Microphone off.');return
      }
      explain(msg.reason?msg.reason+' Trying a direct connection.':'')
      if(call.current){call.current.configure(msg.session,msg);return}
      set('Waiting for microphone access…')
      call.current=callAudio(seat,msg.session,send,set,()=>end(true,'Voice stopped. Check microphone permission and network access.'),undefined,msg)
    },
  }))
  useEffect(()=>{
    function hide(){if(opted.current)end()}
    function visibility(){if(document.hidden)hide()}
    window.addEventListener('pagehide',hide)
    document.addEventListener('visibilitychange',visibility)
    return ()=>{
      window.removeEventListener('pagehide',hide)
      document.removeEventListener('visibilitychange',visibility)
      if(opted.current)send('voice:off')
      release()
    }
  },[])
  return <section aria-label="Optional voice" className="duo-voice">
    <p>Both players must agree before microphone access. Jotcade does not record calls.</p>
    <label>Voice connection <select data-testid="duo-voice-route" disabled={requested} value={route} onChange={e=>choose(e.target.value as VoiceRoute)}>
      <option value="auto">Automatic</option><option value="relay">Relay only</option><option value="direct">Direct only</option>
    </select></label>
    <p>{route==='relay'?'Only use Cloudflare’s relay to hide your IP from the other player. If unavailable, voice stays off.':
      route==='direct'?'Connect without Cloudflare voice services. The other player may see your IP address.':
      'Automatic tries direct voice and Cloudflare relay. A direct call can reveal your IP address to the other player.'}
      {route!=='direct'&&' Relay requires at least one signed-in player.'}</p>
    {invited&&!requested&&<strong>Player {2-seat} invited you to voice{peerChoice==='relay'?' · relay only':peerChoice==='direct'?' · direct only':''}.</strong>}
    {hint&&<p>{hint}</p>}
    <div className="duo-line">
      {requested?<button className="outline" onClick={()=>end()}>Turn off voice & mic</button>:
        <button data-testid="duo-voice" className="outline" onClick={()=>{
          opted.current=true;ask(true);set('Waiting for both players · microphone off');send('voice:'+route)
        }}>{invited?'Accept voice':'Invite to voice'}</button>}
      {invited&&!requested&&<button className="outline" data-testid="duo-decline" onClick={()=>end()}>Decline</button>}
      <span role="status" data-testid="duo-voice-status">{notice}</span>
    </div>
  </section>
})
