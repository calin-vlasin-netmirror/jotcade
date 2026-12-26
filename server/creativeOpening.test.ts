import {test,expect} from 'vitest'
import {exposeBackdrop,softenFlash} from './creativeOpening'
import {applyProgram,programSamples} from './creativeProgram'
import {createFree} from '../src/creative/free/game'

test('a generated warning keeps the simulated 2D scene visible after an input',()=>{
  const sample=programSamples['2d']
  const flash="if(s.fx.flash>0){rect(0,0,960,540,'#ff6b57');}"
  const p=applyProgram({...sample,result:'project',format:'2d',title:'Test',objective:'Go',memory:'',
    init:[...sample.init,'s.fx={flash:0};'],update:[...sample.update,'s.fx.flash=1;'],draw:[...sample.draw,flash]},'2d')
  const sim=createFree(p)
  sim.step()
  expect(sim.frame().commands.at(-1)).toMatchObject({op:'rect',args:[0,0,960,540,'#ff6b5726']})
  expect(softenFlash(flash,'Use an opaque hit flash')).toBe(flash)
  for(const other of [flash.replace('flash','menu'),flash.replace('540','530'),flash.replace('960','s.width'),
    flash.replace('#ff6b57','#ff6b5720'),flash+'else{clear("#333");}']){
    expect(softenFlash(other,'')).toBe(other)
  }
})

test.each(['2d','3d'] as const)('avoid hiding %s generated artwork behind a second static background',format=>{
  const sample=programSamples[format],draw=sample.draw.slice()
  const dup=format==='2d'?"gradient('#101040','#070040');":"sky('#080820','#131318');"
  draw.splice(format==='2d'?1:2,0,dup)
  const p=applyProgram({...sample,result:'project',format,title:'Test',objective:'Go',memory:'',draw},format)
  expect(createFree(p).frame().commands.map(c=>c.op)).not.toContain(format==='2d'?'gradient':'sky')
  expect(p.scripts[2].source).toContain(sample.draw[0])
  expect(p.scripts[2].source).not.toContain(dup)
  expect(exposeBackdrop(draw.join('\n'),'Use this gradient')).toBe(draw.join('\n'))
})
test('exposes a panorama buried by a fallback without removing any translucent masks or authored panels',()=>{
  const begin="backdrop('reef');"
  const layer="rect(0,0,960,540,'#08162f');"
  const water="rect(0,330,960,210,'#08283d');"
  expect(exposeBackdrop(begin+layer+water,'Diving game')).toBe(begin+';'+water)
  expect(exposeBackdrop(begin+layer,'solid color')).toBe(begin+layer)
  for(const mask of ['#abcdef00','#ffffff50','#08162faf','#ddff']){
    const original=begin+layer.replace('#08162f',mask)
    expect(exposeBackdrop(original,'')).toBe(original)
  }
  for(const partial of [layer.replace('540','539'),layer.replace('0,0','1,0'),layer.replace(');',',1);'),
    layer.replace('960','s.width'),'if(tick>1)'+layer,'let overlay=0;'+layer,water+layer]){
    expect(exposeBackdrop(begin+partial,'')).toBe(begin+partial)
  }
})
test('keeps custom sky calculations, conditions and intentional backgrounds',()=>{
  for(const body of ["sky(tick%2?'#123':'#fed','#345')","if(tick)clear('#123')","let t=1; clear('#111')","title(); clear('#000')"]){
    const original="backdrop('grove');"+body
    expect(exposeBackdrop(original,'')).toBe(original)
  }
})
