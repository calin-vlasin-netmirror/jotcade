import {readFileSync} from 'node:fs'
import {PerspectiveCamera,Vector3} from 'three'
import {describe,expect,it} from 'vitest'
import {compatibilitySource} from '../../catalog'
import {checkProject,creativeWorld} from '../project'
import {inputs} from '../interactions'
import {runLab} from '../lab'
import type {CreativeProject} from '../types'
import {createFree} from './game'
import {lighthouse} from './lighthouse'
import {orbit,rally} from './examples'
import {changeLook,inspectLook,verifyLook} from './look'
import {cameraEdits,fitOpening,originalView} from './lookCamera'
import {paletteOf} from './palette'

const cloud:CreativeProject=JSON.parse(readFileSync('docs/examples/cloud-circuit.json','utf8'))
const custom=(draw:string,update='if(i.a)score(1);'):CreativeProject=>({
  version:1,format:'3d',title:'Scene',objective:'Look ahead.',memory:'',scenes:[],
  scripts:[{id:'init',source:'s.x=2;'},{id:'update',source:update},
    {id:'draw',source:draw+"\nbox(0,0,0,2,1,3,'#243599');"}],
})
const cam="camera(0,4,8,1,0,0);"
const view={orbit:38,elevation:12,zoom:108}
const source=(p:CreativeProject)=>p.scripts.find(f=>f.id==='draw')!.source
const camera=(p:CreativeProject)=>createFree(p).frame().commands.find(c=>c.op==='camera')!.args.map(Number)

