import {expect,it} from 'vitest'
import {isRecipe,makeRecipe,readLine,type Recipe} from './recipe'
import {ball,box,lathe,plate,ring,tube,triangles,type Shell} from './shapes'
import {buildFigure} from './build'
import {movesOf} from './moves'
import {figureData,recipeModel,recipeSpec} from './model'
import {isModelSpec} from '../modelSpec'

const volume=({at,tris}:Shell)=>{
  let sum=0
  for(let k=0;k<tris.length;k+=3){
    const [a,b,c]=tris.slice(k,k+3).map(i=>at.slice(i*3,i*3+3))
    sum+=a[0]*(b[1]*c[2]-b[2]*c[1])-a[1]*(b[0]*c[2]-b[2]*c[0])+a[2]*(b[0]*c[1]-b[1]*c[0])
  }
  return sum/6
}
/** Every edge has one neighbor, and the corners look outwards. */
function sound(shell:Shell,name:string){
  const place=(i:number)=>shell.at.slice(i*3,i*3+3).map(v=>Math.round(v*1000)).join(),edges=new Map<string,number>()
  let wrong=0
  for(let k=0;k<shell.tris.length;k+=3){
    const three=shell.tris.slice(k,k+3),[a,b,c]=three.map(i=>shell.at.slice(i*3,i*3+3))
    const e=b.map((v,i)=>v-a[i]),f=c.map((v,i)=>v-a[i]),n=[e[1]*f[2]-e[2]*f[1],e[2]*f[0]-e[0]*f[2],e[0]*f[1]-e[1]*f[0]]
    if(Math.hypot(...n)<1e-6)continue
    for(const i of three)if(n.reduce((sum,v,j)=>sum+v*shell.up[i*3+j],0)<-1e-4*Math.hypot(...n))wrong++
    for(let i=0;i<3;i++){
      const p=place(three[i]),q=place(three[(i+1)%3])
      if(p===q)continue
      edges.set(p+'>'+q,(edges.get(p+'>'+q)??0)+1)
    }
  }
  const open=[...edges].filter(([key,n])=>edges.get(key.split('>').reverse().join('>'))!==n).length
  expect([name,open,wrong/shell.tris.length<.02]).toEqual([name,0,true])
  expect(shell.up.every((v,i)=>i%3||Math.abs(Math.hypot(v,shell.up[i+1],shell.up[i+2])-1)<1e-3)).toBe(true)
}
it('makes closed shapes that look outwards',()=>{
  for(const detail of [1,.5]){
    const shapes:Record<string,Shell>={
      ball:ball([40,30,20],detail),box:box([40,30,20],4,detail),sharp:box([40,30,20],0,detail),round:box([20,20,20],10,detail),ring:ring([40,30,6],detail),
      cone:lathe([[0,-10],[10,-10],[0,10]],1,.6,detail),vase:lathe([[8,0],[14,10],[6,22],[9,30]],1,1,detail),
      limb:tube([[0,30,0,5,5],[2,15,3,4,6],[0,0,0,3,3]],detail),tail:tube([[0,30,-10,6,6],[0,36,-30,4,4],[0,60,-40,0,0]],detail),flat:tube([[0,0,0,0,0],[0,10,0,8,8]],detail),
      star:plate(Array.from({length:10},(_,i)=>[Math.sin(i*Math.PI/5)*(i%2?8:20),Math.cos(i*Math.PI/5)*(i%2?8:20)]),6,-1,false,detail),
      ear:plate([[0,0],[-8,20],[4,34],[12,16]],4,1,true,detail),clockwise:plate([[0,0],[0,10],[10,10],[10,0]],4,0,false,detail),
    }
    for(const [name,shell] of Object.entries(shapes)){sound(shell,name);expect(volume(shell),name).toBeGreaterThan(10)}
  }
  expect(Math.abs(volume(ball([40,30,20],1))/(Math.PI/6*24000)-1)).toBeLessThan(.12)
  expect(volume(box([40,30,20],0,1))/24000).toBeGreaterThan(.97)
  expect(triangles([[0,0],[10,0],[10,10],[5,3],[0,10]])).toHaveLength(9)
})
it('reads the lines that an AI writes',()=>{
  expect(readLine('ball head #f2a65a at 0,88,2 size 44,40,40')).toMatchObject({shape:'ball',bone:'head',color:0xf2a65a,at:[0,88,2],size:[44,40,40]})
  expect(readLine('Tube leg2 #222 path 9,30,0,5 9,16,1,4,6 9,2,0,5 mirror fade #ffffff')).toMatchObject({bone:'leg',pair:2,mirror:true,fade:0xffffff,path:[[9,30,0,5,5],[9,16,1,4,6],[9,2,0,5,5]]})
  expect(readLine('eyes head #3366cc at 8, 90, 10 size 9 style angry lid #aa3300')).toMatchObject({style:'angry',stick:'front',size:[9,9,9],lid:0xaa3300})
  expect(readLine('sphere frontleg #fff at 1,2,3 size 4')).toMatchObject({shape:'ball',bone:'leg',pair:1})
  for(const [line,text] of [['blob head #fff at 0,0,0 size 1','unknown shape'],['ball knee #fff at 0,0,0 size 1','body part'],['ball head red at 0,0,0 size 1','color'],
    ['tube tail #fff at 0,0,0','path'],['ball head #fff at 0,0 size 1','at x,y,z'],['ball head #fff at 0,0,0','size'],['ball head #fff at 0,0,0 size 4 onclick','unknown word']])expect(readLine(line)).toContain(text)
  const made=makeRecipe('  Fox\n<b>',['// body','ball body #f80 at 0,30,0 size 30','ball head #f80 at 0,60,0 size 20','nonsense'])
  expect(made.recipe).toEqual({figure:1,name:'Fox b',lines:['ball body #f80 at 0,30,0 size 30','ball head #f80 at 0,60,0 size 20']})
  expect(made.faults).toHaveLength(1)
  expect(makeRecipe('x',['ball','cube','ring','nothing']).recipe).toBeUndefined()
  expect(isRecipe(made.recipe)).toBe(true)
  for(const bad of [{...made.recipe!,extra:1},{...made.recipe!,lines:['<script>']},{...made.recipe!,name:''},{...made.recipe!,lines:[]},null,[]])expect(isRecipe(bad)).toBe(false)
})
export const fox:Recipe={figure:1,name:'Fox',lines:[
  'tube body #e8762c path 0,40,-24,12,12 0,42,0,14,15 0,46,20,12,14',
  'ball body #fff3e0 at 0,36,24 size 18,20,14',
  'ball head #e8762c at 0,66,30 size 32,28,28',
  'tube head #fff3e0 path 0,60,38,8,7 0,58,54,3.5,3.5',
  'ball head #2a1a14 at 0,60,58 size 5,4,4',
  'plate head #e8762c at 9,76,28 outline -7,0 0,18 7,-2 depth 5 turn 0,0,-12 mirror',
  'eyes head #4a2a12 at 7,68,44 size 7,9,4',
  'tube front #4a2a1c path 8,38,18,5 8,20,18,4 8,3,19,4.5 mirror',
  'tube back #4a2a1c path 8,38,-18,6 8,20,-20,4 8,3,-18,4.5 mirror',
  'tube tail #e8762c path 0,44,-30,5 0,54,-48,9 0,70,-58,8 0,84,-56,1 fade #ffffff',
]}
it('builds a fox that stands, looks to the front and has the right limbs',()=>{
  const figure=buildFigure(fox)
  expect(figure.faults).toEqual([])
  expect(figure.joints.filter(j=>!j.lower).map(j=>j.kind+j.pair+(j.side||'')).sort()).toEqual(['body0','head0','leg1-1','leg11','leg2-1','leg21','tail0'])
  expect(figure.joints.filter(j=>j.lower)).toHaveLength(4)
  for(const leg of figure.joints.filter(j=>j.kind==='leg'&&!j.lower)){expect(leg.pivot[1]).toBeGreaterThan(30);expect(Math.sign(leg.pivot[0])).toBe(leg.side);expect(leg.end[1]).toBeLessThan(6)}
  const data=recipeModel(fox),low=Math.min(...data.position.filter((_,i)=>i%3===1)),high=Math.max(...data.position.filter((_,i)=>i%3===1))
  expect(low).toBeCloseTo(-.5,3);expect(high).toBeGreaterThan(.2)
  expect(data.near.length/3).toBeLessThan(7000);expect(data.far.length).toBeLessThan(data.near.length*.5)
  expect([...data.clips.keys()]).toEqual(['idle','walk','run','jump','attack','cast','block','hit','die','cheer'])
  expect(data.poses.length).toBe([...data.clips.values()].reduce((n,c)=>n+c.frames,0)*data.bones*12)
  // The nose is at the front, which is -Z in a game.
  const nose=data.position.reduce((best,_,i)=>i%3===2&&data.position[i]<data.position[best]?i:best,2)
  expect(data.position[nose-1]).toBeGreaterThan(-.1)
  expect(recipeModel(fox)).toBe(data)
})
/** Where a corner is in one frame of a move. */
function posed(data:ReturnType<typeof figureData>,name:string,share:number){
  const clip=data.clips.get(name)!,row=(clip.start+Math.round(share*(clip.frames-1)))*data.bones*12,out=new Float64Array(data.corners*3),{position:p,pull,poses}=data
  for(let i=0;i<data.corners*3;i+=3)for(let k=0;k<2;k++){
    const w=k?1-pull[i+2]/255:pull[i+2]/255
    for(let r=0;r<3;r++){const m=row+pull[i+k]*12+r*4;out[i+r]+=w*(poses[m]*p[i]+poses[m+1]*p[i+1]+poses[m+2]*p[i+2]+poses[m+3])}
  }
  return out
}
const child:Recipe={figure:1,name:'Child',lines:[
  'tube body #3a7bd5 path 0,34,0,10,8 0,56,0,12,8','ball head #f2c9a0 at 0,78,0 size 34','eyes head #223344 at 7,80,14 size 6 style dot','smile head #aa3344 at 0,71,14 size 12,4,2',
  'tube arm #f2c9a0 path 12,56,0,4 34,58,0,3.5 mirror','box arm #888888 at 38,66,0 size 3,26,3','tube leg #333355 path 6,34,0,5 6,18,0,4.5 6,3,1,5 mirror']}
