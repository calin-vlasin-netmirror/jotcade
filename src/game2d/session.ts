import { FRAME_RATE, inputLimit, type WorldSpec, type WorldFrame, type Sprite } from './rules'
import { BUY, inventory, offer, SHOP, type ShopId } from './shop'
import { acceptCommand, available, CHAIN, CLAIM, type QuestAction, type QuestGoal } from './quests'
import { stageWorld } from './stages'
import { gameRenderer } from './world-render'
import { pack3DInput } from '../game3d/physics'
import { mazeControls, mazeKeys } from '../game3d/mazeControls'
import { MAZE_STRIDE } from './resume'
import type { Scene3D } from '../game3d/spec'
import type { LoadedArtwork } from '../loadArtwork'

const directions:Record<string,number>={
  ArrowLeft:1, KeyA:1, ArrowRight:2, KeyD:2, ArrowUp:4, KeyW:4, ArrowDown:8, KeyS:8,
  Space:16, KeyZ:16, KeyX:32, ShiftLeft:32, ShiftRight:32,
}
const navigation:Record<string,number>={
  ArrowDown:1, KeyS:1, ArrowUp:2, KeyW:2, ArrowLeft:4, KeyA:4, ArrowRight:8, KeyD:8,
  Space:16, KeyZ:16, KeyX:32, ShiftLeft:32, ShiftRight:32, KeyF:64,
}
type Snapshot={frame:WorldFrame;tape:string}
type Update={frame:WorldFrame;inputs:string}
type Callbacks={
  draw2D?:ReturnType<typeof gameRenderer>
  ready:(restored:boolean)=>void
  change:(frame:WorldFrame)=>void
  save:(frame:WorldFrame,tape:string)=>void
  pause:(paused:boolean)=>void
  camera?:(mode:Scene3D['camera'])=>void
  fail:(message:string)=>void
}
function validSnapshot(data:Update, spec:WorldSpec, shapes:Map<string,string>, tick:number, count:number, limit:number) {
  const f=data?.frame
  if (!f || typeof data.inputs!=='string' || data.inputs.length!==(f.tick-tick)*(spec.scene3d?.maze?MAZE_STRIDE:1) ||
      !!f.maze!==!!spec.scene3d?.maze || (f.maze && f.maze.tick!==f.tick) ||
      f.theme!==spec.theme || f.background!==spec.background || !Number.isSafeInteger(f.score) ||
      !['running','won','lost','error'].includes(f.status) || !Number.isInteger(f.tick) ||
      f.tick<tick || f.tick>tick+count || f.tick>limit || (count>0 && f.tick===tick) ||
      !f.variables || !Object.values(f.variables).every(Number.isSafeInteger) ||
      !Array.isArray(f.objects) || f.objects.length>72) return false
  return f.objects.every((o:Sprite)=>o && Number.isInteger(o.uid) &&
    [o.x,o.y,o.w,o.h,o.vx,o.vy].every(Number.isFinite) && o.w>0 && o.h>0 && o.w<=800 && o.h<=480 &&
    (!spec.scene3d || ([o.z,o.d,o.vz].every(Number.isSafeInteger) && Math.abs(o.z!)<=1000000 && o.d!>0)) &&
    Math.abs(o.x)<=1000000 && Math.abs(o.y)<=1000000 && /^#[0-9a-f]{6}$/i.test(o.color) &&
    shapes.get(o.id)===o.shape)
}

