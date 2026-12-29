import type {Hero} from '../types'
import {portraitMesh} from './portraitMesh'

export type PortraitJob={id:number;hero:Hero;size:number;large:boolean}
self.onmessage=(e:MessageEvent<PortraitJob>)=>{
  const {id,hero,size,large}=e.data
  const pixels=portraitMesh(hero,size,large)
  self.postMessage({id,pixels},{transfer:[pixels.buffer]})
}
