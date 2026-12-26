import { describe, expect, it } from 'vitest'
import example from '../../docs/examples/resonance-forge.json'
import { surfaceShader } from '../game3d/sculpt'
import { modelMesh } from './modelMesh'
import { modelRecipes } from './recipes'
import { checkProject } from './project'
import { createCreative } from './physics'
import { changeFile, importProject } from './source'

const project=importProject(JSON.stringify(example))
const shape='// @model lens box 0 0 0 16 16 16 tint glow'
const withArt=(source:string)=>({...project,scripts:[{id:'art',source},project.scripts[1]]})

describe('Creative custom 3D models',()=>{
  it('loads an original project, changes its lens tint when powered, and plays through to the exit',()=>{
    expect(modelRecipes(project).size).toBe(2)
    const game=createCreative(project)
    const startingColor=game.state.entities.find(e=>e.id==='lens')!.color
    for(let i=0;i<18;i++)game.step({forward:1,right:-1})
    expect(game.state.variables.energy).toBe(1)
    for(let i=0;i<13;i++)game.step({right:1})
    game.step({use:true})
    expect(game.state.variables.energy).toBe(2)
    expect(game.state.entities.find(e=>e.id==='lens')!.color).not.toBe(startingColor)
    for(let i=0;i<60;i++)game.step({forward:1})
    expect(game.state.status).toBe('won')
    expect(createCreative(project,game.save()).state).toEqual(game.state)
  })
  it('combines hand-authored pieces in one bounded mesh with emissive colors and runtime tint',()=>{
    const paint=surfaceShader(0,false)
    for(const parts of modelRecipes(project).values()){
      const {geometry}=modelMesh(parts,0x00ff00).mesh(paint)
      geometry.computeBoundingBox()
      const bounds=geometry.boundingBox!
      expect(bounds.min.x).toBeGreaterThanOrEqual(-.5)
      expect(bounds.min.y).toBeGreaterThanOrEqual(0)
      expect(bounds.min.z).toBeGreaterThanOrEqual(-.5)
      expect(bounds.max.x).toBeLessThanOrEqual(.5)
      expect(bounds.max.y).toBeLessThanOrEqual(1)
      expect(bounds.max.z).toBeLessThanOrEqual(.5)
      const colors=geometry.getAttribute('paint')
      expect(colors.count).toBeLessThanOrEqual(parts.length*144)
      expect(colors.count).toBeGreaterThan(36)
      expect(Array.from(geometry.getAttribute('normal').array).every(Number.isFinite)).toBe(true)
      expect(Array.from({length:colors.count},(_,i)=>[colors.getX(i),colors.getY(i),colors.getZ(i),colors.getW(i)]))
        .toContainEqual([0,1,0,1])
      geometry.dispose()
    }
    paint.dispose()
  })
  it('edits the model through Studio without changing collision boxes or player input',()=>{
    const revised=changeFile(project,'scripts/art.jot',shape)
    expect(revised.scenes).toEqual(project.scenes)
    expect(modelRecipes(revised).get('lens')).toHaveLength(1)
    expect(modelRecipes(project).get('lens')!.length).toBeGreaterThan(5)
    expect(modelRecipes(withArt('// a normal comment')).size).toBe(0)
  })
  it('rejects unknown targets, invalid geometry, malformed colors and over-budget projects before rendering',()=>{
    const invalid=[
      shape.replace('lens','missing'),shape.replace('box','remote'),shape.replace('0 0 0','-1 0 0'),
      shape.replace('16 16 16','17 16 16'),shape.replace('0 0 0','0 NaN 0'),shape.replace('0 0 0','0 16 0'),
      shape.replace('tint','red'),shape.replace('tint','#00ffaa22'),shape+' extra',shape.replace('box','<script>'),
      Array(25).fill(shape).join('\n'),
      Array.from({length:17},(_,i)=>shape.replace('tint','#'+i.toString(16).padStart(6,'0'))).join('\n'),
    ]
    for(const line of invalid)expect(checkProject(withArt(line))[0]).toContain('art.jot line')
    const props=Array.from({length:14},(_,i)=>({...project.scenes[0].entities[0],id:'prop'+i}))
    const full={...project,scenes:[{...project.scenes[0],entities:[...project.scenes[0].entities,...props]}],
      scripts:[...project.scripts,...props.map(e=>({id:e.id,source:Array(24).fill(shape.replace('lens',e.id)).join('\n')}))]}
    expect(checkProject(full)[0]).toContain('320')
  })
})
