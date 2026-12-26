import {useCallback,useEffect,useRef,useState} from 'react'
import {LocalMotion} from './motion'
import {stepArena} from '../index'
import {HZ,type ArenaInput,type ArenaState} from '../types'
import {acceptsArenaEngine,initializeRoom,applyConnections,update,unpack,type ConnectMode,type Lobby,type Message,type PackedDelta,type Ranking,type Replay} from './protocol'

type Phase='idle'|'connecting'|'lobby'|'playing'|'finished'|'error'
const roomFromURL=()=>{
  const code=(new URLSearchParams(location.search).get('room')??'').toUpperCase()
  return /^[A-F0-9]{12}$/.test(code)?code:''
}
const empty=():Lobby=>({type:'lobby',people:[],host:false,seat:null,code:roomFromURL(),starts:0,quick:false})
const key='jotcade-guest-seat'
function guestID(){
  const id=crypto.randomUUID()
  try{
    const old=sessionStorage.getItem(key)
    if(old&&/^[a-f0-9-]{36}$/.test(old))return old
    sessionStorage.setItem(key,id)
  }catch{/* A tab without session storage can reconnect in memory. */}
  return id
}
async function request(slug:string,mode:string,fields:object,signal:AbortSignal){
  const r=await fetch('/api/arena',{method:'POST',signal,redirect:'error',cache:'no-store',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({slug,mode,...fields})})
  const body=await r.json()
  if(!r.ok)throw new Error(body.error||'Could not join this room.')
  return body
}

export function replayArena(tape:Replay,render:(s:ArenaState)=>void){
  if(!acceptsArenaEngine(tape.engine))throw Error('This replay needs a different arena version. Reload the game.')
  const s=initializeRoom(tape.spec,tape.seed,tape.seats,tape.engine)
  let cursor=0,mask=0
  render(structuredClone(s))
  const timer=setInterval(()=>{
    for(let i=0;i<2&&s.tick<tape.ticks&&s.winner===null;i++){
      const next=tape.history[cursor]
      let inputs:Record<number,ArenaInput>={}
      if(next?.[0]===s.tick){
        mask=next[1]
        inputs=next[2]??{}
        cursor++
      }
      applyConnections(s,mask)
      stepArena(s,inputs)
    }
    render(structuredClone(s))
    if(s.tick>=tape.ticks||s.winner!==null)clearInterval(timer)
  },1000/(s.hz??HZ))
  return ()=>clearInterval(timer)
}