export function startSession(spec:WorldSpec,canvas:HTMLCanvasElement,tape:string,events:Callbacks,scope?:HTMLElement|null,artwork?:LoadedArtwork) {
  const flat=spec.scene3d ? undefined : events.draw2D ?? gameRenderer(spec,canvas,artwork)
  let view:ReturnType<typeof import('../game3d/renderer').createRenderer>|undefined
  let camera=spec.scene3d?.camera
  const levels=spec.stages
  let scene=spec, shapes=new Map(spec.objects.map(o=>[o.id,o.shape]))
  let previous:WorldFrame|undefined, arrived=0
  const limit=inputLimit(spec)
  const worker=new Worker(new URL('./simulation.worker.ts',import.meta.url),{type:'module'})
  let snapshot:Snapshot|undefined
  let waiting=true, ended=false, paused=false, count=0
  let deciding=false
  const savedTicks=tape.length/(spec.scene3d?.maze?MAZE_STRIDE:1)
  let last=performance.now(), dispatch=last, animation=0, lastSave=savedTicks
  const fps=spec.scene3d?.maze?mazeControls(canvas,{input,pause,active:()=>!!snapshot&&!paused&&!ended}):undefined
  const held=new Map<string,number>()
  let taps=0
  const orientation=matchMedia('(orientation: portrait)')
  const period=1000/FRAME_RATE

  function render(frame:WorldFrame,prior?:WorldFrame,alpha?:number){
    if(flat)flat(frame,prior,alpha)
    else view?.render(frame,prior,alpha)
  }
  function switchCamera(){
    if(!view || !snapshot || ended || fps)return
    camera=camera==='first'?'third':'first'
    view.toggle(camera)
    render(snapshot.frame)
    events.camera?.(camera)
  }

  function input(name:string,mask:number) {
    if(ended || paused)return
    if(!mask)held.delete(name)
    else {
      held.set(name,mask)
      // A short tap can begin and end between two 30 Hz simulation ticks.
      taps|=mask
    }
  }
  function pause(){
    if(!snapshot || paused || ended)return
    held.clear()
    taps=0
    paused=true
    fps?.reset()
    previous=undefined
    render(snapshot.frame)
    if(snapshot.frame.tick)events.save(snapshot.frame,snapshot.tape)
    events.pause(true)
  }
  function resume(){
    if(!snapshot || !paused || ended)return
    paused=false
    last=dispatch=performance.now()
    events.pause(false)
    scope?.focus({preventScroll:true})
  }
  function buy(id:ShopId){
    if(!snapshot || !paused || !spec.shop || ended || waiting)return false
    const slot=SHOP.findIndex(item=>item.id===id)
    if(slot<0 || offer(id,inventory(snapshot.frame.variables)).reason)return false
    return decide(BUY+slot)
  }
  function quest(action:QuestAction,variant:number|QuestGoal[]=0){
    if(!snapshot || !paused || !spec.quests || ended || waiting || !available(action,snapshot.frame.variables))return false
    if(action==='claim')return variant===0 && decide(CLAIM)
    const command=acceptCommand(scene,snapshot.frame.variables.mission,variant)
    return command!==undefined && decide(command)
  }
  function decide(command:number){
    dispatch=performance.now()
    waiting=deciding=true
    count=command>=CHAIN?3:1
    worker.postMessage([command])
    return true
  }
  const hide=()=>{ if(document.hidden)pause() }
  const leave=(event:FocusEvent)=>{
    if(!(event.relatedTarget instanceof Node) || !scope?.contains(event.relatedTarget))pause()
  }
  const key=(e:KeyboardEvent)=>{
    // Focus or modifiers can change between keydown and keyup, so a release
    // always counts. macOS sends no other keyup while Cmd is held.
    if(e.type==='keyup'){
      if(e.key==='Meta')held.clear()
      else input(e.code,0)
    }
    if (!snapshot || e.altKey || e.ctrlKey || e.metaKey || ended) return
    if(e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest('input,textarea,select')))return
    if(scope && (!(e.target instanceof Node) || !scope.contains(e.target) ||
      (e.code==='Space' && e.target instanceof HTMLButtonElement)))return
    if(e.code==='Escape' || e.code==='KeyP'){
      if(e.type==='keydown' && !e.repeat)paused?resume():pause()
      return
    }
    if(spec.scene3d && e.code==='KeyC'){
      if(e.type==='keydown' && !e.repeat)switchCamera()
      return
    }
    const fire=e.code==='KeyF' && (held.has(e.code) ||
      (scene.mapWidth && scene.objects.some(o=>o.id==='shot'||o.id==='boomerang')))
    const move=fps ? mazeKeys[e.code] : spec.scene3d ? navigation[e.code] : fire ? 8 : directions[e.code]
    if(!move || paused)return
    e.preventDefault()
    if(e.type==='keydown' && !e.repeat)input(e.code,move)
  }
  function stop(){
    if(ended)return
    ended=true
    cancelAnimationFrame(animation)
    clearInterval(watchdog)
    worker.terminate()
    fps?.dispose()
    flat?.dispose()
    canvas.removeEventListener('webglcontextlost',contextLost)
    window.removeEventListener('blur',pause)
    scope?.removeEventListener('focusout',leave)
    window.removeEventListener('pagehide',pause)
    document.removeEventListener('visibilitychange',hide)
    orientation.removeEventListener('change',pause)
    window.removeEventListener('keydown',key)
    window.removeEventListener('keyup',key)
  }
  function cleanup(){
    stop()
    view?.dispose()
    view=undefined
  }
  function contextLost(){
    fail('Your browser lost its 3D connection. Close unused tabs and try again.')
  }
  function fail(message:string){
    if(ended)return
    cleanup()
    events.fail(message)
  }

  // Keep at most one batch in flight. A slow device cannot accumulate a queue
  // of draw commands, and returning from a pause never fast-forwards the game.
  function advance(time:number){
    if(ended)return
    if(!paused && previous && snapshot){
      const alpha=Math.min(1,Math.max(0,(time-arrived)/period))
      render(snapshot.frame,previous,alpha)
      if(alpha===1)previous=undefined
    }
    if(!paused && !waiting && time-last>=period){
      count=Math.min(3,Math.floor((time-last)/period))
      last=Math.max(last+period*count,time-period)
      dispatch=performance.now()
      let mask=0
      for(const move of held.values())mask|=move
      const moves=Array<number>(count).fill(mask)
      moves[0]|=taps
      taps=0
      waiting=true
      // Shop and quest decisions use separate commands. Only pack raw gameplay inputs.
      worker.postMessage(fps ? moves.map(fps.sample) : spec.scene3d ? moves.map(move=>pack3DInput(move)) : moves)
    }
    animation=requestAnimationFrame(advance)
  }
  const watchdog=setInterval(()=>{
    if(waiting && !document.hidden && performance.now()-dispatch>(snapshot?3500:12000)){
      fail('The game stopped responding. Try restarting.')
    }
  },500)
  worker.onerror=()=>fail('The game could not load. Check your connection and try again.')
  worker.onmessageerror=()=>fail('The game sent an unreadable frame.')
  worker.onmessage=({data}:MessageEvent<Update|null>)=>{
    if(ended)return
    const stage=data?.frame?.stage
    const previousStage=snapshot?.frame.stage
    const badStage=levels ? !Number.isInteger(stage) || stage!<1 || stage!>levels.length ||
      data?.frame?.stageCount!==levels.length || !Number.isInteger(data?.frame?.stageTick) ||
      (previousStage!==undefined && (stage!<previousStage || stage!>previousStage+1)) : stage!==undefined
    if(levels && !badStage && stage!==previousStage){
      scene=stageWorld(spec,stage!-1)
      shapes=new Map(scene.objects.map(o=>[o.id,o.shape]))
    }
    if(!waiting || !data || badStage || !validSnapshot(data,scene,shapes,snapshot?.frame.tick??savedTicks,count,limit)){
      fail(!snapshot && tape ? 'This saved game could not be restored.' : 'The game could not be verified.')
      return
    }
    const f=data.frame
    if(f.status==='error'){fail('This game has too many simultaneous actions.');return}
    waiting=false
    const first=!snapshot
    previous=(scene.mapWidth || scene.scene3d || events.draw2D) && !paused && stage===previousStage && f.status==='running' ? snapshot?.frame : undefined
    arrived=performance.now()
    snapshot={frame:f,tape:(snapshot?.tape??tape)+data.inputs}
    if(!previous)render(f)
    events.change(f)
    if(first){
      paused=tape.length>0
      events.ready(paused)
      if(document.hidden || (scope && !scope.contains(document.activeElement)))pause()
      last=performance.now()
      animation=requestAnimationFrame(advance)
    }
    if(f.status!=='running' || deciding || (!first && (paused || stage!==previousStage)) || f.tick-lastSave>=FRAME_RATE*5){
      events.save(f,snapshot.tape)
      lastSave=f.tick
    }
    deciding=false
    // Keep the last 3D frame on the results screen until restart or unmount.
    if(f.status!=='running')stop()
  }
  window.addEventListener('blur',pause)
  scope?.addEventListener('focusout',leave)
  window.addEventListener('pagehide',pause)
  document.addEventListener('visibilitychange',hide)
  orientation.addEventListener('change',pause)
  window.addEventListener('keydown',key)
  window.addEventListener('keyup',key)
  if(spec.scene3d){
    void import('../game3d/renderer').then(({createRenderer})=>{
      if(ended)return
      try{
        view=createRenderer(canvas,spec,{camera,artwork})
      }catch{
        fail('This game needs WebGL 2. Enable hardware acceleration or try another browser.')
        return
      }
      canvas.addEventListener('webglcontextlost',contextLost)
      dispatch=performance.now()
      worker.postMessage({spec,tape})
    }).catch(()=>fail('The 3D engine could not load. Check your connection and try again.'))
  }else worker.postMessage({spec,tape})
  return {input,pause,resume,buy,quest,switchCamera,cleanup}
}
