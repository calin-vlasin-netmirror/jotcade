import {describe,expect,test} from 'vitest'
import {allBaseGames} from '../../server/staging/baseGames.fixture'
import {testProgram} from '../creative/free/game'
import {tryMaps} from '../creative/mapCheck'
import {checkProject} from '../creative/project'
import type {CreativeProject} from '../creative/types'
import {heavy,mapTable,stillMap,type AnySpec,type MapTable} from './desk'
import {crowded,idOf,intakeMaps,itemsOf,withoutMap,type Item,type Shelf} from './place'

const games=allBaseGames().map(([name,text]):[string,CreativeProject]=>[name,JSON.parse(text)])
const withMaps=games.filter(([,project])=>mapTable(project)),game=(name:string)=>withMaps.find(one=>one[0]===name)![1]
/** The same numbers on every computer, so that a failure can be tried again. */
const dice=(seed:number)=>()=>(seed=seed*16807%2147483647)/2147483647
const files=(project:CreativeProject)=>project.scripts.map(file=>file.source).join('\n')
function first({desk,spec}:MapTable,on:number,fits:(item:Item)=>unknown=()=>true){return desk.sheet(spec,on).items.find(fits)}
/** Some changes on one map, as a person would make them. The refused ones have to say why. */
function busy({desk,spec}:MapTable,rnd:()=>number,count:number){
  const names=desk.names(spec)
  for(let n=0;n<count;n++){
    const on=Math.floor(rnd()*names.length),sheet=desk.sheet(spec,on),kinds=desk.choices(spec,on),item=sheet.items[Math.floor(rnd()*sheet.items.length)],what=item?rnd():.6
    const x=sheet.x0+rnd()*(sheet.x1-sheet.x0),y=sheet.y0+rnd()*(sheet.y1-sheet.y0)
    const done=what<.45?desk.move(spec,on,item.id,item.x+(rnd()-.5)*8,item.y+(rnd()-.5)*5):what<.8?desk.add(spec,on,kinds[Math.floor(rnd()*kinds.length)].kind,x,y):what<.9?desk.copy(spec,on,item.id,x,y):desk.remove(spec,on,item.id)
    if(typeof done==='string'){expect(done).toMatch(/^[A-Z].*\.$/);continue}
    spec=done.spec
    if(done.id)expect(desk.sheet(spec,on).items.map(one=>one.id)).toContain(done.id)
  }
  return spec
}

