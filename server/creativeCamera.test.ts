import {it,expect} from 'vitest'
import {recoverCamera} from './creativeOpening'
import {applyProgram} from './creativeProgram'
import {createFree} from '../src/creative/free/game'

const labels="worldLabel('A',-4,1,0,0.5,'#ffffff');worldLabel('B',4,1,0,0.5,'#ffffff');"
const view='camera(10*cos(s.angle),4,10*sin(s.angle),0,1,0,0);'
it('only recovers an invalid literal FOV on one unconditional camera',()=>{
  for(const input of ['if(s.zoom)'+view,view+view,view.replace(',0);',',60);'),view.replace(',0);',',s.zoom);'),"text('"+view+"',32,48,12,'#ffffff')"]){
    expect(recoverCamera(input)).toBe(input)
  }
  expect(recoverCamera(view)).toBe(view.replace(',0);',',55);'))
})
it('keeps visible travel in a fresh generated orbit with multiple destinations',()=>{
  const game=applyProgram({result:'project',title:'Test',format:'3d',objective:'Move',memory:'',
    init:['s.angle=0;'],update:['s.angle+=0.01;if(i.pressA)win();'],modules:[],
    draw:[view+labels+"sphere(0,0,0,1,'#336699');"]},'3d')
  const camera=createFree(game).frame().commands.find(c=>c.op==='camera')
  expect(camera?.args).toEqual([0,4,10,0,1,0,55])
})