it('moves every kind of figure without tearing it apart',()=>{
  const list:Record<string,Recipe>={fox,child,
    bird:{figure:1,name:'Bird',lines:['ball body #44aaff at 0,40,0 size 26,24,34','ball head #44aaff at 0,58,14 size 20','plate wing #2288dd at 12,46,0 outline 0,-8 34,-2 30,10 0,8 depth 3 turn 90,0,0 mirror','eyes head #222222 at 5,60,22 size 5 style dot']},
    slime:{figure:1,name:'Slime',lines:['lathe body #66dd66 at 0,0,0 rings 26,0 28,12 20,30 0,40','eyes body #226622 at 8,20,26 size 9']},
    spider:{figure:1,name:'Spider',lines:['ball body #332244 at 0,26,0 size 40,26,44',...[1,2,3,4].map(k=>'tube leg'+k+' #221133 path 14,26,'+(30-k*12)+',3 34,40,'+(34-k*14)+',2.5 46,2,'+(36-k*15)+',2 mirror')]}}
  for(const [name,recipe] of Object.entries(list)){
    const data=recipeModel(recipe),rest=posed(data,'idle',0)
    expect(data.bones,name).toBeGreaterThan(0)
    for(const clip of data.clips.keys())for(const share of [0,.3,.5,.8,1]){
      const now=posed(data,clip,share)
      expect(now.every(Number.isFinite),name+clip).toBe(true)
      expect(now.reduce((m,v)=>Math.max(m,Math.abs(v)),0),name+' '+clip).toBeLessThan(1.6)
      if(['idle','walk','run','block'].includes(clip))expect(now.reduce((m,v,i)=>i%3===1?Math.min(m,v):m,9),name+' '+clip+' stays above the ground').toBeGreaterThan(-.62)
      // Neighbors stay neighbors.
      let widest=0
      for(let k=0;k<data.near.length;k+=3)for(const [a,b] of [[0,1],[1,2]]){
        const i=data.near[k+a]*3,j=data.near[k+b]*3,apart=(at:Float64Array)=>Math.hypot(at[i]-at[j],at[i+1]-at[j+1],at[i+2]-at[j+2]),was=apart(rest),is=apart(now)
        widest=Math.max(widest,is-was)
      }
      expect(widest,name+' '+clip+' '+share).toBeLessThan(clip==='die'?.3:.2)
    }
    // A loop ends where it began.
    for(const clip of data.clips.values())if(clip.loop){
      const a=posed(data,clip.name,0),b=posed(data,clip.name,1)
      expect(a.reduce((m,v,i)=>Math.max(m,Math.abs(v-b[i])),0),name+clip.name).toBeLessThan(1e-3)
    }
  }
  expect(movesOf(buildFigure({figure:1,name:'Chest',lines:['box body #885522 at 0,15,0 size 40,30,26','box body #ffcc33 at 0,16,14 size 6,8,3']}))).toEqual([])
  const car=recipeModel({figure:1,name:'Car',lines:['box body #dd3333 at 0,16,0 size 34,16,70 round 5','ring wheel #222222 at 18,9,22 size 18,18,7 turn 0,90,0 mirror','ring wheel #222222 at 18,9,-22 size 18,18,7 turn 0,90,0 mirror']})
  expect([...car.clips.keys()]).toEqual(['idle','run']);expect(car.bones).toBe(5)
})
it('puts loose and floating parts where they belong',()=>{
  const figure=buildFigure({figure:1,name:'Snowman',lines:['ball body #ffffff at 0,20,0 size 40','ball head #ffffff at 0,66,0 size 28','eyes head #000000 at 5,70,60 size 4 style dot','cone head #ff8800 at 0,64,40 size 5,14,5 turn 90,0,0 stick front','ring body #ffdd55 at 0,120,0 size 20,20,3 turn 90,0,0 loose']})
  expect(figure.faults).toEqual(['1 loose part was moved onto the figure.'])
  const {low,high}=figure.box
  expect(high[1]).toBeGreaterThan(110);expect(high[2]).toBeLessThan(32);expect(low[1]).toBeCloseTo(0,1)
  // The head came down onto the body.
  const head=figure.near.pull.flatMap((v,i)=>i%3===0&&figure.joints[v].kind==='head'?[figure.near.at[i/3*3+1]]:[])
  expect(Math.min(...head)).toBeLessThan(42)
})
it('gives the rest of the site a model with six joints',()=>{
  for(const recipe of [fox,child]){
    const spec=recipeSpec(recipe)!
    expect(isModelSpec(spec)).toBe(true)
    expect(new Set(spec.parts.map(p=>p.joint))).toEqual(new Set(['body','head','leftArm','rightArm','leftLeg','rightLeg']))
    expect(spec.parts.reduce((n,p)=>n+p.vertices!.length,0)).toBeGreaterThan(9000)
  }
})
it('holds a broom that is longer than the arm, and keeps raised arms up',()=>{
  const recipe=(...lines:string[])=>makeRecipe('Test',lines).recipe!
  const witch=buildFigure(recipe('tube body #6b3a8c path 0,8,0,16 0,28,0,12 0,48,0,9','ball head #efc29a at 0,61,0 size 30,29,28','tube head #e5b08a path 0,61,13,3 0,56,26,2.6 0,52,30,1.4',
    'eyes head #3f8a4a at 6,65,14 size 6,7,3','smile head #8a2a3a at 0,52,13 style open size 11,6,2','tube arm #6b3a8c path -8,46,0,4.5 -17,40,0,3.8 -23,37,7,4.2',
    'tube arm #8a5a30 path -25,75,9,1.7 -24,45,10,1.6 -25,18,9,1.7','ball arm #d9a441 at -25,11,9 size 14,16,12','tube arm #6b3a8c path 8,46,0,4.5 16,39,1,3.8 19,30,4,4.2'))
  const right=witch.joints.findIndex(j=>j.kind==='arm'&&j.side<0&&!j.lower),lower=witch.joints.findIndex(j=>j.lower&&j.parent===right)
  expect(witch.joints[right].pivot).toEqual([-8,46,0])
  expect(witch.joints[right].end).toEqual([-23,37,7])
  // Every corner of the broom follows the hand, so its stick stays straight.
  const broom=[...Array(witch.near.at.length/3).keys()].filter(i=>witch.near.at[i*3]<-20&&(witch.near.at[i*3+1]>52||witch.near.at[i*3+1]<24))
  expect(broom.length).toBeGreaterThan(20)
  expect(broom.every(i=>witch.near.pull[i*3+1]===lower&&witch.near.pull[i*3+2]===0)).toBe(true)
  // The mouth is on the face, not on the tip of the nose.
  const red=[...Array(witch.near.at.length/3).keys()].filter(i=>{const [r,g,b]=witch.near.paint.slice(i*3,i*3+3);return r>70&&g<r*.45&&b<r*.6&&witch.near.at[i*3+1]<58})
  expect(red.length).toBeGreaterThan(8)
  expect(Math.max(...red.map(i=>witch.near.at[i*3+2]))).toBeLessThan(19)
  const monster=buildFigure(recipe('ball body #5cb560 at 0,48,0 size 52,68,40','eyes body #262626 at 13,67,14 size 12','tube arm #2f6e36 path 23,52,0,2.2 35,59,0,2 40,68,1,1.9 mirror','tube leg #2f6e36 path 10,20,0,2.6 12,11,0,2.4 12,2,0,2.5 mirror'))
  const arm=monster.joints.find(j=>j.kind==='arm'&&!j.lower)!
  for(const move of movesOf(monster))if(!move.falls)for(const t of [0,.25,.5,.75])expect(Math.abs(move.pose(arm,t)?.turn?.[2]??0),move.name).toBeLessThan(.5)
})
