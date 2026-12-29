import {describe,expect,it,vi} from 'vitest'
import {band,maxMusicVoices} from './band'
import {composer,genreOf,genres,type GenreId} from './score'

const game=(title:string,objective='',draw='',format:'2d'|'3d'='2d')=>({title,objective,format,scripts:[{id:'draw',source:draw}]})
describe('music written for one game',()=>{
  it('finds the genre in the words of the game, in English and Romanian',()=>{
    const cases:[string,GenreId][]=[['The Haunted Crypt','horror'],['Kart Cup','race'],['Nava spațială','space'],['Cărarea Cuvintelor','puzzle'],
      ['The Midnight Detective','mystery'],['Insula Piraților','sea'],['Ferma veselă','village'],['Castelul de gheață','fantasy'],['Ninja Dawn','battle'],['Jungle Hero','adventure']]
    for(const [title,genre] of cases)expect([title,genreOf(game(title))]).toEqual([title,genre])
    expect(genreOf(game('Blip','Collect ten coins'))).toBe('arcade')
    expect(genreOf(game('Blip','Win the race'))).toBe('race')
    expect(genreOf(game('Blip','',"backdrop('orbit');"))).toBe('space')
    expect(genreOf(game('Blip','','','3d'))).toBe('adventure')
  })
  it('gives two games of one genre their own tune and the same game the same tune',()=>{
    const tune=(title:string)=>JSON.stringify(Array.from({length:64},(_,i)=>composer('space',title).notes(i,{style:'drive',intensity:.6}).filter(n=>n.voice==='lead')))
    expect(tune('Mars Run')).toBe(tune(' mars run '))
    const tunes=new Set(['Mars Run','Moon Base','Star Mail','Orbit','Comet','Red Dust'].map(tune))
    expect(tunes.size).toBe(6)
  })
  it('keeps every note audible, in range and within the voices of a phone',()=>{
    for(const id of Object.keys(genres) as GenreId[])for(const style of ['calm','drive','battle'] as const)for(const intensity of [0,.4,1]){
      const score=composer(id,'Test '+id)
      let sounded=0,loudest=0
      for(let step=0;step<128;step++){
        const notes=score.notes(step,{style,intensity},step%9)
        sounded+=notes.length
        expect(notes.length).toBeLessThanOrEqual(12)
        for(const n of notes){
          expect(n.frequency).toBeGreaterThan(n.voice==='bass'?28:40)
          expect(n.frequency).toBeLessThan(7100)
          expect(n.gain).toBeGreaterThan(0)
          expect(n.length).toBeLessThanOrEqual(8)
        }
        loudest=Math.max(loudest,notes.reduce((a,n)=>a+n.gain,0))
      }
      expect(sounded).toBeGreaterThan(60)
      expect(loudest).toBeLessThan(.62)
    }
  })
  it('plays denser music when the game gets more intense',()=>{
    const score=composer('battle','Siege')
    const count=(style:'calm'|'drive'|'battle',intensity:number)=>Array.from({length:64},(_,i)=>score.notes(i,{style,intensity}).length).reduce((a,b)=>a+b)
    expect(count('calm',.2)).toBeLessThan(count('drive',.6))
    expect(count('drive',.6)).toBeLessThan(count('battle',.9))
    expect(score.period('calm')).toBeGreaterThan(score.period('battle'))
  })
  it('drops notes over the limit and works without filters, noise or a compressor',()=>{
    const start=vi.fn(),ended:(()=>void)[]=[]
    const param={value:0,setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){}}
    const context={currentTime:0,destination:{},createGain:()=>({gain:param,connect(){},disconnect(){}}),
      createOscillator(){const o={frequency:param,connect(){},disconnect(){},start,stop(){},onended:undefined as undefined|(()=>void)};ended.push(()=>o.onended?.());return o}} as unknown as AudioContext
    const player=band(context),score=composer('arcade','Blip')
    for(let i=0;i<16;i++)player.play(score,score.notes(i,{style:'battle',intensity:1}),0,.2,1)
    expect(start).toHaveBeenCalledTimes(maxMusicVoices)
    for(const end of ended)end()
    player.play(score,score.notes(0,{style:'battle',intensity:1}),0,.2,1)
    expect(start.mock.calls.length).toBeGreaterThan(maxMusicVoices)
    player.play(score,score.notes(0,{style:'battle',intensity:1}),0,.2,0)
    player.close()
  })
})