describe('Art direction camera',()=>{
  it('preserves comments, target, default field of view and non-camera commands',()=>{
    const game=custom('camera(- /* x */ (3),1,5,-3,1,-2); // keep')
    const look=inspectLook(game)
    expect(look.camera?.fov).toBe(55)
    expect(changeLook(game,look,undefined,look.groups,originalView)).toBe(game)
    const changed=verifyLook(changeLook(game,look,undefined,look.groups,{orbit:90,elevation:0,zoom:200}))
    expect(camera(changed)).toEqual([.5,1,-2,-3,1,-2])
    expect(source(changed)).toContain('/* x */')
    expect(source(changed)).toContain('// keep')
    expect(source(changed)).toContain(source(game).split('\n')[1])
  })
  it('retains signed literal precision, including elevation and zoom relative to the original target',()=>{
    const game=custom('camera(-4,3,-2,-4,3,-12,42);')
    const look=inspectLook(game)
    const edited=verifyLook(changeLook(game,look,undefined,look.groups,{orbit:-90,elevation:30,zoom:50}))
    const [x,y,z,...tail]=camera(edited)
    expect(x).toBeCloseTo(-4-10*Math.sqrt(3),6)
    expect(y).toBeCloseTo(13)
    expect(z).toBeCloseTo(-12)
    expect(tail).toEqual([-4,3,-12,42])
    expect(inspectLook(edited).camera).toBeDefined()
  })
  it('keeps the modular palette, playtests and compatibility unchanged through repeated edits',()=>{
    const original=inspectLook(cloud)
    expect(original.camera).toBeDefined()
    const paint=original.groups.map((g,i)=>i===0?{color:'#ff2288',finish:g.finish}:g)
    const colored=verifyLook(changeLook(cloud,original,'grove',paint,view))
    const look=inspectLook(colored)
    const edited=verifyLook(changeLook(colored,look,'reef',look.groups,{orbit:3,elevation:4,zoom:81}))
    expect(paletteOf(source(colored))?.size).toBe(1)
    expect(paletteOf(source(edited))).toEqual(paletteOf(source(colored)))
    expect(source(edited).match(/jotcade-palette-v1/g)).toHaveLength(1)
    expect(camera(edited)).not.toEqual(camera(colored))
    expect(camera(edited).slice(3)).toEqual(camera(cloud).slice(3))
    expect(edited.scripts.filter(f=>f.id!=='draw')).toEqual(cloud.scripts.filter(f=>f.id!=='draw'))
    expect(compatibilitySource(creativeWorld(edited))).toBe(compatibilitySource(creativeWorld(cloud)))
    const lab=runLab({project:edited,summary:true})
    expect(lab.rows).toHaveLength(3)
    expect(lab.rows.every(row=>row.passed)).toBe(true)
    const a=createFree(cloud),b=createFree(edited)
    for(const step of inputs('a;wait;a;b;up 30')!)for(let i=0;i<step.duration;i++){
      a.step(step.bits)
      b.step(step.bits)
      a.frame()
      b.frame()
      expect(a.snapshot()).toEqual(b.snapshot())
    }
    expect(b.state).toMatchObject({status:'won',score:100})
  })
  it('composes with backdrop insertion, direct materials and colors',()=>{
    const game=custom(cam)
    const look=inspectLook(game)
    const changed=verifyLook(changeLook(game,look,'orbit',[{finish:'lava',color:'#ccffee'}],view))
    expect(source(changed)).toMatch(/^backdrop\('orbit'\);\ncamera\(/)
    expect(source(changed)).toContain("surface('lava',0,0,0,2,1,3,'#ccffee')")
    expect(camera(changed)).not.toEqual(camera(game))
  })
  it.each([orbit,rally,lighthouse])('leaves a dynamic or input-driven project alone: $title',game=>{
    const look=inspectLook(game)
    expect(look.camera).toBeUndefined()
    expect(()=>changeLook(game,look,undefined,look.groups,view)).toThrow(/controlled/)
    expect(changeLook(game,look,look.sky?.kind,look.groups)).toBe(game)
  })
  it.each([
    '',cam+cam,'if(tick)'+cam,'function frame(){'+cam+'}frame();','function camera(){}'+cam,
    'const camera=()=>{};'+cam,'camera(tick,1,2,3,4,5);','camera(1,-s.x,2,3,4,5);',
    'camera(1,2,3,1,2,3);','camera(1,2,3,1,2,4,0);','camera(1,2,3,1,2,4,160);',
    'camera(0,1,2,3+4,5,6);','return;'+cam,'camera(0,1,2,3,4);','camera(1000000,1,2,3,4,5);',
  ])('rejects ambiguous views: %s',draw=>{
    expect(inspectLook(custom(draw)).camera).toBeUndefined()
  })
  it('guards against a second camera in another module and against screen-space input',()=>{
    const game=custom(cam)
    game.scripts.push({id:'extra',source:'function overlay(){'+cam+'}'})
    expect(inspectLook(game).camera).toBeUndefined()
    const click=custom(cam,'if(i.x>300)score(10);')
    expect(inspectLook(click).cameraNote).toMatch(/mapping/)
    expect(inspectLook({...game,format:undefined}).camera).toBeUndefined()
  })
  it('keeps invalid offsets out of the draw file',()=>{
    const look=inspectLook(cloud)
    for(const invalid of [{orbit:999},{orbit:3.5},{zoom:24},{zoom:201},{elevation:110},{zoom:NaN},{zoom:'1);win()'}]){
      expect(()=>cameraEdits(look.camera!,{...view,...invalid} as typeof view)).toThrow(/valid/)
    }
    expect(checkProject(cloud)).toEqual([])
  })
  it('fits the opening geometry at different angles using the actual perspective projection',()=>{
    const game=custom(cam+"box(2,1,-3,3,1,4,'#ff0000',.6,.2,.3);cone(2,1,-2,.4,2,'blue');")
    for(const p of [game,cloud]){
      const look=inspectLook(p)
      for(const orbit of [-90,0,45,180]){
        const zoom=fitOpening(look.camera!,{...view,orbit})
        expect(zoom,p.title+' @ '+orbit+'° with '+look.camera!.corners.length+' corners').toBeDefined()
        const changed=verifyLook(changeLook(p,look,undefined,look.groups,{...view,orbit,zoom:zoom!}))
        const [x,y,z,tx,ty,tz,fov=55]=camera(changed)
        const eye=new PerspectiveCamera(fov,16/9,.035,2000)
        eye.position.set(x,y,z)
        eye.lookAt(tx,ty,tz)
        eye.updateMatrixWorld()
        const target=new Vector3(tx,ty,tz)
        for(const corner of look.camera!.corners){
          const projected=corner.clone().add(target).project(eye)
          expect(Math.max(Math.abs(projected.x),Math.abs(projected.y))).toBeLessThan(.901)
          expect(Math.abs(projected.z)).toBeLessThan(1)
        }
      }
    }
  })
  it('omits fit when the scene cannot fit within the allowed zoom range',()=>{
    const look=inspectLook(custom(cam+"box(0,0,0,2000,1,5000,'#234567');"))
    expect(fitOpening(look.camera!,originalView)).toBeUndefined()
  })
})
