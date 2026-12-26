export const standard={volume:100,sensitivity:100,invert:false,contrast:false,lefty:false}
export type FpsOptions=typeof standard
export const optionKey='jotcade.fps.settings'
export function readOptions():FpsOptions{
  try{
    const o=JSON.parse(localStorage.getItem(optionKey)||'{}')
    const check=(n:number,min:number,max:number)=>Number.isInteger(n)&&n>=min&&n<=max?n:100
    return {volume:check(o.volume,0,100),sensitivity:check(o.sensitivity,25,250),
      invert:o.invert===true,contrast:o.contrast===true,lefty:o.lefty===true}
  }catch{return standard}
}
