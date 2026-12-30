import {useEffect,useMemo,useRef,useState} from 'react'
import {ArrowLeft,Check,Copy,Gamepad2,Pause,Play,RotateCcw,Swords,Users,Volume2,VolumeX} from 'lucide-react'
import {customReplay,hasCustomDuo,supportsSharedWorld} from './custom'
import {DUO_ENGINE,cheers,type DuoMessage,type DuoFrame,type RoomStatus,type DuoMode} from './protocol'
import type {LoadedArtwork} from '../../loadArtwork'
import type {CreativeProject} from '../types'
import {preference,label} from '../free/rewards'
import {duoBoard} from './board'
import {battleBoard} from './battleBoard'
import {MAX_ARMY,squads,LAST_TICK} from './skirmish'
import {duelLayout} from './duel'
import {Cup} from './CupPanel'
import {VoiceChannel,type VoiceLink} from './VoiceChannel'
import {DUEL_SECONDS} from './protocol'
import {groupScreen,isGroup,mostSeats,type Begin,type Over,type Scores} from './group'
import {usesTyping} from '../free/typing'
import {hues} from '../../bases/crew'
import {HZ} from '../tape'
import './cup.css'
import './duo.css'

function identity(){
  const key='jotcade.duo'
  const fresh=crypto.randomUUID()
  try{
    const old=sessionStorage.getItem(key)
    if(old&&/^[a-f0-9-]{36}$/.test(old))return old
    sessionStorage.setItem(key,fresh)
  }catch{/* use a temporary tab identity */}
  return fresh
}

