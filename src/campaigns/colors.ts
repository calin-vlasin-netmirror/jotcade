const channel=(v:number)=>{const s=v/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4}
export function luminance(hex:string){
  const n=parseInt(hex.slice(1),16)
  return .2126*channel(n>>16)+.7152*channel(n>>8&255)+.0722*channel(n&255)
}
/** Black or white, whichever is easier to read on this colour. */
export const readableOn=(hex:string)=>(luminance(hex)+.05)/.0533>1.05/(luminance(hex)+.05)?'#11120a':'#ffffff'
