import {describe,expect,it} from 'vitest'
import {rally,orbit} from './examples'
import {createFree,packFree} from './game'
import {actors,momentScene,pointAt,pointBrief,quickPaint,quickWords} from './pointing'
import {pinIn,saidIn} from '../../pin'
import {complexityOf} from '../../modelTiers'

const game=(base:typeof orbit,init:string,update:string,draw:string)=>({...base,
  scripts:[{id:'init',source:init},{id:'update',source:update+'if(i.pressA&&time>900)win();'},{id:'draw',source:draw}] as typeof base.scripts})
const patrol=game(orbit,
  "s.hero={x:480,y:300};s.guards=[{x:200,y:150,hp:3},{x:480,y:150,hp:3},{x:760,y:150,hp:3}];s.left=3;",
  "s.hero.x+=i.right*4;for(const g of s.guards)g.y+=2;",
  "clear('#10263a');rect(0,440,960,100,'#2f5d3a');for(const g of s.guards){circle(g.x,g.y,26,'#c94f4f');rect(g.x-10,g.y-44,20,18,'#ffcf9a')}circle(s.hero.x,s.hero.y,22,'#5ad1ff');text('Guards '+s.left,30,40,26,'#ffffff');")
const yard=game(rally,
  "s.car={x:0,z:4};s.crate={x:-2.4,z:0};",
  "s.car.z-=0.02;",
  "camera(0,6,11,0,0,0,55);box(0,-.2,0,16,.4,14,'#4d7a4f');box(s.crate.x,.8,s.crate.z,1.6,1.6,1.6,'#b8854a');sphere(s.car.x,.6,s.car.z,.6,'#ff5a5a');")
function after(project:typeof orbit,ticks:number){
  const sim=createFree(project)
  for(let i=0;i<ticks;i++)sim.step(packFree(0))
  return {scene:momentScene(project,sim.snapshot()),sim}
}

