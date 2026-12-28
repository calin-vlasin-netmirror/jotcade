import type {GameConfig} from '../../src/catalog'
import type {BrowserEvidence,ResponseProbe} from '../../src/director/jobs'
import {validArt} from './art'

export function expectedRenderer(config:GameConfig){
  return 'kind' in config&&(config.arena||config.scene3d||config.creative&&config.creative.format!=='2d')?'webgl2':'canvas2d'
}
export function isBrowserEvidence(proof:BrowserEvidence|undefined,config:GameConfig,count:number,probe?:ResponseProbe):proof is BrowserEvidence{
  return !!proof&&(proof.art===undefined||validArt(proof.art))&&(!probe||proof.response?.tick===probe.tick&&Number.isSafeInteger(proof.response.pixels)&&
    proof.response.pixels>=4&&proof.response.pixels<=480*222)&&proof.renderer===expectedRenderer(config)&&typeof proof.input==='string'&&
    !!proof.input.trim()&&proof.input.length<=200&&Array.isArray(proof.ticks)&&
    count>=2&&count<=3&&proof.ticks.length===count&&proof.ticks.every((t,i)=>
      Number.isSafeInteger(t)&&t>=0&&(!i||t>proof.ticks[i-1]))&&
    Number.isInteger(proof.width)&&proof.width>=240&&proof.width<=960&&
    Number.isInteger(proof.height)&&proof.height>=135&&proof.height<=720
}
