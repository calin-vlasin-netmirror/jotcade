import { validCoinArt, type CoinArt } from '../src/game2d/coinArt'
import type { WorldSpec } from '../src/game2d/rules'
import { requestedChange } from './artDirection'
import { PreviewError, type ChatHistory } from './openai'

export const coinInstructions=[
  'Design original collectible artwork in the coinArt field. Keep its gameplay as coins.',
  'Use three contrasting #RRGGBB palette colors in order (outline, main, highlight), 12 rows of exactly 12 cells, . transparent and 1 2 3 as palette indexes. Center the silhouette and use at least 8 visible cells.',
  'Draw the requested shape with intentional highlights and shading. For a reset to standard coins return null.',
].join(' ')
export const coinSchema={anyOf:[{
  type:'object',additionalProperties:false,required:['palette','rows'],
  properties:{
    palette:{type:'array',minItems:3,maxItems:3,items:{type:'string',pattern:'^#[A-Fa-f0-9]{6}$'}},
    rows:{type:'array',minItems:12,maxItems:12,items:{type:'string',pattern:'^[.123]{12}$'}},
  },
},{type:'null'}]}

export function wantsCoinDesign(prompt:string,history?:ChatHistory) {
  const text=requestedChange(prompt,history)
  return /\b(?:coins?|collectibles?|moned\w*|banut\w*|colectabil\w*)\b/.test(text) &&
    /\b(?:redesign|draw|look like|appearance|reskin|shaped|in loc de|in forma|aspect\w*|deseneaz\w*|redeseneaz\w*|arate ca|grafica|cristal\w*|diamant\w*|crystals?|gems?|diamonds?|custom art|pixel art|coin art|standard coins|monedele standard|sprite\w*|textur\w*|schimba culoarea|recolo\w*)\b/.test(text)
}

export function readCoinDesign(value:unknown):CoinArt|undefined {
  if(value===null)return
  if(!validCoinArt(value))throw new PreviewError(422,'Try a simpler collectible design.','rules')
  return value
}
export function withCoinDesign(spec:WorldSpec,art:CoinArt|undefined) {
  const next={...spec}
  if(art)next.coinArt=art
  else delete next.coinArt
  return next
}
