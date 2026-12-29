import {describe,it,expect} from 'vitest'
import {DirectionalLight,HemisphereLight} from 'three'
import {orbit,rally} from './creative/free/examples'
import {createFree,packFree} from './creative/free/game'
import {inspectLook,changeLook} from './creative/free/look'
import {checkProject,creativeWorld} from './creative/project'
import {compatibilitySource} from './catalog'
import {artStyles,artStyle,artworkBrief,directGraphics,directionToken,graphicsBrief,projectDirection,setDirection,suggestDirection,lightingEdit} from './graphicsDirector'
import {directRig,scoreLight} from './graphics/directedLight'
import {applyProgram} from '../server/creativeProgram'
import {prepareCreative} from '../server/creative'
import {replay} from '../server/vision/capture'

describe('project art direction',()=>{
  it('isolates model-supplied edits to draw, preserving even the original win condition and controls',()=>{
    const text='Schimbă doar grafica într-un stil neon.'
    const patch={result:'project',format:'2d',title:'Bad edit',objective:'Different',memory:'Changed',init:['s.x=9;'],update:['if(i.a)win();'],
      draw:["backgroundMarker"],modules:[{id:'fake',source:['function game(){return 2;}']}]}
    patch.draw=[orbit.scripts[2].source+"\ncircle(66,45,8,'#abcdf0');"]
    const changed=applyProgram(patch,'2d',orbit,text)
    expect(prepareCreative(text,creativeWorld(orbit)).artOnly).toBe(true)
    expect(prepareCreative('Change only the lighting and add a boss',creativeWorld(orbit)).artOnly).toBe(false)
    expect(compatibilitySource(creativeWorld(changed))).toEqual(compatibilitySource(creativeWorld(orbit)))
    expect(changed.title).toBe(orbit.title)
    expect(changed.scripts).toHaveLength(3)
    expect(changed.scripts[2].source).toContain('#abcdf0')
    expect(projectDirection(changed)?.id).toBe('neon')
  })
  it('knows the places of the newer backdrops in both languages, and never by a part of a word',()=>{
    for(const [text,id] of [['A farm game with chickens','day'],['Un joc cu un cavaler într-un castel','keep'],['Un meci de fotbal pe stadion','stands'],
      ['Schiez pe munți înzăpeziți','alpine'],['A skier in snowy mountains','alpine'],['A winter night with northern lights','polar']])
      expect(suggestDirection(text)?.id,text).toBe(id)
    expect(suggestDirection('Schimbă doar viteza jucătorului')).toBeUndefined()
  })
  it.each([orbit,rally])('handles lighting-only edits without accepting generated logic changes in $title',base=>{
    const text='Schimbă doar iluminarea.'
    const manual=lightingEdit(base,text)!
    expect(projectDirection(manual)?.id).toBe('sunset')
    expect(artworkBrief(projectDirection(manual)!).length).toBeLessThanOrEqual(240)
    expect(compatibilitySource(creativeWorld(manual))).toEqual(compatibilitySource(creativeWorld(base)))
    expect(prepareCreative(text,creativeWorld(base)).scenery).toBeFalsy()
    const harmful={result:'project',format:base.format,title:'Changed',objective:'Changed',memory:'',init:['s.x=10;'],update:['if(i.a)win();'],draw:[]}
    expect(applyProgram(harmful,base.format!,base,text)).toEqual(manual)
    for(const prompt of ['Schimbă doar iluminarea caldă','Nu schimba lumina','Schimbă iluminarea și adaugă un boss','Make the lighting neon and add a car','Set lighting on the ship','Change the lighting?']){
      expect(lightingEdit(manual,prompt)).toBeUndefined()
    }
    const next=lightingEdit(manual,'Make the lighting neon')!
    expect(projectDirection(next)?.id).toBe('neon')
    expect(projectDirection(lightingEdit(next,'Set the lighting to #ab62ff'))?.light).toBe('#ab62ff')
  })
  it.each([orbit,rally])('keeps every gameplay file, replay, camera, score and model swatch in $title',base=>{
    const look=inspectLook(base)
    const original=changeLook(base,look,look.sky?.kind,look.groups.map(g=>({...g,color:'#ee8811'})))
    const next=directGraphics(original,'Stil de pădure, lumină violetă, umbre albastre și contur #aabbee')
    expect(next).not.toBe(original)
    expect(projectDirection(next)).toMatchObject({id:'grove',light:'#b480ff',shadow:'#709aff',goal:'#aabbee'})
    expect(setDirection(next,undefined)).toEqual(original)
    expect(setDirection(next,projectDirection(next))).toBe(next)
    expect(checkProject(next)).toEqual([])
    expect(compatibilitySource(creativeWorld(next))).toEqual(compatibilitySource(creativeWorld(original)))
    const a=createFree(original),b=createFree(next)
    for(const input of [2,4,1,8,16,32,128,4,0,0]){
      a.step(packFree(input))
      b.step(packFree(input))
      expect(b.frame()).toEqual(a.frame())
    }
  })
  it('keeps the chosen direction on other edits and never mistakes an exclusion for a request',()=>{
    expect(suggestDirection('Fără neon. Un oraș la apus.')?.id).toBe('sunset')
    expect(suggestDirection('Two levels, first forest, then desert')).toBeUndefined()
    const polar=directGraphics(orbit,'Pădure înzăpezită, lumină #ff4499')
    expect(projectDirection(polar)?.id).toBe('polar')
    for(const prompt of ['Make the neon coin worth 10','Păstrează grafica, adaugă o mașină neon','Keep the art style and add a desert level']){
      const rewritten=directGraphics(orbit,prompt,polar)
      expect(projectDirection(rewritten)).toEqual(projectDirection(polar))
    }
    expect(directGraphics(polar,'Dezactivează iluminarea stilizată',polar)).toEqual(orbit)
    expect(suggestDirection('New game, no lighting style and no neon')).toBeUndefined()
  })
  it('constrains the metadata before storage, capture and rendering',()=>{
    for(const s of artStyles)expect(artStyle(directionToken(s))).toBe(s)
    for(const token of [null,'__proto__','constructor','room','neon-<script>','neon-001100','grove-ff55aa88ff00eecc11;'])expect(artStyle(token)).toBeUndefined()
    expect(()=>setDirection(orbit,{...artStyles[0],light:'red;'})).toThrow()
    const oversized={...orbit,scripts:orbit.scripts.map(f=>f.id==='draw'?{...f,source:f.source.padEnd(7998,' ')}:f)}
    expect(directGraphics(oversized,'neon lights')).toBe(oversized)
    const p=directGraphics(orbit,'Neon, accent #ffddee')
    const shot=JSON.parse(replay(p,'right 4').json)
    expect(shot.lighting).toEqual(directionToken(projectDirection(p)))
    expect(shot).not.toHaveProperty('scripts')
    expect(shot).not.toHaveProperty('memory')
  })
  it('sends a compact art brief and accepts an actual visual-only change without bypassing ordinary no-change checks',()=>{
    const text='Stil neon, umbre albastre, lumină #ffff66'
    const body=JSON.parse(prepareCreative(text,creativeWorld(orbit),[],'2d').body)
    expect(body.instructions).toContain(graphicsBrief(text,orbit))
    expect(body.instructions).toContain('#ffff66')
    const patch={result:'project',format:'2d',title:'',objective:'',memory:'',init:[],update:[],draw:[]}
    const next=applyProgram(patch,'2d',orbit,text)
    expect(projectDirection(next)).toMatchObject({id:'neon',light:'#ffff66'})
    expect(()=>applyProgram(patch,'2d',next,text)).toThrow(/unchanged/)
    expect(()=>applyProgram(patch,'2d',next,'Add a boss')).toThrow(/unchanged/)
  })
  it('keeps the scene lights isolated even if a shared poster render fails',()=>{
    const lights={ambient:new HemisphereLight(),key:new DirectionalLight(),rim:new DirectionalLight()}
    const snapshot=()=>[lights.ambient.color.getHex(),lights.ambient.groundColor.getHex(),lights.key.color.getHex(),lights.rim.color.getHex(),lights.rim.intensity]
    const original=snapshot()
    let sample:number[]=[]
    const render=directRig(lights,()=>{sample=snapshot();throw Error('fail inside render')})
    expect(()=>render(artStyles[0],1)).toThrow('fail inside render')
    for(let k=0;k<5;k++)expect(sample[k]).not.toBe(original[k])
    expect(snapshot()).toEqual(original)
  })
  it('synchronizes score response with a running game, rewind, pause and reduced motion',()=>{
    const pulse=scoreLight(true)
    expect(pulse(2,10)).toBe(0)
    expect(pulse(3,20)).toBe(1)
    expect(pulse(3,20)).toBe(1)
    expect(pulse(8,20)).toBeLessThan(1)
    expect(pulse(19,20)).toBe(0)
    expect(pulse(0,20)).toBe(0)
    const still=scoreLight(false)
    still(2,10)
    expect(still(3,20)).toBe(0)
  })
})