export function useArenaNet(release?:string){
  const [phase,setPhase]=useState<Phase>('idle'),[error,setError]=useState('')
  const [lobby,setLobby]=useState<Lobby>(empty)
  const [state,setState]=useState<ArenaState|null>(null)
  const [ping,setPing]=useState<number>()
  const [rankings,setRankings]=useState<Ranking[]>([])
  const [season,setSeason]=useState<{month:string;rankings:Ranking[];self:Omit<Ranking,'name'>|null}>()
  const [self,setSelf]=useState<Omit<Ranking,'name'>|null>(null)
  const [guest]=useState(guestID)
  const [motion]=useState(()=>new LocalMotion())
  const socket=useRef<WebSocket|null>(null)
  // The canvas can consume the packet at the very next animation frame,
  // even if the React work for the scoreboard commits later.
  const surface=useRef<{room:string;receive:(state:ArenaState)=>void}|null>(null)
  const stop=useRef<()=>void>(()=>{})
  const board=useRef<AbortController|null>(null)
  const refreshRankings=useCallback(()=>{
    if(!release)return
    board.current?.abort()
    const controller=board.current=new AbortController()
    request(release,'rankings',{},controller.signal)
      .then(body=>{if(!controller.signal.aborted){setRankings(body.rankings);setSelf(body.self);setSeason(body.season)}})
      .catch(()=>{if(!controller.signal.aborted)setError('Standings are unavailable.')})
  },[release])
  useEffect(()=>()=>{stop.current();board.current?.abort()},[release])
  const leave=useCallback(()=>{
    stop.current()
    setLobby({...empty(),code:''})
    setState(null)
    setError('')
    setPhase('idle')
  },[])
  const connect=useCallback((mode:ConnectMode,hero:string,code='')=>{
    if(!release)return
    stop.current()
    setError('')
    setState(null)
    setPhase('connecting')
    let playback:(()=>void)|undefined
    let retry:ReturnType<typeof setTimeout>|undefined
    let heartbeat:ReturnType<typeof setInterval>|undefined
    let attempts=0,finished=false
    const control=new AbortController()
    const active=()=>!control.signal.aborted
    stop.current=()=>{
      motion.reset()
      control.abort()
      playback?.()
      clearTimeout(retry)
      clearInterval(heartbeat)
      const ws=socket.current
      socket.current=null
      ws?.close()
    }
    function frame(s:ArenaState){
      if(surface.current?.room===room)surface.current.receive(s)
      setState(s)
      finished=s.winner!==null
      setPhase(finished?'finished':'playing')
    }
    function fail(reason:string){
      if(!active())return
      stop.current()
      setPhase('error')
      setState(null)
      setError(reason)
    }
    let room=code.trim().toUpperCase()
    async function begin(rejoining=false){
      try{
        const result=await request(release!,rejoining?(mode==='watch'?'watch':'join'):mode,
          {hero,code:room,guest},control.signal)
        if(!active())return
        if(!acceptsArenaEngine(result.engine))return fail('The arena engine was updated. Reload the game.')
        room=result.code
        setLobby({...empty(),code:room})
        if(result.replay){
          playback=replayArena(result.replay,frame)
          return
        }
        const url=new URL('/api/arena',location.href)
        url.protocol=location.protocol==='https:'?'wss:':'ws:'
        url.searchParams.set('room',room)
        url.searchParams.set('ticket',result.ticket)
        // Older workers ignore this and send regular deltas. A reconnect
        // always negotiates again, and starts with a fresh full frame.
        url.searchParams.set('wire',result.engine>=4?'2':'1')
        let seat:number|null=null
        motion.reset()
        const ws=new WebSocket(url)
        socket.current=ws
        let previous:ArenaState|null=null,seen=Date.now(),sent=0
        setPing(undefined)
        function probe(){
          if(ws.readyState===WebSocket.OPEN){
            sent=performance.now()
            ws.send('ping')
          }
        }
        ws.onopen=probe
        heartbeat=setInterval(()=>{
          if(Date.now()-seen>25_000){ws.close();return}
          probe()
        },10_000)
        ws.onmessage=e=>{
          if(!active())return
          seen=Date.now()
          const m=JSON.parse(e.data) as Message|PackedDelta|'pong'
          if(m==='pong'){
            if(sent){
              const ms=performance.now()-sent
              setPing(Math.round(ms))
              motion.ping(ms)
            }
            return
          }
          if(m.type==='error'){fail(m.error);return}
          if(m.type==='transfer'){
            // Keep the lobby visible while reconnecting to the reserved seat.
            clearInterval(heartbeat)
            ws.onclose=null
            ws.onmessage=null
            ws.close()
            room=m.code
            void begin(true)
            return
          }
          if(m.type==='lobby'){
            attempts=0
            seat=m.seat
            setLobby(m)
            if(!previous)setPhase('lobby')
            return
          }
          if(m.type==='frame')previous=m.state
          else if(previous)previous=update(previous,m.type==='packed'?unpack(m):m)
          if(previous){
            motion.receive(previous,seat,m.type==='packed'||m.type==='frame'?m.ack:undefined,performance.now())
            frame(previous)
          }
        }
        ws.onclose=e=>{
          clearInterval(heartbeat)
          if(!active()||finished)return
          if(e.code===4001)return fail('Your seat was opened in another tab.')
          if(e.code===4003)return fail('All players have left the match.')
          if(e.code===4004)return fail('Too many inputs. Rejoin to continue.')
          if(e.code===4005)return fail('Room paused for inactivity. Rejoin with the room code.')
          if(e.code===1000)return fail('This room has closed.')
          reconnect()
        }
      }catch(err){
        if(!active())return
        if(rejoining&&err instanceof TypeError)return reconnect()
        fail(err instanceof Error?err.message:'Could not join this room.')
      }
    }
    function reconnect(){
      if(++attempts>5){fail('Connection lost. Rejoin with the room code.');return}
      setPhase('connecting')
      retry=setTimeout(()=>void begin(true),Math.min(5000,attempts*750))
    }
    void begin()
  },[release,guest,motion])
  const start=useCallback(()=>{if(socket.current?.readyState===WebSocket.OPEN)socket.current.send('start')},[])
  const send=useCallback((input:ArenaInput)=>{
    const ws=socket.current
    if(ws?.readyState!==WebSocket.OPEN||ws.bufferedAmount>=4096)return
    const seq=motion.submit(input,performance.now())
    ws.send(JSON.stringify(seq===undefined?input:{...input,seq}))
  },[motion])
  const {people,host,code:room,seat,starts,quick}=lobby
  const invite=room&&release?new URL('/play/'+release+'?room='+room,location.origin).href:''
  return {phase,state,surface,motion,error,people,host,room,seat,starts,quick,invite,rankings,self,season,ping,matchmaking:lobby.matchmaking??null,refreshRankings,connect,leave,start,send}
}
