import {describe,expect,it} from 'vitest'
import {baseConfig} from '../src/game/engine'
import {mazeAdventure,moonlitAdventure} from '../src/game3d/adventure'
import {creativeWorld} from '../src/creative/project'
import {orbit} from '../src/creative/free/examples'
import {blackout} from '../src/creative/blackout'
import {applyVisualFix,designFacts,directorChecks,directorInsights,mazeCheck,validDirectorDoc,validDirectorReview} from '../src/gameDirector'
import {directorBody,directorPlaytest,withBrief} from './gameDirector'
import {spaceSample} from '../src/game2d/samples'
import {arenaWorld} from '../src/arena/project'
import {defaultArena} from '../src/arena'

describe('Game Director',()=>{
  const step={title:'Patrulare',prompt:'Activează patrularea.',test:'Apasă W și observă gardienii.'}
  const review={observations:'Patru gardieni.',brief:'Păstrează harta.',visual:'',steps:[step,{...step,title:'Muniție'}]}
  it('requires plain text, exact fields and evidence of consent for visual feedback',()=>{
    expect(validDirectorReview(review,false)).toBe(true)
    expect(validDirectorReview(review,true)).toBe(false)
    expect(validDirectorReview({...review,visual:'Dark walls'},true)).toBe(true)
    expect(validDirectorReview({...review,visual:'Dark walls'},false)).toBe(false)
    for(const invalid of [{steps:[step]},{steps:Array(5).fill(step)},{frame:'private'},{brief:'x'.repeat(901)},
      {brief:'data:image/png;base64,abc'},{steps:[step,{...step,test:'<script>'}]},{observations:'https://example.com'}])
      expect(validDirectorReview({...review,...invalid},false)).toBe(false)
    const doc={brief:'',steps:[{...step,done:false}],revision:0,version:1}
    expect(validDirectorDoc(doc)).toBe(true)
    expect(validDirectorDoc({...doc,steps:[step]})).toBe(false)
    expect(validDirectorDoc({...doc,revision:-1})).toBe(false)
    expect(validDirectorDoc({...doc,version:0})).toBe(false)
    expect(validDirectorDoc({...doc,frame:'not persisted'})).toBe(false)
  })
  it('scopes the visual edit to a reviewed MOBA frame and preserves the original battle',()=>{
    const spec=defaultArena(),original=structuredClone(spec),game=arenaWorld(spec)
    const frame='data:image/jpeg;base64,abc'
    const schema=(g:typeof game|ReturnType<typeof mazeAdventure>,image?:string)=>
      JSON.parse(directorBody(g,'Lumina',{},image)).text.format.schema
    expect(schema(game,frame).properties.visualFix.required).toEqual(['palette','intensity','timeOfDay'])
    expect(schema(game).required).not.toContain('visualFix')
    expect(schema(mazeAdventure(),frame).required).not.toContain('visualFix')
    const fix={palette:'#badcad',intensity:82,timeOfDay:'dawn'} as const
    const result={...review,visual:'Dark scene',visualFix:fix}
    expect(validDirectorReview(result,true)).toBe(true)
    expect(validDirectorReview({...result,visual:''},false)).toBe(false)
    for(const invalid of [{teamSize:2},{intensity:-1},{intensity:101},{intensity:0.1},{palette:'bad'},{timeOfDay:'midnight'}]){
      expect(validDirectorReview({...result,visualFix:{...fix,...invalid}},true)).toBe(false)
    }
    const updated=applyVisualFix(spec,{...fix,...{teamSize:2}})
    expect(updated).toMatchObject({timeOfDay:'dawn',art:{intensity:82,palette:fix.palette},heroes:spec.heroes,teamSize:spec.teamSize})
    expect(spec).toEqual(original)
  })
  it('uses actual counts and reports the replay result independently of the title',()=>{
    const game=mazeAdventure()
    game.title='99 keys and 77 guards'
    expect(designFacts(game).facts).toMatchObject({keys:3,guards:4,patrols:false})
    expect(mazeCheck(game)).toMatchObject({won:true,keys:3,doors:3,unlocked:3})
    expect(directorChecks(game,game,'Adaugă 2 gardieni').warnings).toEqual([])
    expect(directorChecks(game,game,'Vreau 2 cartele și 60 de gloanțe').warnings).toHaveLength(2)
    expect(mazeCheck(moonlitAdventure())).toBeUndefined()
    expect(designFacts(creativeWorld(blackout)).engine).toBe('Creative FPS')
    expect(designFacts(creativeWorld(orbit)).facts).toMatchObject({files:orbit.scripts.length})
    expect(designFacts(baseConfig).facts).toMatchObject({jumps:1,points:10})
  })
  it('compares equivalent versions, highlights lost mechanics, changed engines and unverified requirements',()=>{
    const game=moonlitAdventure()
    expect(directorChecks(game,{...game,title:'Renamed'},'Păstrează cele 15 niveluri')).toEqual({kept:true,warnings:[]})
    const changed={...game,stages:game.stages!.slice(0,5),shop:undefined}
    const report={status:'partial' as const,checks:[],runs:1,ticks:1,won:false,repaired:false}
    const result=directorChecks(game,changed,'Păstrează cele 15 niveluri și cele 3 lumi.',report)
    expect(result.kept).toBe(false)
    expect(result.warnings.join(' ')).toMatch(/shop.*Replay.*Requested 15 stages.*Requested 3 worlds.*unverified/)
    expect(directorChecks(game,mazeAdventure()).warnings[0]).toContain('Engine changed')
    expect(directorChecks(game,game,'Fă un labirint').warnings[0]).toContain('maze walls')
    const source=creativeWorld(orbit)
    const next=creativeWorld({...orbit,scripts:orbit.scripts.slice(1)})
    expect(directorChecks(source,next).warnings).toContain('Removed scripts · init')
  })
  it('uses bounded structured input and keeps the image separate from the game data',()=>{
    const frame='data:image/jpeg;base64,/9j/'+('A'.repeat(160))
    const body=JSON.parse(directorBody(mazeAdventure(),'Verifică harta.',{brief:review.brief},frame))
    expect(body.store).toBe(false)
    expect(body.text.format).toMatchObject({name:'jotcade_director_v1',strict:true})
    const [request,image]=body.input[0].content
    expect(image).toEqual({type:'input_image',image_url:frame,detail:'low'})
    expect(JSON.parse(request.text)).toMatchObject({context:{brief:review.brief},implementation:{mazeReplay:{won:true}}})
    expect(request.text).not.toContain(frame)
    expect(()=>directorBody(baseConfig,'Goal',{brief:'x'.repeat(36000)})).toThrow()
  })
  it('attaches private preferences only to eligible requests within the size limit',()=>{
    const raw=JSON.stringify({input:JSON.stringify({request:'Make it faster'}),instructions:'Build'})
    const appended=JSON.parse(withBrief(raw,review.brief,1))
    expect(JSON.parse(appended.input)).toEqual({request:'Make it faster',privateBrief:review.brief})
    expect(withBrief(raw,review.brief,0)).toBe(raw)
    const search=JSON.stringify({...JSON.parse(raw),tools:[{type:'web_search'}]})
    expect(withBrief(search,review.brief,10)).toBe(search)
  })
  it('runs scoped tests on the actual saved game, including scripted control and idle comparisons',()=>{
    expect(directorPlaytest(baseConfig)).toMatchObject({scope:'runner route',completed:true})
    expect(directorPlaytest(mazeAdventure())).toMatchObject({scope:'maze escape',won:true})
    expect(directorPlaytest(creativeWorld(orbit))).toMatchObject({runs:expect.any(Number),versusIdle:{outputChanged:true}})
    expect(directorPlaytest(creativeWorld(blackout))).toMatchObject({runs:expect.any(Number),issues:[]})
    expect(directorPlaytest(spaceSample)).toMatchObject({ticks:120})
    expect(directorPlaytest(moonlitAdventure())).toMatchObject({scope:'stage 1 route, up to 1200 ticks'})
    expect(directorPlaytest(arenaWorld(defaultArena()))).toMatchObject({scope:'arena opening only',ticks:30})
  })
  it('shares only the selected release totals and repeat loss area for at least ten starts',()=>{
    const group={release:5,device:'touch',arm:'B',starts:9,verified:6,wins:2,seconds:132}
    const data={release:5,groups:[group,{...group,release:4}],spots:[{stage:3,cell:45,losses:3}]}
    expect(directorInsights(data)).toBeUndefined()
    data.groups.push({...group,starts:1,verified:1,wins:1,seconds:18})
    expect(directorInsights(data)).toEqual({release:5,starts:10,verified:7,wins:3,averageVerifiedSeconds:21,
      frequentLoss:{stage:3,losses:3,horizontalPercent:[50,60]}})
    expect(directorInsights({...data,spots:[{stage:2,cell:0,losses:2}]})?.frequentLoss).toBeUndefined()
    expect(directorInsights({...data,spots:[{stage:2,cell:-1,losses:4}]})?.frequentLoss?.horizontalPercent).toBeUndefined()
  })
  it('calls out visual regressions even when the gameplay signature is unchanged',()=>{
    const before=moonlitAdventure(),after=moonlitAdventure()
    after.scene3d!.camera='first'
    after.scene3d!.sky='sunset'
    const result=directorChecks(before,after,'Păstrează stilul original.')
    expect(result.kept).toBe(true)
    expect(result.warnings.join(' ')).toMatch(/Camera changed.*Visual settings/)
  })
})
