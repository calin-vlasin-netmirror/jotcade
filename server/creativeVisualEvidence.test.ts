import {describe,it,expect} from 'vitest'
import {openingSurfaces,probeCreative} from './creativeProbe'
import {repairAdvice} from './creativeBindings'
import {applyProgram} from './creativeProgram'
import {drawApi,type DrawCommand} from '../src/creative/free/api'

describe('Independent evidence for a generated scene',()=>{
  it('describes actual rendered layers, even when a generated slab adds a floor below suspended objects',()=>{
    const p=applyProgram({result:'project',format:'3d',title:'Delivery',objective:'Deliver cargo',memory:'',
      init:['s.x=0;'],update:['if(i.right){s.x+=1;if(s.x>=2)win()}'],
      draw:["backdrop('orbit');camera(0,5,14,0,0,0);",
        "surface('metal',s.x,0,0,5.2,.28,5.2,'#557799');",
        "surface('stone',0,-2.2,0,28,.25,28,'#222233');",
        "box(6,0,0,2,4,4,'#222233');worldLabel('Start',0,1,0,20,'#ffffff');",
        "model('ship',s.x,1,0,2,'#2288aa');"]},'3d')
    const r=probeCreative(p,'')
    expect(r.issues).toEqual([])
    expect(r.samples[0].surfaces).toBe('backdrop=orbit | 1 anchors | 2 horizontal slabs | stone@0,-2.2,0 size 28,0.25,28 | metal@0,0,0 size 5.2,0.28,5.2')
    expect(r.samples.slice(1).every(s=>!s.surfaces)).toBe(true)
  })
  it('bounds the observations and avoids labelling tall or pitched objects as terrain',()=>{
    const pieces:DrawCommand[]=Array.from({length:590},(_,i)=>({op:'box',args:[0,i,0,i+1,0.1,i+1,'#ffffff']}))
    const observed=openingSurfaces([...pieces,{op:'box',args:[0,0,0,999,1,999,'#212121',0,0.1]}])
    expect(observed).toContain('590 horizontal slabs')
    expect(observed).toContain('size 590,0.1,590')
    expect(observed).not.toContain('999')
    expect(observed.length).toBeLessThanOrEqual(380)
  })
  it('separates motion from turn animations and HUD changes at matched times',()=>{
    const sample=(x:string)=>probeCreative(applyProgram({result:'project',format:'3d',title:'Flight',objective:'Move right',memory:'',
      init:['s.x=0;'],update:['if(i.right){s.x+=1;if(s.x>=20)win()}'],
      draw:["backdrop('orbit');camera(0,5,14,0,0,0);",
        "model('ship',"+x+",1,0,2,'#2288aa',s.x);text('Moved '+s.x,480,30,22,'#ffffff');"]},'3d'))
    expect(sample('s.x?0:0').subjectPositions).toContain('ship 1 fixed at 0,1,0')
    expect(sample('s.x').subjectPositions).toContain('ship 1 → 1 changed')
  })
  it('provides format-specific repair suggestions without copying script data',()=>{
    for(const op of Object.keys(drawApi)){
      const clue=repairAdvice('Invalid '+op+' argument color private-script','3d')
      expect(clue).toBeTruthy()
      expect(clue).not.toContain('private-script')
    }
    const message='Check line arguments or format. Expected line(x1,y1,x2,y2,color[,width]), got 7 arguments.'
    expect(repairAdvice(message,'3d')).toContain('line(x1,y1,z1,x2,y2,z2,color,width)')
    expect(repairAdvice(message,'2d')).not.toContain('z1')
    expect(repairAdvice('Invalid constructor argument XYZ','3d')).toBe('')
  })
})
