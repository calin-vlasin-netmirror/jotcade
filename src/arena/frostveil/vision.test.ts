import {describe,it,expect,vi} from 'vitest'
import {draftFrost} from './spec'
import {drawVision,traceSight} from './vision'
import {canSee,fellTree,VISION} from '../world'
import type {Point} from '../types'

function recordingBrush(){
  const polygon:Point[]=[],origins:Point[]=[]
  const vertex=(x:number,y:number)=>polygon.push({x,y})
  const brush={
    canvas:{width:300,height:240},
    save(){},restore(){},scale(){},fillRect(){},beginPath(){},fill(){},
    moveTo:vertex,lineTo:vertex,closePath(){},
    translate(x:number,y:number){origins.push({x,y})},
    createRadialGradient(){return {addColorStop(){}}},
  } as unknown as CanvasRenderingContext2D
  function contains(x:number,y:number){
    let inside=false
    for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
      const a=polygon[i],b=polygon[j]
      if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside
    }
    return inside
  }
  return {brush,origins,contains}
}

describe('Frostveil sight mask',()=>{
  it('matches the visibility test on both sides of a tree and updates when it falls',()=>{
    const s=draftFrost('vaeli',1,19),me=s.units[0]
    Object.assign(me,{x:456,y:412})
    const tree=s.terrain.find(t=>t.x===511&&t.y===412)!
    for(const cut of [false,true]){
      if(cut)fellTree(s,tree)
      const {brush,contains}=recordingBrush()
      traceSight(brush,s,me)
      for(const p of [{x:486,y:412},{x:566,y:412},{x:566,y:455},{x:638,y:412}]){
        expect(contains(p.x,p.y)).toBe(canSee(s,0,p))
      }
      expect(contains(566,412)).toBe(cut)
    }
  })
  it('clips the full feather to each living observer and restores it before the next one',()=>{
    const s=draftFrost('vaeli',1,19)
    s.units=s.units.slice(0,2)
    const clips:object[]=[],ops:string[]=[]
    const {brush}=recordingBrush()
    class Path {moveTo(){} lineTo(){} closePath(){} arc(){}}
    vi.stubGlobal('Path2D',Path)
    try{
      Object.assign(brush,{
        save(){ops.push('save')},restore(){ops.push('restore')},
        clip(p:Path){clips.push(p);ops.push('clip')},
        fillRect(x:number,y:number,w:number,h:number){
          if(x<0){expect([x,y,w,h]).toEqual([-VISION,-VISION,2*VISION,2*VISION]);ops.push('paint')}
        },
      })
      drawVision(brush,s,()=>[400,300],1,.8)
      expect(ops).toEqual(['save','save','clip','paint','restore','save','clip','paint','restore','restore'])
      expect(clips[0]).not.toBe(clips[1])
    }finally{vi.unstubAllGlobals()}
  })
  it('projects only living allies in the viewport to the reduced mask',()=>{
    const s=draftFrost('vaeli',1,19),[a,b,c]=s.units
    s.units=[a,b,c,s.units[5]]
    b.hp=0
    const {brush,origins}=recordingBrush()
    drawVision(brush,s,p=>p===c?[3000,4000]:[500,400],2,.8)
    expect(origins).toEqual([{x:100,y:80}])
    origins.length=0
    drawVision(brush,s,p=>p===s.units[3]?[230,400]:[500,400],2,.8,1)
    expect(origins).toEqual([{x:46,y:80}])
  })
})