type Props={slug:string;version:number;project:CreativeProject;artwork:LoadedArtwork;close:()=>void}
export function DuoPlayer({slug,version,project,artwork,close}:Props){
  const [id]=useState(identity)
  const [code,edit]=useState(()=>(new URLSearchParams(location.search).get('duo')??'').toUpperCase().slice(0,12))
  const [room,setRoom]=useState<RoomStatus>()
  const [returning,returnToCup]=useState(false)
  const [view,setView]=useState<DuoFrame>()
  const [dialogue,caption]=useState('')
  useEffect(()=>{
    if(!dialogue)return
    const timer=setTimeout(()=>caption(''),6500)
    return ()=>clearTimeout(timer)
  },[dialogue])
  // Rooms for up to four play the game on every screen. The server only sends the keys of the others.
  // What the server says before the board of a new round is there.
  const early=useRef<Parameters<ReturnType<typeof groupScreen>['receive']>[0][]>([])
  const [round,setRound]=useState<Begin>(),[standing,setStanding]=useState<Scores|Over>()
  const [party,setParty]=useState<'team'|'race'>(),[checked,setChecked]=useState(!project.format)
  const screen=useRef<ReturnType<typeof groupScreen>>(undefined)
  useEffect(()=>{
    let here=true
    if(project.format)void import('../../bases/party').then(m=>{if(here)setParty(m.partyKind(project))}).catch(()=>{}).finally(()=>{if(here)setChecked(true)})
    return ()=>{here=false}
  },[project])
  const [tape,setTape]=useState(''),[watch,setWatch]=useState(false)
  const customGame=useMemo(()=>hasCustomDuo(project),[project])
  const sharedWorld=useMemo(()=>supportsSharedWorld(project),[project])
  const [error,fail]=useState(''),[busy,setBusy]=useState(false),[ping,setPing]=useState('')
  const [muted,mute]=useState(false),[copied,copy]=useState(false)
  const [messages,setMessages]=useState<string[]>([]),[chat,draft]=useState(''),[quiet,hideChat]=useState(false)
  const noChat=useRef(false)
  const voice=useRef<VoiceLink>(null)
  const canvas=useRef<HTMLCanvasElement>(null)
  const board=useRef<ReturnType<typeof duoBoard>|ReturnType<typeof battleBoard>|undefined>(undefined)
  const squad=useRef(0)
  const [selection,choose]=useState(0)
  const socket=useRef<WebSocket|null>(null),stop=useRef(()=>{})
  const notice=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  const active=!!room&&room.phase!=='lobby'
  const playing=room?.phase==='playing'&&!busy
  const send=(s:string)=>{if(socket.current?.readyState===WebSocket.OPEN)socket.current.send(s)}
  const ended=room?.phase==='finished'
  // The game shows its own last picture for a moment before the result of the room covers it.
  const [late,setLate]=useState(false)
  useEffect(()=>{
    setLate(false)
    if(!ended)return
    const timer=setTimeout(()=>setLate(true),1800)
    return ()=>clearTimeout(timer)
  },[ended])
  const invite=room?new URL('/play/'+slug+'?duo='+room.code,location.origin).href:''
  const group=isGroup(room?.mode)
  const ready=group?room!.online.filter(Boolean).length>1:room?.online.every(Boolean)
  const host=group?room!.host===room!.seat:room?.seat===0
  const mine=room?.seat??0
  const skirmish=room?.mode==='skirmish'
  const custom=room?.mode==='custom'
  const replaying=custom&&ended&&watch&&!!tape&&!busy
  const battle=view&&'armies'in view.frame?view.frame:undefined
  const army=battle?.armies[mine]
  const count=battle?.units.filter(u=>u.side===mine).length??0
  function draw(frame:DuoFrame){
    if(frame.spoken)caption(label(frame.spoken,preference()))
    try{board.current?.draw(frame)}
    catch{fail('The scene could not be rendered. Check WebGL or reload.');stop.current()}
  }
  useEffect(()=>()=>{stop.current();clearTimeout(notice.current)},[])
  useEffect(()=>{
    if(!group||!active||!round||!canvas.current)return
    let handle:ReturnType<typeof duoBoard>|undefined,request=0
    try{
      const engine=groupScreen(round,project,send)
      const put=(data:string)=>{
        if(/^\d+$/.test(data))engine.press(Number(data))
        // Another window is in front: let go of every key, the friends play on.
        else if(data==='pause'){handle?.active(false);handle?.active(true)}
      }
      handle=duoBoard(canvas.current,round.project??project,artwork,put,round.mode==='rivals'&&usesTyping(project))
      const own=handle
      board.current=own;screen.current=engine
      for(const message of early.current.splice(0))engine.receive(message)
      own.mute(muted)
      draw(engine.frame())
      let before=performance.now()
      const turn=(now:number)=>{
        request=requestAnimationFrame(turn)
        const passed=now-before
        before=now
        try{if((running.current||engine.waiting)&&engine.advance(passed))draw(engine.frame())}
        catch{cancelAnimationFrame(request);fail('The game stopped on this screen. Rejoin with the code.');stop.current()}
      }
      request=requestAnimationFrame(turn)
      own.active(running.current)
    }catch{fail('Could not open the renderer. Check WebGL support.');stop.current()}
    return ()=>{cancelAnimationFrame(request);handle?.dispose();board.current=undefined;screen.current=undefined}
  },[active,group,round,project,artwork])
  useEffect(()=>{
    if(!active||group||!canvas.current)return
    try{
      const handle=skirmish?battleBoard(canvas.current,mine,()=>squad.current,send):
        duoBoard(canvas.current,room?.mode==='duel'?duelLayout(project).visual:project,artwork,send)
      board.current=handle
      handle.mute(muted)
      handle.active(playing)
      if(view)draw(view)
      return ()=>{handle.dispose();board.current=undefined}
    }catch{fail('Could not open the renderer. Check WebGL support.');stop.current()}
  },[active,group,project,artwork])
  const running=useRef(playing)
  running.current=playing
  useEffect(()=>{board.current?.active(playing)},[playing])
  // The lobby can be scrolled down on a small screen. A round starts with the whole board in view.
  const top=useRef<HTMLElement>(null)
  useEffect(()=>{if(active)top.current?.scrollIntoView({block:'start'})},[active])
  useEffect(()=>{
    if(!replaying)return
    const onError=()=>{setWatch(false);fail('This replay could not be played. The match result is saved.')}
    try{
      const replay=customReplay(project,tape)
      let tick=0
      const timer=setInterval(()=>{
        try{
          draw(replay.next(mine))
          if(++tick===replay.length)setWatch(false)
        }catch{clearInterval(timer);onError()}
      },1000/HZ)
      return ()=>{clearInterval(timer);if(view)draw(view)}
    }catch{onError()}
  },[replaying,tape,project,mine])
  function connect(mode:DuoMode|'join',roomCode=code,persistent=false){
    stop.current()
    setWatch(false);setTape('')
    setMessages([]);draft('');setPing('')
    fail('');setBusy(true);copy(false);setRoom(undefined);setView(undefined);setRound(undefined);setStanding(undefined)
    const control=new AbortController()
    const alive=()=>!control.signal.aborted
    let retry:ReturnType<typeof setTimeout>|undefined,keep:ReturnType<typeof setInterval>|undefined
    let attempts=0,current=roomCode
    stop.current=()=>{
      control.abort()
      voice.current?.drop()
      clearInterval(keep);clearTimeout(retry);clearTimeout(notice.current)
      socket.current?.close();socket.current=null
    }
    function error(reason:string){
      stop.current();fail(reason);setBusy(false);setRoom(undefined);setView(undefined)
    }
    function reconnect(){
      if(!alive())return
      if(++attempts>4)return error('Connection lost. Enter the code to return to the room.')
      setBusy(true)
      retry=setTimeout(()=>void request('join'),800*attempts)
    }
    async function request(action:typeof mode){
      try{
        const r=await fetch('/api/duo',{method:'POST',signal:control.signal,redirect:'error',
          headers:{'Content-Type':'application/json'},body:JSON.stringify({slug,version,mode:action,guest:id,code:current,persistent:persistent&&action!=='join'})})
        const data=await r.json()
        if(!alive())return
        if(!r.ok)return error(data.error??'Unable to connect.')
        if(data.engine!==DUO_ENGINE)return error('The game engine changed. Reload this page.')
        current=data.code;edit(current)
        const endpoint=new URL('/api/duo',location.href)
        endpoint.protocol=location.protocol==='https:'?'wss:':'ws:'
        endpoint.searchParams.set('room',current);endpoint.searchParams.set('ticket',data.ticket)
        const ws=new WebSocket(endpoint)
        socket.current=ws
        let received=Date.now()
        keep=setInterval(()=>{
          if(Date.now()-received>28_000)ws.close()
          else if(ws.readyState===WebSocket.OPEN)ws.send('keep')
        },10000)
        ws.onmessage=e=>{
          if(!alive())return
          received=Date.now()
          const msg=JSON.parse(e.data) as DuoMessage|'ok'
          if(msg==='ok')return
          if(msg.type==='error')return error(msg.error)
          if(msg.type==='room'){
            if(msg.phase!=='finished'){setWatch(false);setTape('')}
            if(!isGroup(msg.mode)&&!msg.online.every(Boolean)){setMessages([]);draft('')}
            attempts=0;setRoom(msg);setBusy(false)
          }else if(msg.type==='begin'){early.current=[];screen.current=undefined;setStanding(undefined);setRound(msg)
          }else if(msg.type==='steps'||msg.type==='state'){if(screen.current)screen.current.receive(msg);else early.current.push(msg)}
          else if(msg.type==='scores')setStanding(msg)
          else if(msg.type==='over'){if(screen.current)screen.current.receive(msg);else early.current.push(msg);setStanding(msg)
          }else if(msg.type==='replay'){setTape(msg.tape);setWatch(true)
          }else if(msg.type==='voice'||msg.type==='signal')voice.current?.receive(msg)
          else if(msg.type==='frame'){setView(msg);draw(msg)}
          else if(noChat.current)return
          else if(msg.type==='chat')setMessages(old=>[...old.slice(-5),'P'+(msg.seat+1)+' · '+msg.text])
          else if(msg.type==='ping'){
            setPing('P'+(msg.seat+1)+' · '+cheers[msg.index])
            clearTimeout(notice.current);notice.current=setTimeout(()=>setPing(''),2500)
          }
        }
        ws.onclose=e=>{
          clearInterval(keep)
          if(!alive())return
          voice.current?.drop()
          if(e.code===4001)return error('Your seat is open in another tab.')
          if(e.code===4004)return error('Too many commands. Rejoin to continue.')
          reconnect()
        }
      }catch{if(alive())attempts?reconnect():error('Could not connect. Try again.')}
    }
    void request(mode)
  }
  const duel=room?.mode==='duel'
  const team=party!=='race'
  const role=room?.mode==='party'?team?'Team':'Race':room?.mode==='rivals'?'Rivals':custom?'Custom rules':skirmish?'Commander':duel?'Duel':room?.mode==='versus'?'Race':!project.format?mine?'Gunner':'Driver':room?.paired?'Independent controls':'Shared controls'
  const result=group?standing?.type==='over'?standing.result:undefined:view?.result
  const info=room?.mode==='party'?team?'Everybody plays in the same world. A friend who falls comes back sooner when somebody stands close.':'Everybody drives on the same track. The first across the line wins.':
    room?.mode==='rivals'?'Everybody plays the same game at once on their own screen. The first to win takes the round, or whoever has the most points.':custom?'You each control a player in one shared game.':
    skirmish?'Select a squad and tap the battlefield to move it. Attack automatically in range. Hold a power node for +3 energy per second. Destroy the rival HQ or lead on HQ health after 3 minutes.':
    duel?'Move with WASD, aim by dragging, fire with F and reload with R. Four hits win. After two minutes the most health wins.':
    room?.mode==='versus'?'Same course, separate runs. Finish first or outlast your rival. Score breaks a tie.':
    !project.format?'P1 moves, jumps and interacts. P2 aims, fires and reloads. You share one character.':
    room?.paired?'Each player controls their own input.': 'Both players can control the same game.'
  const buttons=project.format?[['KeyA','←'],['KeyW','↑'],['KeyS','↓'],['KeyD','→'],['Space','A'],['KeyE','B'],['KeyQ','C']]:
    [...(role==='Gunner'?[]:[['KeyA','←'],['KeyW','↑'],['KeyS','↓'],['KeyD','→'],['Space','Jump'],['KeyE','Use']]),
      ...(role==='Driver'?[]:[['KeyF','Fire'],['KeyR','Reload']])]
  return <section ref={top} className={'duo-mode'+(active?' duo-active':'')} data-testid="duo-player" data-phase={room?.phase??'select'}>
    <header><button className="outline" data-testid="duo-leave" onClick={()=>{
      if(!room?.cup){close();return}
      stop.current();setRoom(undefined);setView(undefined);setBusy(false);returnToCup(true);edit('')
    }}><ArrowLeft size={16}/>{room?.cup?'Back to cup':room?'Leave room':'Back'}</button>
      <strong dir="auto">{project.title}</strong><span>{group?'2–4 players':project.format&&!room?'Up to 4 players':'2 players'}</span></header>
    {!room?<div className="duo-card">
      <h2>Play together</h2>
      <p>Invite friends to a private room. Everybody can play as a guest.</p>
      {!checked?<p role="status">Looking at the ways to play this game…</p>:<div className="duo-options">
        {party&&<button className="duo-custom" disabled={busy} data-testid="duo-party" onClick={()=>connect('party')}><Users/><strong>{party==='race'?'Race on one track':'Play as a team'} · 2–4</strong><span>{party==='race'?'Everybody drives their own vehicle against friends and rivals.':'Everybody has their own hero in the same world.'}</span></button>}
        {project.format&&<button className={party?undefined:'duo-custom'} disabled={busy} data-testid="duo-rivals" onClick={()=>connect('rivals')}><Swords/><strong>Challenge friends · 2–4</strong><span>Everybody plays this game at once. The first to win, or the most points.</span></button>}
        {sharedWorld&&<button className="duo-custom" disabled={busy} data-testid="duo-world" onClick={()=>connect(customGame?'custom':'coop',code,true)}><Users/><strong>Shared world</strong><span>Host or resume a two-player save for this release. Lasts 7 days. Sign in to host.</span></button>}
        {customGame&&<button className="duo-custom" disabled={busy} data-testid="duo-custom" onClick={()=>connect('custom')}><Gamepad2/><strong>Custom rules</strong><span>Play the creator’s two-player game with independent controls.</span></button>}
        {!party&&<button disabled={busy} data-testid="duo-coop" onClick={()=>connect('coop')}><Users/><strong>Co-op</strong><span>{customGame?'Share the controls in the solo game.':project.format?'Work together in the same game.':'Share one character as driver and gunner.'}</span></button>}
        {!project.format&&<button disabled={busy} data-testid="duo-versus" onClick={()=>connect('versus')}><Swords/><strong>Versus</strong><span>Race through the same game on separate screens.</span></button>}
        {!project.format&&<button disabled={busy} data-testid="duo-duel" onClick={()=>connect('duel')}><Swords/><strong>FPS duel</strong><span>Fight head to head on a static map with solo missions disabled.</span></button>}
        <button disabled={busy} data-testid="duo-skirmish" onClick={()=>connect('skirmish')}><Gamepad2/><strong>Skirmish</strong><span>Bonus strategy map. Train troops and attack the rival base.</span></button>
      </div>}
      <form onSubmit={e=>{e.preventDefault();connect('join')}}>
        <input aria-label="Room code" data-testid="duo-code" required placeholder="Enter room code" maxLength={12} pattern="[A-F0-9]{12}" value={code} onChange={e=>edit(e.target.value.trim().toUpperCase())}/>
        <button className="primary" data-testid="duo-join" disabled={busy||code.length!==12}>Join room</button>
      </form>
      <p>{busy?'Connecting…':'New sessions are separate from your solo save.'}</p>
      {!project.format&&!busy&&<Cup slug={slug} version={version} guest={id} returning={returning} openRoom={value=>connect('join',value)}/>}
    </div>:<>
      {!active&&<div className="duo-card">
        <h2>{group?role:room.worldExpires?'Shared world':custom?'Custom rules':skirmish?'Skirmish':duel?room.cup?'Cup duel':'FPS duel':room.mode==='coop'?'Co-op':'Versus'} lobby</h2>
        <p>{group?info:room.mode==='coop'&&project.format&&!customGame?'Games with a second controller support individual actions. Other games share the controls.':info} {custom&&project.objective}</p>
        {!room.cup&&<><div className="duo-line"><code data-testid="duo-room">{room.code}</code><button className="outline" onClick={async()=>{
          try{await navigator.clipboard.writeText(invite);copy(true)}catch{document.querySelector<HTMLInputElement>('.duo-link')?.select()}
        }}>{copied?<Check size={15}/>:<Copy size={15}/>}{copied?'Copied':'Copy invite'}</button></div>
        <input className="duo-link" readOnly aria-label="Room invite" value={invite} onFocus={e=>e.currentTarget.select()}/></>}
        <div className={'duo-line'+(group?' duo-seats':'')}>{Array.from({length:group?mostSeats:room.online.length},(_,n)=><span key={n} data-testid={'duo-seat-'+n}><Gamepad2 size={16} style={group?{color:hues[n]}:undefined}/> P{n+1} {mine===n?'· You':room.online[n]?'· Ready':group?'· Free':'· Waiting'}</span>)}</div>
        {host||room.cup?<button className="primary" data-testid="duo-start" disabled={!ready||busy} onClick={()=>send('start')}><Play size={16}/>{group&&ready?'Start with '+room.online.filter(Boolean).length:'Start match'}</button>:<p>Waiting for the host to start.</p>}
        <p>{room.worldExpires?'Keep this link. Rejoin with the same account or guest browser before '+new Date(room.worldExpires).toLocaleString()+'.':room.cup?'Only your assigned opponent can join. Either player can start.':'Invite and checkpoint available for two hours.'}</p>
      </div>}
      {active&&<>
        <div className="duo-line duo-hud"><strong>P{mine+1} · {role}</strong>
          <span>{battle&&army?army.energy+' energy · '+count+'/'+MAX_ARMY+' troops · '+Math.ceil((LAST_TICK-battle.tick)/HZ)+'s':
            duel?'Rival '+(100-(view?.scores[mine]??0))+' HP · '+(DUEL_SECONDS-Math.floor((view?.frame.tick??0)/HZ))+'s':
            group?standing?.type==='scores'&&room.mode==='rivals'?Math.floor(standing.left/60)+':'+String(standing.left%60).padStart(2,'0'):room.online.filter(Boolean).length+' players':
            replaying?'Replay':room.mode==='versus'||custom&&view?.scores.length===2?'P1 '+(view?.scores[0]??0)+' · P2 '+(view?.scores[1]??0):'Score '+(view?.scores[0]??0)}</span>
          {view&&'hp' in view.frame&&<span>{view.frame.hp} HP · {view.frame.ammo}/{view.frame.reserve}</span>}
          {!skirmish&&project.audio!=='silent'&&<button className="outline" aria-label={muted?'Unmute game sound':'Mute game sound'} onClick={()=>{board.current?.mute(!muted);mute(!muted)}}>{muted?<VolumeX size={18}/>:<Volume2 size={18}/>}</button>}
          {playing&&!room.cup&&!(group&&mine>=(room.crew??0))&&<button className="outline" aria-label="Pause match" data-testid="duo-pause" onClick={()=>send('pause')}><Pause size={18}/></button>}
          {replaying&&<button className="outline" data-testid="duo-stop-replay" onClick={()=>setWatch(false)}>Stop replay</button>}
          {group&&room.mode==='rivals'&&standing&&<div className="duo-ranks" data-testid="duo-ranks">{standing.scores.map((n,k)=>
            <span key={k} aria-current={k===mine||undefined} style={{borderColor:hues[k]}}>P{k+1} <b>{n}</b>{standing.states?.[k]==='won'?' ★':standing.states?.[k]==='lost'?' ✕':standing.states?.[k]==='away'?' …':''}</span>)}</div>}
        </div>
        <div className="duo-view">
          <canvas data-testid="duo-board" tabIndex={0} aria-label="Multiplayer game" ref={canvas}/>
          {!skirmish&&project.format===undefined&&playing&&<span className="duo-reticle">+</span>}
          {ping&&<output>{ping}</output>}
          {group&&playing&&mine>=(room.crew??0)&&<output>The others are playing. You join the next round.</output>}
          {(group&&ended?late:!playing&&!replaying)&&<div className="duo-overlay">
            <strong>{busy?'Reconnecting…':group&&ended?result==='draw'?'Draw':result==='won'?'Team victory!':result==='lost'?room.mode==='party'&&!team?'Nobody made it':'Team defeated':result===mine?'You win!':typeof result==='number'?'P'+(result+1)+' wins!':'':ended?result==='draw'?'Draw':custom&&result==='won'?'Team victory!':custom&&result==='lost'?'Team defeated':result==='won'||result===mine?'You win!':'Game over':ready?'Game paused':'Waiting for your partner'}</strong>
            <span>Room {room.code}{room.worldExpires?' · Saved until '+new Date(room.worldExpires).toLocaleString():''}</span>
            <div className="duo-actions">
              {ended&&custom&&!busy&&<button className="outline" data-testid="duo-replay" onClick={()=>tape?setWatch(true):send('replay')}><RotateCcw size={15}/>Watch replay</button>}
              {(ready||group&&!ended&&mine<(room.crew??0))&&!busy&&(ended?(room.cup?result==='draw':host)&&<button className="primary" onClick={()=>send('start')}>Rematch</button>:<button data-testid="duo-resume" className="primary" onClick={()=>send('resume')}>Resume match</button>)}
            </div>
          </div>}
        </div>
        {playing&&dialogue&&<p role="status" style={{overflowWrap:'anywhere'}}>{dialogue}</p>}
        {playing&&battle&&army&&<>
          <div className="duo-pad"><span>Move</span>{['All',...squads.map(s=>s.name)].map((title,i)=><button key={title}
            aria-pressed={selection===i} className={selection===i?'primary':'outline'} onClick={()=>{squad.current=i;choose(i)}}>{title}</button>)}</div>
          <div className="duo-pad"><span>Train</span>{squads.map((s,i)=><button className="outline" data-testid={'duo-train-'+i}
            disabled={army.energy<s.cost||army.ready>battle.tick||count>=MAX_ARMY} key={s.name} onClick={()=>send(String(i+1))}>{s.name} · {s.cost}</button>)}</div>
        </>}
        {playing&&!skirmish&&<div className="duo-pad duo-keys">{buttons.map(([key,label])=><button className="outline" key={key} onPointerDown={e=>{
          e.currentTarget.setPointerCapture(e.pointerId);board.current?.button(key,true)
        }} onLostPointerCapture={()=>board.current?.button(key,false)}>{label}</button>)}</div>}
        <p>{info} {duel?'The duel uses static cover and disables solo mission rules.':skirmish?'P1 commands cyan. P2 commands coral.':project.objective}</p>
      </>}
      {room.wins?.some(Boolean)&&<p data-testid="duo-wins">Rounds won &nbsp; <b>{room.wins.slice(0,room.online.length).map((n,k)=>'P'+(k+1)+' '+n).join(' · ')}</b></p>}
      {room.series.some(Boolean)&&<p data-testid="duo-series">{room.mode==='coop'?'Wins · Losses':'P1 · P2 · Draws'} &nbsp; <b>{room.series.slice(0,room.mode==='coop'?2:3).join(' – ')}</b></p>}
      {room.teamSeries&&<p data-testid="duo-team-series">Team wins · Losses &nbsp; <b>{room.teamSeries.join(' – ')}</b></p>}
      <div className="duo-cheers">
        {!quiet&&cheers.map((text,i)=><button className="outline" key={i} onClick={()=>send('ping'+i)}>{text}</button>)}
        <button className="outline" onClick={()=>{noChat.current=!quiet;hideChat(!quiet);setMessages([]);setPing('')}}>{quiet?'Show chat':'Hide chat'}</button>
      </div>
      {!active&&<output>{ping}</output>}
      {ready&&!group&&!room.cup&&!busy&&!quiet&&<VoiceChannel ref={voice} send={send} seat={mine as 0|1}/>}
      {!playing&&ready&&!quiet&&<div className="duo-chat">
        <div aria-live="polite">{messages.map((text,i)=><p key={i}>{text}</p>)}</div>
        <form onSubmit={e=>{e.preventDefault();if(chat.trim())send('chat:'+chat.trim());draft('')}}>
          <input data-testid="duo-chat" maxLength={160} aria-label="Party chat" placeholder={group?'Message the others':'Message the other player'} value={chat} onChange={e=>draft(e.target.value)}/>
          <button className="outline" disabled={!chat.trim()}>Send</button>
        </form>
      </div>}
    </>}
    {error&&<p role="alert">{error}</p>}
  </section>
}
