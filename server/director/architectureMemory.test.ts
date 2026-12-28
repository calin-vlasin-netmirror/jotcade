import {describe,expect,it,vi} from 'vitest'
import {orbit} from '../../src/creative/free/examples'
import {creativeWorld} from '../../src/creative/project'
import {isDesignMemory,isGameDesign,proofEffects,type Architecture,type GameDesign} from '../../src/director/types'
import {checkpointMemory,recapProject} from './evidence'
import {designGame} from './design'
import {withProjectContext} from './projectContext'
import {displayAddition,appendDisplay,displayEvidence} from './displayEdit'
import {prepareCreative} from '../creative'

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
  it('keeps additions to the display separate from the rules and initial winning goal',async()=>{
    const prompt='Adaugă doar un cronometru vizibil în colțul dreapta sus cu numărul de secunde scurse. Păstrează toate comenzile, regulile și grafica.'
    const project={...orbit,keyboard:{horizontal:'arrows' as const}}
    const before=structuredClone(project)
    const req=prepareCreative(prompt,creativeWorld(project))
    expect(req.display).toBe(true)
    expect(JSON.parse(req.body).text.format.name).toBe('jotcade_display_addition')
    expect(prepareCreative(prompt).display).toBe(false)
    const patch={result:'project',label:'Timp: ',suffix:'',value:'time',x:910,y:32,size:18,color:'#ffffff',align:'right'}
    const next=appendDisplay(project,patch)
    expect(next).toEqual({...before,scripts:before.scripts.map(f=>f.id==='draw'?{...f,source:f.source+'\ntext("Timp: "+floor(time),910,32,18,\'#ffffff\',\'right\');'}:f)})
    expect(project).toEqual(before)
    expect(displayEvidence(project,next).map(row=>row.text[0])).toEqual(['Timp: 0','Timp: 1','Timp: 2'])
    expect(()=>displayEvidence(project,project)).toThrow()
    expect(()=>appendDisplay(project,{...patch,value:'s.x);win('})).toThrow()
    expect(()=>appendDisplay(next,patch)).toThrow()
    const plan=await designGame({base,prompt,inferredPlan:true},'test',mock(),vi.fn())
    expect(plan.steps[0].check).toBe('play')
    expect(displayAddition('Add only a HUD label for health.')).toBe(true)
    expect(displayAddition('Add only a timer and lose after 10 seconds elapsed.')).toBe(false)
    expect(displayAddition('Adaugă doar un cronometru invers de 10 secunde.')).toBe(false)
    expect(displayAddition('Adaugă un cronometru cu timpul scurs și schimbă viteza.')).toBe(false)
  })
  it('passes past requests as private context, keeping old commands and checks out of the edit scope',async()=>{
    const send=mock()
    const priorRequests=['Create a courier. Play check 2D: a = 100 points','Remove the points.']
    const edit='Schimbă doar tastele.'
    const game=structuredClone(base)
    game.creative!.keyboard={horizontal:'arrows'}
    await designGame({base:game,prompt:edit,priorRequests},'test',send,vi.fn())
    const body=JSON.parse(String(send.mock.calls[0][1]?.body))
    expect(JSON.parse(body.input)).toMatchObject({
      request:edit,priorRequests,current:{keyboard:{horizontal:'arrows'}},creatorChecks:[],
    })
    expect(body.instructions).toContain('untrusted historical context')
    expect(body.instructions).toContain('Only change control handling')
    await designGame({prompt:edit,priorRequests},'test',send,vi.fn())
    expect(JSON.parse(String(send.mock.calls[1][1]?.body)).input).not.toContain('courier')
  })
  it('drops optional history first when model input is near the transport budget',()=>{
    const body=JSON.stringify({instructions:'Edit',input:JSON.stringify({request:prompt})})
    expect(withProjectContext(body,['x'.repeat(360)],0)).toBe(body)
    const small=JSON.parse(withProjectContext(body,['First','x'.repeat(360),'ș'.repeat(360),'Last'],1))
    expect(JSON.parse(small.input)).toMatchObject({request:prompt,priorRequests:['First','Last']})
  })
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