test('every kind of game with a place to look at has its own desk',()=>{
  expect([...new Set(withMaps.map(([,project])=>mapTable(project)!.base))].sort()).toEqual(['action','aim','build','platform','race','story'])
  expect(games.filter(([name])=>name.startsWith('puzzle')).every(([,project])=>!mapTable(project))).toBe(true)
  const own=structuredClone(game('race 0 2d'));own.scripts.find(file=>file.id==='update')!.source+='\ns.extra=1;'
  expect([mapTable(own),mapTable(undefined)]).toEqual([undefined,undefined])
})
describe.each(withMaps)('%s',(_name,project)=>{
  const table=mapTable(project)!,{desk,spec,change}=table,names=desk.names(spec)
  test('looking at the maps changes nothing',()=>{
    expect(spec.maps).toBeUndefined()
    expect(files(change(project,spec))).toBe(files(project))
    names.forEach((name,on)=>{
      const {items,x0,x1,y0,y1,step}=desk.sheet(spec,on)
      expect(name).toMatch(/\S/)
      expect(new Set(items.map(item=>item.id)).size).toBe(items.length)
      for(const {x,y,box:[l,t,r,b],label} of items){
        expect([x,y,l,t,r,b].every(Number.isFinite)&&r>l&&b>t&&label.trim().length>0).toBe(true)
        expect(x>=x0-40&&x<=x1+40&&y>=y0-40&&y<=y1+40).toBe(true)
      }
      expect(x1>x0&&y1>y0&&step>0).toBe(true)
      expect(new Set(desk.choices(spec,on).map(one=>one.kind)).size).toBe(desk.choices(spec,on).length)
    })
  })
  test('the picture is the one of the game, and a finger finds what it shows',()=>{
    names.forEach((_,on)=>{
      const still=stillMap(project,table,spec,on)
      for(const {x,y} of desk.sheet(spec,on).items.slice(0,3)){
        const {frame,lens}=still.frame(x,y),[u,v]=lens.see(x,y),[a,b]=lens.find(u,v)
        expect(Math.hypot(a-x,b-y)).toBeLessThan(.02)
        expect(lens.scale(x,y)).toBeGreaterThan(0)
        expect(frame.commands.length).toBeGreaterThan(5)
      }
    })
  })
  test('changes by hand stay, and the game still runs',()=>{
    for(const seed of [5,71]){
      const after=busy(table,dice(seed),40),made=change(project,after),again=mapTable(made)
      expect(JSON.stringify(again?.spec.maps)).toBe(JSON.stringify(after.maps))
      expect(checkProject(made)).toEqual([])
      expect(()=>testProgram(made)).not.toThrow()
      // A new title keeps the map, and everything stands where it stood.
      const named=change(made,{...again!.spec,title:spec.title+' 2'}),there=mapTable(named)!
      expect(JSON.stringify(there.spec.maps)).toBe(JSON.stringify(after.maps))
      after.maps?.forEach(({on})=>expect(desk.sheet(there.spec,on)).toEqual(desk.sheet(again!.spec,on)))
      // Starting over on every map gives the first game back.
      expect(files(change(made,names.reduce((s,_,on)=>withoutMap(s,on),after)))).toBe(files(project))
    }
  },30_000)
})
test('a map that does not fit the game any more is left out quietly',()=>{
  for(const [name,project] of withMaps.filter(([name])=>name.endsWith('2d'))){
    const {desk,spec,change}=mapTable(project)!,moved=desk.names(spec).flatMap((_,on)=>desk.sheet(spec,on).items.flatMap(item=>{const done=desk.move(spec,on,item.id,item.x+1,item.y);return typeof done==='string'||!done.spec.maps?[]:[done.spec.maps[0]]}))[0]
    if(!moved)continue
    const lists=Object.keys(moved).filter(key=>Array.isArray(moved[key])&&(moved[key] as unknown[]).length)
    for(const maps of [[{...moved,on:99}],[{...moved,on:-1}],[{on:0}],[{...moved,[lists[0]]:[[null,'x',{}]]}],[{...moved,[lists[0]]:'many'}],[{...moved,[lists[0]]:Array(5000).fill((moved[lists[0]] as unknown[])[0])}],[null],'maps',{on:0}]){
      let made:CreativeProject|undefined
      try{made=change(project,{...spec,maps} as unknown as AnySpec)}catch(err){expect((err as Error).message,name).toMatch(/map|level needs/i);continue}
      expect(()=>testProgram(made!),name).not.toThrow()
    }
  }
},60_000)
test('on another kind of map the game lays things out again, and other changes keep them',()=>{
  const moved=(name:string,on=0)=>{const table=mapTable(game(name))!,{desk,spec}=table;for(const item of desk.sheet(spec,on).items){const done=desk.move(spec,on,item.id,item.x+1,item.y);if(typeof done!=='string'&&done.spec.maps)return {...table,spec:done.spec as AnySpec&Record<string,any>}}throw Error('nothing moved')}
  const after=(name:string,change:(spec:Record<string,any>)=>object)=>{const table=moved(name);return mapTable(table.change(game(name),{...table.spec,...change(table.spec)}))!.spec.maps}
  const other=(list:string[],now:string)=>list.find(item=>item!==now)
  expect(after('race 0 2d',({track})=>({track:{...track,shape:other(['oval','bean','eight'],track.shape)}}))).toBeUndefined()
  expect(after('build 0 2d',({level})=>({level:other(['easy','hard'],level)}))).toHaveLength(1)
  expect(after('platform 0 2d',({level})=>({level:other(['easy','hard'],level)}))).toHaveLength(1)
  // A wider road pushes the scenery aside.
  const {desk,spec,change}=moved('race 0 2d'),wide=mapTable(change(game('race 0 2d'),{...spec,track:{...spec.track,width:other(['wide','narrow'],spec.track.width)}} as AnySpec))!
  expect(wide.spec.maps).toHaveLength(1)
  expect(desk.sheet(wide.spec,0).items.length).toBe(desk.sheet(spec,0).items.length)
})
describe('the desks know what a game needs',()=>{
  const ask=(name:string,on:number,fits:(item:Item)=>unknown)=>{const table=mapTable(game(name))!;return {table,item:first(table,on,fits)!}}
  test('a platform takes along what stands on it',()=>{
    const {table:{desk,spec},item:ground}=ask('platform 0 2d',0,item=>item.kind==='block'),{items}=desk.sheet(spec,0)
    const on=items.filter(item=>item.kind!=='block'&&Math.abs(item.y-ground.y)<.01&&item.x>ground.x&&item.x<ground.x+ground.box[2]),done=desk.move(spec,0,ground.id,ground.x,ground.y-1)
    if(typeof done==='string')throw Error(done)
    const after=desk.sheet(done.spec,0).items
    for(const item of on)expect(after.find(one=>one.id===item.id)!.y).toBeCloseTo(item.y+after.find(one=>one.id===ground.id)!.y-ground.y,2)
  })
  test('the exit and the start stay',()=>{
    for(const kind of ['door','start']){
      const {table:{desk,spec},item}=ask('platform 0 2d',0,item=>item.kind===kind)
      expect(item.fixed).toBe(true)
      expect(typeof desk.remove(spec,0,item.id)).toBe('string')
    }
  })
  test('nobody in a story is shut in',()=>{
    const table=mapTable(game('story 0 2d'))!,{desk}=table
    let {spec}=table,refused=''
    // Trees all around one person.
    const person=desk.sheet(spec,0).items.find(item=>item.kind.startsWith('person'))!
    for(let ring=1;ring<4&&!refused;ring++)for(let k=0;k<40&&!refused;k++){
      const a=k*.1571,done=desk.add(spec,0,desk.choices(spec,0).find(one=>one.kind.startsWith('prop'))!.kind,person.x+Math.cos(a)*ring,person.y+Math.sin(a)*ring)
      if(typeof done!=='string')spec=done.spec
      else if(done.startsWith('This would close'))refused=done
    }
    expect(refused).toMatch(/^This would close the way to .+\.$/)
    expect(desk.flaw!(spec,0)).toBeUndefined()
  })
  test('golf says when the hole is closed off',()=>{
    const table=mapTable(game('aim 6 2d'))!,{desk,spec}=table,[ball,hole]=['ball:0','marks:0'].map(id=>desk.sheet(spec,0).items.find(item=>item.id===id)!)
    const done=desk.move(spec,0,hole.id,hole.x,hole.y+.1) as {spec:AnySpec},map=done.spec.maps![0]
    expect(desk.flaw!(done.spec,0)).toBeUndefined()
    // A wall across the whole field.
    const shut={...done.spec,maps:[{...map,walls:[...map.walls as [],[0,(ball.x+hole.x)/2,ball.y,.2,20,0,0,0,0]]}]} as AnySpec
    expect(desk.flaw!(shut,0)).toBe('Walls or water close the way from the start to the hole.')
  })
})
test('one place does not take more than can be drawn',()=>{
  const shelf:Shelf={key:'decor',most:99,at:row=>[+row[1],+row[2]],put:(row,x,y)=>[row[0],x,y],box:()=>[-1,-1,1,1],kind:()=>'tree'},rows=Array.from({length:12},(_,k)=>['tree',k%4,0]),map={on:0,of:'field',decor:rows}
  expect(itemsOf([shelf],map,()=>'Tree')).toHaveLength(12)
  expect(crowded([shelf],map,'decor',-1,[0,0],10,12)).toBe(true)
  expect(crowded([shelf],map,'decor',-1,[0,0],10,13)).toBe(false)
  expect(crowded([shelf],map,'decor',-1,[40,0],10,12)).toBe(false)
  // One that is already there may still be moved a little, but it does not count twice.
  expect(crowded([shelf],map,'decor',0,[1,1],10,11)).toBe(false)
  expect(idOf('decor',3)).toMatch(/3/)
  expect(intakeMaps(undefined,1,()=>map)).toEqual({})
})
test('a change that no game could carry is refused before it is used',()=>{
  const project=game('platform 5 2d'),table=mapTable(project)!,{desk}=table
  expect(heavy(project,table,table.spec,0,first(table,0)!.id)).toBeUndefined()
  const done=desk.move(table.spec,0,first(table,0,item=>item.kind==='prize')!.id,30,0) as {spec:AnySpec}
  const map=done.spec.maps![0],many={...done.spec,maps:[{...map,decor:Array.from({length:4000},(_,k)=>(map.decor as unknown[][])[k%(map.decor as unknown[]).length])}]} as AnySpec
  expect(heavy(project,table,many,0)).toMatch(/Take something away first/)
})
describe('the test player',()=>{
  test('finishes a changed game and says how long it took',()=>{
    const project=game('platform 1 2d'),table=mapTable(project)!,prize=first(table,0,item=>item.kind==='prize')!,done=table.desk.move(table.spec,0,prize.id,prize.x+1,prize.y) as {spec:AnySpec}
    expect(tryMaps(table.change(project,done.spec),table.base,project)).toMatchObject({won:true,seconds:expect.any(Number)})
  },30_000)
  test('says when the game could not be finished before either',()=>{
    const project=game('race 2 2d')
    expect(tryMaps(project,'race',project)).toMatchObject({won:false,before:true})
  },60_000)
})
