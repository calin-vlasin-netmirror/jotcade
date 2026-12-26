import {describe,expect,it,vi} from 'vitest'
import {orbit} from '../../src/creative/free/examples'
import {creativeWorld} from '../../src/creative/project'
import {isDesignMemory,isGameDesign,proofEffects,type Architecture,type GameDesign} from '../../src/director/types'
import {checkpointMemory,recapProject} from './evidence'
import {designGame} from './design'

const layout:Architecture={
  actors:'One pilot and a wave of drones',layout:'A fixed relay station',progression:'One wave',economy:'Points on hit',
  systems:[
    {name:'Input',input:'Pilot steers',output:'Ship moves'},
    {name:'Combat',input:'Drones enter the firing lane',output:'Drone removed and score increases'},
  ],conflicts:[],
}
const design:GameDesign={
  title:orbit.title,format:'2d',concept:'Defend the relay.',goal:orbit.objective,controls:'Arrows',
  art:'Deep space',audio:'Quiet',constraints:[],architecture:layout,
  roles:[{role:'gameplay',brief:'Keep the pilot responsive.'},{role:'qa',brief:'Check score.'}],
  steps:[{title:'Pilot',prompt:'Guide the ship',acceptance:'Arrows steer.',roles:['gameplay','qa'],check:'controls',
    proofs:[{label:'Ship moves',effect:'change',control:'right',minimum:0}]}],
}
const base=creativeWorld(orbit)
const prompt='Keep the existing flight rules. Add a moon.'
function save(plan:GameDesign=design,prior=recapProject(orbit)){
  return checkpointMemory(orbit,plan,0,prior,{status:'passed',ticks:10,runs:1,repaired:false,won:false,checks:[]},['Ten ticks observed.'])
}
function mock(){
  return vi.fn<typeof fetch>().mockImplementation(async()=>Response.json({
    status:'completed',usage:{input_tokens:100,output_tokens:100},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({result:'design',...design})}]}],
  }))
}
describe('Architecture memory and strict planning targets',()=>{
  it('keeps approved architecture across checkpoint serialization and the next planning request',async()=>{
    const memory=JSON.parse(JSON.stringify(save({...design,constraints:Array.from({length:12},(_,i)=>'Rule '+i)})))
    expect(memory.decisions).toHaveLength(16)
    expect(memory.architecture).toEqual(layout)
    expect(memory.verified).toEqual(['Ten ticks observed.'])
    expect(isDesignMemory(memory)).toBe(true)
    const send=mock()
    await designGame({base,memory,prompt},'test',send,vi.fn())
    const body=JSON.parse(String(send.mock.calls[0][1]?.body))
    expect(JSON.parse(body.input).memory.architecture).toEqual(layout)
    expect(body.instructions).toContain('memory.architecture')
    expect(JSON.stringify(base)).not.toContain(layout.systems[1].output)
  })
  it('reads older memories and preserves prior intent across older jobs until a new architecture replaces it',()=>{
    const legacy={...design}
    delete legacy.architecture
    const old=save(legacy)
    expect(isDesignMemory(old)).toBe(true)
    expect(old).not.toHaveProperty('architecture')
    const original=save(design,old)
    expect(save(legacy,original).architecture).toEqual(layout)
    const replacement={...layout,economy:'No points'}
    expect(save({...design,architecture:replacement},original).architecture).toEqual(replacement)
  })
  it('rejects incomplete, malformed and unresolved memory before provider dispatch',async()=>{
    const send=mock()
    for(const architecture of [null,{}, {...layout,systems:[]}, {...layout,unknown:true},
      {...layout,conflicts:[{problem:'Contradiction',resolution:'Choose one'}]}]){
      const memory={...save(),architecture}
      expect(isDesignMemory(memory)).toBe(false)
      await expect(designGame({base,memory:memory as ReturnType<typeof save>,prompt},'test',send,vi.fn())).rejects.toMatchObject({status:400})
    }
    expect(send).not.toHaveBeenCalled()
  })
  it('constrains only stage targets to 256 in both the provider schema and saved design validator',async()=>{
    const send=mock()
    await designGame({prompt},'test',send,vi.fn())
    const body=JSON.parse(String(send.mock.calls[0][1]?.body))
    const variants=body.text.format.schema.properties.steps.items.properties.proofs.items.anyOf
    for(const effect of proofEffects){
      const matches=variants.filter((v:{properties:{effect:{enum:string[]}}})=>v.properties.effect.enum.includes(effect))
      expect(matches).toHaveLength(1)
      const [shape]=matches
      expect(shape.required).toEqual(Object.keys(shape.properties))
      expect(shape.additionalProperties).toBe(false)
      const max=effect==='stage'?256:999999999
      expect(shape.properties.minimum).toEqual({type:'integer',minimum:0,maximum:max})
      const valid=(minimum:number)=>isGameDesign({...design,steps:[{...design.steps[0],proofs:[{control:'a',label:'Target',effect,minimum}]}]})
      expect(valid(max)).toBe(true)
      expect(valid(max+1)).toBe(false)
    }
  })
})
