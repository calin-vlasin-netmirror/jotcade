import type {CreativeProject} from '../../creative/types'
import type {Dial} from '../../creative/free/tuning'
import {changePuzzle,readPuzzle,type PuzzleSpec} from './index'

// Numbers of a puzzle that anyone can change with the Balance sliders, without
// an AI request. The boards stay solvable, because the base deals them.
const levelNames=['easy','normal','hard'] as const
type Key='rounds'|'level'|'time'|'tries'|'moves'|'points'
const names:Record<Key,string>={rounds:'Rounds',level:'Difficulty (1 easy, 3 hard)',time:'Time per round',tries:'Extra tries',moves:'Moves per round',points:'Points'}
const range=(key:Key):[number,number,string]=>key==='rounds'?[1,12,'']:key==='level'?[1,3,'']:key==='time'?[25,400,'%']:key==='tries'?[-2,6,'']:key==='moves'?[50,400,'%']:[10,500,'%']
const offered=(spec:PuzzleSpec,key:Key)=>key==='time'?spec.limit==='time':key==='moves'?spec.limit==='moves':key==='tries'?spec.limit==='mistakes':true
const read=(spec:PuzzleSpec,key:Key)=>key==='rounds'?spec.rounds:key==='level'?levelNames.indexOf(spec.level)+1:spec.tune[key]
const write=(spec:PuzzleSpec,key:Key,value:number):PuzzleSpec=>key==='rounds'?{...spec,rounds:value}:key==='level'?{...spec,level:levelNames[value-1]}:
  {...spec,tune:{...spec.tune,[key]:value}}
const keys=(spec:PuzzleSpec)=>(Object.keys(names) as Key[]).filter(key=>offered(spec,key))

export function puzzleDials(project:CreativeProject):Dial[]|undefined{
  const spec=readPuzzle(project)
  return spec&&keys(spec).map(key=>{
    const [min,max,unit]=range(key)
    return {key,label:names[key],value:read(spec,key),min,max,step:1,unit}
  })
}
export function applyPuzzleDials(project:CreativeProject,edits:ReadonlyMap<string,number>):CreativeProject{
  const before=readPuzzle(project)
  if(!before)throw Error('The available settings changed. Reopen the balance panel.')
  let spec=before
  for(const [name,value] of edits){
    const key=keys(before).find(id=>id===name)
    if(!key)throw Error('The available settings changed. Reopen the balance panel.')
    const [min,max]=range(key)
    if(!Number.isInteger(value)||value<min||value>max)throw Error(names[key]+' must be between '+min+' and '+max+' in steps of 1.')
    spec=write(spec,key,value)
  }
  if(JSON.stringify(spec)===JSON.stringify(before))throw Error('Change a setting before previewing.')
  return changePuzzle(project,spec)
}
