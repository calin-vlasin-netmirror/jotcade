// Small colour sums on [red, green, blue] from 0 to 1.
export type Rgb=[number,number,number]
export const rgb=(hex:string):Rgb=>{const v=parseInt(hex.slice(1,7),16)||0;return [(v>>16)/255,(v>>8&255)/255,(v&255)/255]}
export const hex=(c:Rgb)=>'#'+c.map(v=>Math.round(Math.max(0,Math.min(1,v))*255).toString(16).padStart(2,'0')).join('')
export const mix=(a:Rgb,b:Rgb,t:number):Rgb=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]
export const bright=(c:Rgb)=>c[0]*.2126+c[1]*.7152+c[2]*.0722
/** Hue in degrees, then saturation and lightness. */
export function tone([r,g,b]:Rgb){
  const top=Math.max(r,g,b),low=Math.min(r,g,b),d=top-low,light=(top+low)/2
  const hue=d<.001?0:top===r?(g-b)/d:top===g?(b-r)/d+2:(r-g)/d+4
  return {hue:(hue*60+360)%360,rich:d<.001?0:d/(1-Math.abs(2*light-1)),light}
}
