import type { WorldSpec } from './rules'

export type ArtStyle = 'pixel' | 'smooth'
export const styleLabel = (style:ArtStyle='pixel') => style==='smooth' ? 'Smooth HD' : 'Pixel art'

// Keep the canonical shape of existing games when switching back to pixel art.
export function withStyle(config:WorldSpec,style:ArtStyle):WorldSpec {
  const {style:_, ...rest}=config
  return style==='smooth' ? {...rest,style} : rest
}
