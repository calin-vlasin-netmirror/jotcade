import type {Format,FreeFrame} from '../../src/creative/free/api'
import {freeRenderer} from '../../src/creative/free/render'
import type {CreativeProject} from '../../src/creative/types'
import {drawSoftware} from './software'
import {artStyle} from '../../src/graphicsDirector'

// This entry is bundled at build time. Its only input is a display list, never
// source code, the original prompt, a draft, artwork URLs or authentication.
const {format,frames,environments,lighting}:{format:Format;frames:FreeFrame[];environments?:CreativeProject['environments'];lighting?:string}=
  JSON.parse(document.getElementById('frames')!.textContent!)
const project:CreativeProject={version:1,format,title:'',objective:'',memory:'',scenes:[],scripts:[],environments}
const software=format==='3d'&&!document.createElement('canvas').getContext('webgl2')
for(const frame of frames){
  const canvas=document.createElement('canvas')
  canvas.width=640
  canvas.height=360
  document.body.appendChild(canvas)
  if(software){
    drawSoftware(canvas,frame)
    continue
  }
  const renderer=freeRenderer(canvas,format,true,undefined,project,artStyle(lighting))
  renderer.draw(frame)
  renderer.dispose()
}
document.body.id='rendered'