it('lights a place for the hour the creator asks for',()=>{
  expect(suggestDirection('A knight defends a medieval village')).toMatchObject({id:'keep',light:'#ffc98a'})
  const dusk=suggestDirection('A knight defends a medieval village from skeletons at dusk')!
  expect(dusk).toMatchObject({id:'keep',sky:'castle',shadow:'#34246a',light:'#e07f45'})
  expect(artStyle(directionToken(dusk))).toMatchObject({id:'keep',light:'#e07f45'})
  expect(suggestDirection('Un cavaler apără satul medieval la apus')).toMatchObject({id:'keep',light:'#e07f45'})
  expect(suggestDirection('O fermă în zori')).toMatchObject({id:'day',light:'#ffc6a0'})
  expect(suggestDirection('Un castel noaptea, plin de fantome')).toMatchObject({id:'keep',light:'#9fb8ff'})
  expect(suggestDirection('A castle, not at night')).toMatchObject({id:'keep',light:'#ffc98a'})
  // These already have their own hour, and named colors win.
  expect(suggestDirection('A neon city at night')).toEqual(artStyles[0])
  expect(suggestDirection('A desert race at sunset')).toEqual(artStyles[2])
  expect(suggestDirection('A castle at dusk, light: #ff0000')).toMatchObject({id:'keep',light:'#ff0000'})
})
