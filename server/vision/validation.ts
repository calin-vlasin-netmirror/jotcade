import type {GameConfig} from '../../src/catalog'
import type {BrowserEvidence,ResponseProbe} from '../../src/director/jobs'
import type {DirectionReading} from '../../src/qaDirections'
import {validArt} from './art'

export function expectedRenderer(config:GameConfig){
  return 'kind' in config&&(config.arena||config.scene3d||config.creative&&config.creative.format!=='2d')?'webgl2':'canvas2d'
}
export function validDirectionEvidence(proof:BrowserEvidence|undefined){
  const d=proof?.direction
  if(!d||d.leftInput!==1||d.rightInput!==2)return false
  const visible=(n:number)=>Number.isSafeInteger(n)&&n>=4&&n<=480*222
  const shift=(n:number)=>Number.isFinite(n)&&n>=1&&n<=960
  const valid=(list:DirectionReading[],sign:number)=>Array.isArray(list)&&list.length===2&&
    [3,9].every((tick,i)=>{
      const s=list[i]
      return s?.tick===tick&&typeof s.tracking==='boolean'&&Number.isFinite(s.left)&&Number.isFinite(s.right)&&
        shift(s.left*-sign)&&shift(s.right*sign)&&
        visible(s.leftPixels)&&visible(s.rightPixels)&&visible(s.distinctPixels)
    })
  return valid(d.before,-1)&&valid(d.after,1)&&d.before.every((s,i)=>s.tracking===d.after[i].tracking)
}
export function isBrowserEvidence(proof:BrowserEvidence|undefined,config:GameConfig,count:number,probe?:ResponseProbe):proof is BrowserEvidence{
  return !!proof&&(proof.direction===undefined||validDirectionEvidence(proof))&&(proof.art===undefined||validArt(proof.art))&&(!probe||proof.response?.tick===probe.tick&&Number.isSafeInteger(proof.response.pixels)&&
    proof.response.pixels>=4&&proof.response.pixels<=480*222)&&proof.renderer===expectedRenderer(config)&&typeof proof.input==='string'&&
    !!proof.input.trim()&&proof.input.length<=200&&Array.isArray(proof.ticks)&&
    count>=2&&count<=3&&proof.ticks.length===count&&proof.ticks.every((t,i)=>
      Number.isSafeInteger(t)&&t>=0&&(!i||t>proof.ticks[i-1]))&&
    Number.isInteger(proof.width)&&proof.width>=240&&proof.width<=960&&
    Number.isInteger(proof.height)&&proof.height>=135&&proof.height<=720
}