describe('Pointing at the running game',()=>{
  it('rebuilds exactly the picture on the screen and leaves the game alone',()=>{
    for(const project of [patrol,yard]){
      const {scene,sim}=after(project,45)
      expect(scene.frame).toEqual(sim.frame())
      expect(createFree(project).frame()).toEqual(momentScene(project).frame)
    }
  })
  it('finds one guard of the list where it is now, with all its parts',()=>{
    const {scene}=after(patrol,45)
    expect(pointAt(scene,{x:480,y:150})).toBeUndefined()
    const guard=pointAt(scene,{x:480,y:240})!
    expect(guard).toMatchObject({label:'guards',state:{path:'s.guards[1]',fields:{x:480,y:240,hp:3}},
      code:{file:'draw',text:"circle(g.x,g.y,26,'#c94f4f')"}})
    expect(guard.parts).toHaveLength(2)
    // The hat leads to the same guard.
    expect(pointAt(scene,{x:480,y:205})).toMatchObject({parts:guard.parts,state:guard.state,code:{text:"rect(g.x-10,g.y-44,20,18,'#ffcf9a')"}})
  })
  it('names an object after the function that draws it',()=>{
    const {scene}=after(game(orbit,"s.a=[100,400];","s.t=tick;",
      "function drawTallTree(x){rect(x,300,20,80,'#775533');circle(x+10,290,40,'#448855')}clear('#000000');for(const x of s.a)drawTallTree(x);"),2)
    const tree=pointAt(scene,{x:410,y:360})!
    expect(tree).toMatchObject({label:'tall tree',code:{text:'drawTallTree(x)'}})
    expect(tree.parts).toEqual([3,4])
    expect(tree.state).toBeUndefined()
  })
  it('keeps fixed scenery apart from what stands on it',()=>{
    const {scene}=after(yard,30)
    expect(pointAt(scene,{x:480,y:500})).toMatchObject({label:'box',parts:[1]})
    expect(pointAt(scene,{x:480,y:500})!.state).toBeUndefined()
    expect(pointAt(scene,{x:377,y:238})).toMatchObject({label:'crate',state:{path:'s.crate'}})
  })
  it('taps a label and an empty place',()=>{
    const {scene}=after(patrol,3)
    expect(pointAt(scene,{x:60,y:32})).toMatchObject({label:'Guards 3'})
    const place={x:850,y:60}
    expect(pointAt(scene,place)).toBeUndefined()
    expect(pointBrief(scene,undefined,place)).toContain('Pointed at the place “850, 60” after 0.1 s of play (screen x,y of 960×540)')
    const {scene:ground}=after(game(rally,'s.a=1;','s.t=tick;',"camera(0,6,11,0,0,0,55);box(-3,0,0,1,1,1,'#ff0000');"),1)
    expect(pointBrief(ground,undefined,{x:480,y:270})).toContain('“0, 0, 0”')
  })
  it('keeps the last letter of a fox and drops the one of a coordinate',()=>{
    const {scene}=after(game(orbit,'s.fox={x:200,y:200};s.enemy={x:500,y:200};s.heroX=800;s.heroY=200;','s.t=tick;',
      "clear('#000000');circle(s.fox.x,s.fox.y,20,'#ff8800');circle(s.enemy.x,s.enemy.y,20,'#ff0000');circle(s.heroX,s.heroY,20,'#00ff00');"),1)
    expect([200,500,800].map(x=>pointAt(scene,{x,y:200})?.label)).toEqual(['fox','enemy','hero'])
  })
  it('finds a row that has a single coordinate, and only when it is the one',()=>{
    const road=(rows:string)=>after(game(rally,'s.patches='+rows+';','s.t=tick;',
      "camera(0,6,11,0,0,0,55);for(let k=0;k<s.patches.length;k++){let p=s.patches[k];box(0,.3,p.z,2,.6,2,'#e8f6ff');}"),2).scene
    const middle={x:480,y:270}
    expect(pointAt(road('[{z:-6,got:false},{z:0,got:false},{z:4.5,got:false}]'),middle)).toMatchObject({label:'patches',state:{path:'s.patches[1]',fields:{z:0,got:false}}})
    // Two rows at the same place could be either one.
    expect(pointAt(road('[{z:0,got:false},{z:0.1,got:false}]'),middle)?.state).toBeUndefined()
  })
  it('skips speeds, targets and offsets and reads entities too',()=>{
    const snapshot={tick:0,score:0,seed:1,prior:0,rows:[{vx:1,vy:2,targetX:3,targetY:4,offsetX:1,offsetY:1,playerX:5,playerY:6,list:[1]},[[2]],{x:7,z:8,name:'a'}]}
    expect(actors(snapshot as never)).toEqual([
      {path:'s.playerX, s.playerY',fields:{},at:[5,6,0]},{path:'s.list[0]',fields:{x:7,z:8,name:'a'},at:[7,0,8]}])
    const world={...snapshot,hasWorld:true,rows:[{directory:[1],game:[2]},{},{x:1,y:2}]}
    expect(actors(world as never)).toEqual([{path:'s.x, s.y',fields:{},at:[1,2,0]}])
  })
  it('paints for free, on the moment and in every later picture',()=>{
    const {scene}=after(patrol,45),point={x:200,y:240}
    const {scene:next,shared}=quickPaint(scene,pointAt(scene,point)!,'#358bff')
    expect(shared).toBe(3)
    expect(next.frame.tick).toBe(45)
    expect(next.frame.commands.filter(c=>c.args.includes('#358bff'))).toHaveLength(3)
    expect(next.project.scripts.filter(s=>s.id!=='draw')).toEqual(patrol.scripts.filter(s=>s.id!=='draw'))
    expect(createFree(next.project).frame().commands.filter(c=>c.args.includes('#358bff'))).toHaveLength(3)
    // The object is still the same one after the change.
    expect(pointAt(next,point)).toMatchObject({parts:pointAt(scene,point)!.parts,state:{path:'s.guards[0]'}})
    const words=quickWords(scene,pointAt(scene,{x:480,y:300}),{x:480,y:300},'Fă-l galben')!
    expect(words.shared).toBe(0)
    expect(words.scene.frame.commands.filter(c=>c.args.includes('#fdda4e'))).toHaveLength(1)
    expect(quickWords(scene,pointAt(scene,point),point,'make it chase the player')).toBeUndefined()
    expect(quickWords(scene,undefined,{x:850,y:200},'adaugă un copac')!.scene.frame.commands.at(-1)).toMatchObject({op:'sprite'})
  })
  it('sends the words of the creator first and prices only those',()=>{
    const {scene}=after(patrol,45),point={x:200,y:240}
    const request='make it faster'+pointBrief(scene,pointAt(scene,point),point)
    expect(saidIn(request)).toBe('make it faster')
    expect(pinIn(request)).toBe('guards')
    expect(pinIn('make it faster')).toBeUndefined()
    expect(request).toContain('State s.guards[0] {"x":200,"y":240,"hp":3}.')
    expect(request.length).toBeLessThan(500)
    for(const size of [0,900,20000,60000])expect(complexityOf(request,size)).toBe(complexityOf('make it faster',size))
  })
})
