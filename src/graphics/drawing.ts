/** A canvas that nobody sees. A worker has no page, so it gets the kind made for it. */
export type Drawing=HTMLCanvasElement
export function drawing(width:number,height:number):Drawing{
  if(typeof document==='undefined')return new OffscreenCanvas(width,height) as unknown as Drawing
  const canvas=document.createElement('canvas')
  canvas.width=width;canvas.height=height
  return canvas
}
