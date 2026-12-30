import {blend} from '../common'
import {flatDecor} from '../kit'
import {ownMap} from '../place'
import {randomFrom} from '../puzzle/content'
import type {BuildSpec,Shape} from './types'

// The field has 15 columns and 9 rows. A way is a list of corners. Steps between
// corners are straight. Every map can be mirrored, so two games with the same
// shape still differ.
export const cols=15,lines=9
type Point=[number,number]
const ways:Record<Shape,Point[][][]>={
  bend:[[[[-1,2],[10,2],[10,6],[3,6],[3,8]]],[[[-1,1],[4,1],[4,7],[11,7],[11,3],[14,3]]],[[[-1,6],[6,6],[6,2],[12,2],[12,7]]]],
  snake:[[[[-1,1],[12,1],[12,4],[2,4],[2,7],[13,7]]],[[[1,-1],[1,7],[5,7],[5,1],[9,1],[9,7],[13,7],[13,2]]]],
  spiral:[[[[-1,1],[13,1],[13,7],[2,7],[2,3],[10,3],[10,5],[6,5]]],[[[14,-1],[14,8],[1,8],[1,1],[11,1],[11,6],[4,6],[4,4],[8,4]]]],
  zigzag:[[[[-1,1],[3,1],[3,3],[6,3],[6,5],[9,5],[9,7],[13,7]]],[[[-1,7],[2,7],[2,2],[5,2],[5,6],[8,6],[8,2],[11,2],[11,6],[13,6]]]],
  fork:[[[[-1,1],[5,1],[5,4],[13,4]],[[-1,7],[5,7],[5,4],[13,4]]],[[[-1,1],[9,1],[9,4],[13,4]],[[-1,7],[9,7],[9,4],[13,4]],[[-1,4],[9,4],[13,4]]]],
  cross:[[[[-1,2],[12,2],[12,6]],[[4,9],[4,0],[8,0],[8,6],[12,6]]],[[[-1,6],[10,6],[10,1],[13,1]],[[3,-1],[3,3],[13,3],[13,1]]]],
  twin:[[[[-1,1],[3,1],[3,6],[7,6],[7,4]],[[15,7],[11,7],[11,2],[7,2],[7,4]]],[[[-1,4],[2,4],[2,7],[7,7],[7,4]],[[15,4],[12,4],[12,1],[7,1],[7,4]]]],
  open:[[[[-1,1],[13,7]],[[-1,7],[13,7]]],[[[-1,4],[13,4]]]],
  none:[[]],
}
/** One step for each field, from outside the map to the core. */
function walk(corners:Point[]){
  const steps:Point[]=[corners[0]]
  for(const [x,y] of corners.slice(1)){
    let [c,r]=steps[steps.length-1]
    while(c!==x||r!==y){c+=Math.sign(x-c);if(c===x||corners.length>2)r+=Math.sign(y-r);steps.push([c,r])}
  }
  return steps
}
export type Decor={k:string;x:number;y:number;z:number;c:string}
export type Layout={ways:number[][];cells:number[];core:number;gates:number[];decor:Decor[]}
const middleOf=(k:number)=>[k%cols+.5,Math.floor(k/cols)+.5]
export const diceOf=(spec:BuildSpec)=>spec.title+spec.map.shape+spec.goal
/** cells: 0 free, 1 way, 2 blocked by scenery, 3 rich ground, 4 core. */
export function layout(spec:BuildSpec):Layout{
  const random=randomFrom(ownMap(spec,0)?.named??diceOf(spec)),dice=(n:number)=>Math.floor(random()*n)
  const {shape}=spec.map,variants=ways[shape],flipX=random()<.5,flipY=random()<.5
  const flip=([c,r]:Point):Point=>[flipX?cols-1-c:c,flipY?lines-1-r:r]
  const chosen=variants[dice(variants.length)].map(corners=>walk(corners.map(flip)))
  const cells=Array<number>(cols*lines).fill(0),inside=([c,r]:Point)=>c>=0&&r>=0&&c<cols&&r<lines
  const center:Point=[7,4],end=chosen.length?chosen[0][chosen[0].length-1]:center,core=end[1]*cols+end[0]
  if(shape!=='open')for(const steps of chosen)for(const point of steps)if(inside(point))cells[point[1]*cols+point[0]]=1
  cells[core]=4
  const gates=chosen.map(steps=>{const [c,r]=steps.find(inside)!;return r*cols+c})
  if(shape==='open')for(const gate of gates)cells[gate]=1
  const around=(k:number,far=1)=>{const c=k%cols,r=Math.floor(k/cols),list:number[]=[]
    for(let y=r-far;y<=r+far;y++)for(let x=c-far;x<=c+far;x++)if(x>=0&&y>=0&&x<cols&&y<lines&&(x!==c||y!==r))list.push(y*cols+x)
    return list}
  // Rich ground lies in small groups. Scenery never closes a gap beside the way.
  const own=ownMap(spec,0),plan={ways:chosen.map(steps=>steps.flat()),cells,core,gates}
  if(own){
    // What a person changed by hand stands in place of what follows here.
    for(const [x,y] of own.rich)cells[Math.floor(+y)*cols+Math.floor(+x)]=3
    for(const d of own.decor)cells[Math.floor(+d[2])*cols+Math.floor(+d[1])]=2
    return {...plan,decor:own.decor.map(([k,x,y,z,c])=>({k:String(k),x:+x,y:+y,z:+z,c:String(c)}))}
  }
  const makers=spec.buildings.some(({role})=>role==='maker')
  for(let group=0,tries=0;makers&&group<4&&tries<200;tries++){
    const k=dice(cells.length)
    if(cells[k]||around(k).some(q=>cells[q]===3||cells[q]===4))continue
    group++;cells[k]=3
    for(const q of around(k))if(!cells[q]&&random()<.36)cells[q]=3
  }
  const want=shape==='open'?7:shape==='none'?12:9
  for(let n=0,tries=0;n<want&&tries<300;tries++){
    const k=dice(cells.length)
    if(cells[k]||around(k).some(q=>cells[q]===2||cells[q]===4)||shape!=='none'&&shape!=='open'&&around(k).filter(q=>cells[q]===1).length>1)continue
    cells[k]=2;n++
  }
  const {map,look,view}=spec,flat=view==='2d'
  return {...plan,decor:cells.flatMap((cell,k)=>cell===2?[k]:[]).map((k,n)=>({k:flat?flatDecor(map.decor[n%2]):map.decor[n%2],x:middleOf(k)[0],y:middleOf(k)[1],z:40+n*7%14,c:blend(map.pattern,n%3?look.good:look.accent,.25+n%4*.1)}))}
}
