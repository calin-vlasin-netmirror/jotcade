import type { Sprite } from './rules'

export type CoinArt = { palette:string[]; rows:string[] }

// Data only. The model and the editor share the same small, bounded format.
export function validCoinArt(value:unknown):value is CoinArt {
  if(!value || typeof value!=='object' || Array.isArray(value) ||
    Object.keys(value).length!==2 || !Object.hasOwn(value,'palette') || !Object.hasOwn(value,'rows'))return false
  const {palette,rows}=value as CoinArt
  if(!Array.isArray(palette) || palette.length!==3 || !Array.isArray(rows) || rows.length!==12)return false
  for(const color of palette)if(typeof color!=='string' || !/^#[0-9a-f]{6}$/i.test(color))return false
  let pixels=0
  for(const row of rows){
    if(typeof row!=='string' || !/^[.123]{12}$/.test(row))return false
    for(const cell of row)if(cell!=='.')pixels++
  }
  return pixels>=8
}

// Round adjacent boundaries together so fractional scale factors leave no seams.
export function paintCoin(ctx:CanvasRenderingContext2D,art:CoinArt,x:number,y:number,size:number){
  ctx.save()
  const edge=(i:number)=>Math.round((i-6)*size/12)
  art.rows.forEach((row,j)=>{
    for(let i=0;i<12;i++){
      if(row[i]==='.')continue
      ctx.fillStyle=art.palette[Number(row[i])-1]
      ctx.fillRect(x+edge(i),y+edge(j),edge(i+1)-edge(i),edge(j+1)-edge(j))
    }
  })
  ctx.restore()
}

// Build one reusable tile for a renderer, including for smooth games.
export function coinPainter(art?:CoinArt){
  if(!art)return
  const tile=document.createElement('canvas')
  tile.width=tile.height=12
  paintCoin(tile.getContext('2d')!,art,6,6,12)
  return (ctx:CanvasRenderingContext2D,{x,y,w,h}:Sprite)=>{
    ctx.save()
    ctx.imageSmoothingEnabled=false
    ctx.drawImage(tile,Math.round(x-w/2),Math.round(y-h/2),w,h)
    ctx.restore()
  }
}
