import {describe,expect,test} from 'vitest'
import {strToU8,zipSync} from 'fflate'
import {eligible,standalone,packData} from './export'
import {creativeWorld} from '../creative/project'
import {pearlbound} from '../creative/free/pearlbound'
import {lighthouse} from '../creative/free/lighthouse'
import type {Game} from '../catalog'
import {readFileSync} from 'node:fs'
import {modelFile} from '../models3d/library'

const title='Șarpe mărgăritar 🔮 </script><svg>'
const sample=(p=pearlbound):Game=>({
  title,description:'hidden',slug:'my-original',creator:'test-creator',
  config:creativeWorld({...p,memory:'Private instructions'}),
  release:{number:17,engine:2,schema:1,compatibility:'token',gameId:'test-id'}
})
const marker='__JOTCADE_PROJECT_BASE64__'
const template=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'"><script id="game" type="application/octet-stream">${marker}</script>`
const get=(text=template)=>async()=>new Response(new Uint8Array(zipSync({'player.html':strToU8(text)})))
const decode=(s:string)=>JSON.parse(Buffer.from(s,'base64').toString('utf8'))

describe('single file release',()=>{
  test('keeps the keyboard setting of the creator',()=>{
    const keyboard={dash:'KeyK'} as unknown as typeof pearlbound.keyboard
    expect(decode(packData({...pearlbound,keyboard}))).toMatchObject({keyboard})
    expect(decode(packData({...pearlbound,keyboard:undefined}))).not.toHaveProperty('keyboard')
  })
  for(const game of [pearlbound,lighthouse])test('builds '+game.title+' from a release and preserves attribution as inert data',async()=>{
    const project=sample(game)
    project.origin={slug:'r',owner:'test-remix',release:8}
    const before=structuredClone(project)
    const html=await standalone(project,get())
    const data=html.match(/stream">([a-z0-9+/=]+)<\/script>/i)?.[1]
    expect(html).toEqual(template.replace(marker,data!))
    const stored=decode(data!)
    expect(stored).toMatchObject({title,format:game.format,memory:'',scripts:game.scripts,attribution:'Remixed from @test-remix / r v8'})
    expect(JSON.stringify(stored)).not.toMatch(/test-id|test-creator|Private instructions/)
    expect(project).toEqual(before)
  })
  test('carries the models that the game draws, with their credits',async()=>{
    const project=structuredClone(lighthouse)
    project.scripts[2].source+="\nmodel('well',0,1,0,2,'#ffffff')"
    const seen:string[]=[]
    const load:typeof fetch=async path=>{
      seen.push(String(path))
      return String(path).startsWith('/models/')?new Response(new Uint8Array(readFileSync('public'+path))):get()()
    }
    const html=await standalone(sample(project),load)
    const stored=decode(html.match(/stream">([a-z0-9+/=]+)<\/script>/i)![1])
    expect(Object.keys(stored.models)).toEqual(['well'])
    expect(Buffer.from(stored.models.well,'base64')).toEqual(readFileSync('public'+modelFile('well')))
    expect(stored.modelCredits).toContain('CC0')
    expect(seen.filter(path=>path.startsWith('/models/'))).toHaveLength(1)
    await expect(standalone(sample(project),async path=>String(path).startsWith('/models/')?new Response(null,{status:404}):get()())).rejects.toThrow(/well/)
  })
  test('blocks games requiring online services, third party assets or a different engine before loading any template',async()=>{
    for(const change of [{release:undefined},{shopEnabled:true},{premiumEdition:1},{preview:true},
      {artwork:{background:'abc'}},{slug:'../../x'},{config:{kind:'world',arena:{}}}]){
      const game={...sample(),...change} as Game
      expect(eligible(game)).toBe(false)
      await expect(standalone(game,get())).rejects.toThrow(/ZIP player/)
    }
    const paired=structuredClone(lighthouse)
    paired.scripts[1].source+='\nif(i.customDuo)return;'
    expect(eligible(sample(paired))).toBe(false)
  })
  test('missing or duplicated substitution point fails closed',async()=>{
    for(const s of [template+marker,template.replace(marker,''),template.replace('default-src','junk')]){
      await expect(standalone(sample(),get(s))).rejects.toThrow(/unavailable/)
    }
  })
  test('only project gameplay fields are transported, including in script descriptors',()=>{
    const p=structuredClone(pearlbound)
    Object.assign(p.scripts[0],{chat:'secret!'})
    const data=packData({...p,memory:'secret!'})
    expect(JSON.stringify(decode(data))).not.toContain('secret!')
  })
})
