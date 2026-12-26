import {Mesh,type CanvasTexture,type ShaderMaterial} from 'three'
import {expect,test,vi} from 'vitest'
import {backdropKinds,type DrawCommand} from './api'
import {panorama,panoramaCommand} from './panorama'
import {paintPanorama} from './panoramaArt'
import {makeScene} from './scene'

// Browser painting is checked with the real renderer in creative-panorama-check.
vi.mock('./panoramaArt',()=>({paintPanorama:vi.fn(()=>({width:1920,height:1280}))}))

test('only an explicit supported backdrop after the last authored background selects a panorama',()=>{
  const art={op:'backdrop',args:['reef']}
  const model={op:'model',args:['gem',0,1,0,2,'red']}
  for(const op of ['clear','gradient','sky']){
    const background={op,args:['#222','#eee']}
    expect(panoramaCommand([background,art,model])).toBe('reef')
    expect(panoramaCommand([art,background,model])).toBeUndefined()
  }
  expect(panoramaCommand([model])).toBeUndefined()
  expect(panoramaCommand([{op:'backdrop',args:['toString']}])).toBeUndefined()
})

test('one background plane, one texture per preset and clean lights after sharing a camera',()=>{
  const scene=makeScene(true,true),{camera,lights}=scene
  try{
    const before=camera.children.length
    const original=()=>[lights.ambient.color.getHex(),lights.ambient.groundColor.getHex(),
      lights.key.color.getHex(),lights.rim.color.getHex(),lights.rim.intensity]
    const initial=original()
    const sky=panorama(scene,true)
    expect(camera.children).toHaveLength(before+1)
    const plane=camera.children[before] as Mesh
    const material=plane.material as ShaderMaterial
    expect(material.depthWrite).toBe(false)
    expect(plane.castShadow).toBe(false)
    expect(plane.renderOrder).toBeLessThan(0)
    let releases=0
    const release=()=>releases++
    plane.geometry.addEventListener('dispose',release)
    material.addEventListener('dispose',release)
    const text:DrawCommand={op:'text',args:['Find the gem',20,60,24,'white']}
    for(const kind of backdropKinds){
      sky.show(kind,[text])
      expect(plane.visible).toBe(true)
      expect(material.uniforms.labels.value.x).toBeGreaterThan(0)
      expect(original()).not.toEqual(initial)
      const texture:CanvasTexture=material.uniforms.art.value
      texture.addEventListener('dispose',release)
      const version=texture.version
      const shift=material.uniforms.parallax.value.x
      camera.position.x+=10
      sky.show(kind,[])
      expect(material.uniforms.parallax.value.x).not.toBe(shift)
      expect(material.uniforms.art.value).toBe(texture)
      expect(material.uniforms.labels.value.x).toBeLessThan(0)
      expect(texture.version).toBe(version)
    }
    sky.hide()
    expect(original()).toEqual(initial)
    expect(plane.visible).toBe(false)
    sky.show('reef',[],false)
    expect(original()).toEqual(initial)
    expect(paintPanorama).toHaveBeenCalledTimes(backdropKinds.length)
    expect(paintPanorama).toHaveBeenCalledWith('reef',true)
    sky.dispose()
    expect(camera.children).toHaveLength(before)
    expect(releases).toBe(backdropKinds.length+2)
  }finally{
    scene.dispose()
  }
})
