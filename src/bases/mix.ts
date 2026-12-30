/** Set while reading a game whose lists were mixed by the browser or server that built it. */
export const mixing={byBrowser:false}
/**
 * Mixes a list. Every browser and the server must get the same order from the same numbers, and `sort` with a random
 * answer asks a different number of times in each of them. This asks in one fixed way: a run, then binary insertion.
 */
export function jumbled<T>(list:readonly T[],random:()=>number):T[]{
  const a=[...list],ask=()=>random()-.5
  if(mixing.byBrowser)return a.sort(ask)
  if(a.length<2)return a
  const down=ask()<0
  let run=2
  while(run<a.length&&ask()<0===down)run++
  if(down)a.splice(0,run,...a.slice(0,run).reverse())
  for(let k=run;k<a.length;k++){
    let low=0,high=k
    while(low<high){const mid=low+(high-low>>1);if(ask()<0)high=mid;else low=mid+1}
    a.splice(low,0,...a.splice(k,1))
  }
  return a
}
