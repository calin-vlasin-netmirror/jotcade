import {useLayoutEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import '@fontsource-variable/outfit'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/space-grotesk'
import './style.css'
import './studio-preview.css'
import {Player} from './Player'
import {worldGame,type Game} from './catalog'
import {isHeroSlot} from './artwork'
import {loadArtwork} from './loadArtwork'
import {loadModels} from './models3d/library'
import {sceneModels} from './creative/free/dressing'
import {comparePlayfield} from './qaResponse'
import {measureDirections} from './qaDirections'
import type {CreativeProject} from './creative/types'
import {animationFrames,type AnimationProbe} from './qaAnimation'
import {inspectArt} from './qaAnimationArt'
import type {ResponseProbe} from './director/jobs'
import './qaPlayer.css'

type Candidate=Pick<Game,'title'|'description'|'config'|'art'|'artwork'|'kit'>
declare global {
  interface Window {
    mountJotcadeTest:(candidate:Candidate)=>Promise<void>
    jotcadeFrame:typeof frame
    jotcadeResponse?:(probe:ResponseProbe)=>ReturnType<typeof comparePlayfield>
    jotcadeDirections?:(prior:CreativeProject,left:number,right:number)=>ReturnType<typeof measureDirections>
    jotcadeAnimation?:(probe:AnimationProbe)=>ReturnType<typeof animationFrames>
    jotcadeArt?:()=>ReturnType<typeof inspectArt>
  }
}

function Preview({game}:{game:Game}){
  const scope=useRef<HTMLElement>(null)
  useLayoutEffect(()=>scope.current?.focus({preventScroll:true}),[])
  const spec=worldGame(game.config)?game.config:undefined
  return <section className="studio-screen" aria-label="Game preview" ref={scope} tabIndex={-1}
    data-world={!!spec} data-expanded={false} data-stages={!!spec?.stages}
    data-scene={!!(spec?.scene3d||spec?.creative||spec?.arena)} data-format={spec?.creative?.format}>
    <Player game={game} embedded={scope}/>
  </section>
}

// Select the actual 3D solo mode. The compact 2D practice view is not an equivalent test.
function startFromMenu(){
  const observer=new MutationObserver(()=>{
    const deploy=document.querySelector<HTMLButtonElement>('.fv-draft .fv-gold.deploy:not(:disabled):not([data-testid="arena-quick"]),[data-testid="mission-start"]')
    if(deploy){
      observer.disconnect()
      deploy.click()
    }else if(document.querySelector('[data-testid="creative-play"]')){
      observer.disconnect()
    }else{
      // The main button of an arena goes straight into the match.
      const play=document.querySelector<HTMLButtonElement>('[data-testid="arena-3d"],[data-testid="frostveil-practice"]')
      if(!play)return
      observer.disconnect()
      play.click()
    }
  })
  observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']})
}

let mounted=false,require3d=false
let failure:string|undefined
window.addEventListener('error',()=>{failure='Player script failed.'})
window.addEventListener('unhandledrejection',()=>{failure='Player task failed.'})
document.addEventListener('webglcontextlost',()=>{failure='The WebGL context was lost.'},true)
window.mountJotcadeTest=async({title,description,config,art,artwork,kit})=>{
  if(mounted)throw new Error('Each test needs a fresh page.')
  mounted=true
  const spec=worldGame(config)?config:undefined
  require3d=!!(spec?.arena||spec?.scene3d||(spec?.creative&&spec.creative.format!=='2d'))
  const loaded=artwork?await loadArtwork(artwork):undefined
  if(artwork&&loaded&&Object.keys(artwork).some(slot=>!isHeroSlot(slot)&&!Object.hasOwn(loaded,slot)))throw new Error('A required artwork asset could not be loaded.')
  const project=spec?.creative
  await loadModels(sceneModels(project),15000)
  if(project?.format){
    window.jotcadeResponse=probe=>comparePlayfield(project,probe,loaded)
    window.jotcadeDirections=(prior,left,right)=>measureDirections(project,prior,left,right,loaded)
    window.jotcadeAnimation=probe=>animationFrames(project,probe,loaded)
    window.jotcadeArt=()=>inspectArt(project,loaded)
  }
  if(spec?.arena||spec?.creative&&!spec.creative.format)startFromMenu()
  const game:Game={title,description,config,art,artwork,kit,slug:'studio-preview',preview:true}
  createRoot(document.getElementById('root')!).render(<Preview game={game}/>)
}

function frame(){
  // Never sample a cover, a minimap, the HUD overlay or a hidden preview.
  const canvas=document.querySelector<HTMLCanvasElement>(
    '.fv-match canvas.fv-field[aria-hidden],canvas.creative-board,canvas[data-testid="scene-play"],canvas[data-testid="game"],[data-testid="game"] canvas')
  const data=canvas?.closest<HTMLElement>('[data-testid="game"]')?.dataset??canvas?.dataset
  const tick=Number(data?.tick??0)
  const phase=document.querySelector<HTMLElement>('.creative-player')?.dataset.phase
  const finished=document.querySelector('.play-page.finished')
  const status=phase??(finished?(finished.querySelector('h1')?.textContent?.includes('win')?'won':'lost'):
    document.querySelector('.veil h2')?'paused':tick>0?'running':'loading')
  if(status==='error'||document.querySelector('[role="alert"]'))failure='The player could not start or continue.'
  const rect=canvas?.getBoundingClientRect()
  const x=Math.max(0,Math.ceil(rect?.left??0)),y=Math.max(0,Math.ceil(rect?.top??0))
  const width=Math.min(innerWidth,Math.floor(rect?.right??0))-x,height=Math.min(innerHeight,Math.floor(rect?.bottom??0))-y
  let renderer='pending'
  if(canvas&&tick>0){
    // At this point the game already owns its canvas and input loop.
    const gl=canvas.getContext('webgl2')
    renderer=gl&&!gl.isContextLost()?'webgl2':canvas.getContext('2d')?'canvas2d':'unknown'
    if(renderer==='unknown'||require3d&&renderer!=='webgl2')failure='The required renderer is unavailable.'
  }
  const metrics:Record<string,number>={}
  for(const key of ['drawCalls','jumps','keys','ammo','z','heroX','heroY','lastInput','cameraX','cameraZ']){
    if(data?.[key]!==undefined)metrics[key]=Number(data[key])
  }
  return {tick,ready:!failure&&tick>0&&width>0&&height>0&&(status==='running'||phase==='won'||phase==='lost'),renderer,status,error:failure,x,y,width,height,...metrics}
}
window.jotcadeFrame=frame
