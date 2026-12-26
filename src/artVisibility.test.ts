import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {describe,expect,it} from 'vitest'
import {ArtStudio} from './ArtStudio'
import type {Project} from './projects'
import {moonlitAdventure,mazeAdventure} from './game3d/adventure'
import {creativeWorld} from './creative/project'
import {orbit,rally} from './creative/free/examples'
import {blackout} from './creative/blackout'
import {defaultScene} from './studio3d/scene'
import type {SpatialEnvironment} from './game3d/spatialEnvironment'

const studio={...defaultScene(),sky:'#123ABC'}
const environment:SpatialEnvironment={
  theme:'neon',material:'metal',lighting:'moonlight',vegetation:'none',density:0,weather:'sparks',
  intensity:2,decor:['pipes'],mist:1,accent:'#2277FF',
}
function editor(config:Project['config'],prompt='background',artwork?:Project['artwork']){
  const game:Project={id:'test',version:1,updated:0,plays:0,live:null,prompt:'',title:'Test',description:'',config,artwork}
  return renderToStaticMarkup(createElement(ArtStudio,{game,prompt,onClose:()=>{},onPreview:()=>{}}))
}

describe('Art Studio visibility before image generation',()=>{
  it('explains how to restore a hidden background before generating or reusing one',()=>{
    const config=creativeWorld({...rally,studio})
    const before=structuredClone(config)
    const html=editor(config,'fundal',{background:'saved-image'})
    expect(html).toContain('The custom sky hides this background.')
    expect(html).toContain('3D Studio → World lighting')
    expect(html).toContain('set Sky to #243451')
    expect(html).toContain('aria-describedby="art-visibility art-charge"')
    expect(html.indexOf('id="art-visibility"')).toBeLessThan(html.indexOf('data-testid="art-generate"'))
    expect(html).toContain('Regenerate')
    expect(html).toContain('Import your own background')
    expect(html).toContain('data-testid="art-library"')
    expect(html).toContain('data-testid="art-remove"')
    expect(config).toEqual(before)
  })
  it('includes both reset steps with a custom sky and world, without applying a sky warning to textures',()=>{
    const config=creativeWorld({...rally,studio,environments:[{id:'world',environment}]})
    expect(editor(config)).toContain('Also choose Environment → Reset to default.')
    const texture=editor(config,'texture')
    expect(texture).toContain('custom environment hides this texture')
    expect(texture).not.toContain('set Sky')
    expect(editor(creativeWorld({...rally,studio}),'texture')).not.toContain('art-visibility')
  })
  it('covers 3D campaigns and keeps map and maze texture guidance accurate',()=>{
    const campaign=moonlitAdventure()
    campaign.scene3d!.studio=studio
    expect(editor(campaign)).toContain('custom sky hides this background')
    const maps=creativeWorld({...blackout,environments:[{id:blackout.scenes[0].id,environment}]})
    expect(editor(maps,'texture')).toContain('affected maps')
    expect(editor({...mazeAdventure(),atmosphere:environment},'texture')).toContain('custom environment hides this texture')
  })
  it('keeps regular image generation unchanged for 2D and default skies',()=>{
    for(const config of [creativeWorld(orbit),creativeWorld(rally),creativeWorld({...rally,studio:defaultScene()}),moonlitAdventure()]){
      const html=editor(config)
      expect(html).not.toContain('art-visibility')
      expect(html).toContain('aria-describedby="art-charge"')
    }
  })
})
