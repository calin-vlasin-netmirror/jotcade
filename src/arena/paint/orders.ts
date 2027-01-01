import type {ArtAsset} from '../../artwork'

// What the browser sends when the heroes of a lane battle get painted, and what
// comes back. What makes a good painting is known only to the server.
export const paintLooks=[
  {id:'painted',name:'Painted fantasy'},
  {id:'anime',name:'Anime'},
  {id:'storybook',name:'Storybook'},
  {id:'dark',name:'Dark fantasy'},
  {id:'comic',name:'Comic book'},
  {id:'neon',name:'Neon sci-fi'},
] as const
export type PaintLook=typeof paintLooks[number]['id']
export const lookName=(id:PaintLook)=>paintLooks.find(l=>l.id===id)!.name

export const paintLimits={brief:900,wish:200,icon:120,heroes:10,name:40,facts:320,spell:80,world:600,other:300} as const

/** At most so many letters, and never half of an emoji at the end. */
export const short=(text:string,max:number)=>text.slice(0,max).replace(/[\uD800-\uDBFF]$/,'')

/** One wide painting of a hero, or the row of four icons of its abilities. */
export type PaintOrder={slot:'splash'|'skills';look:PaintLook;hero:string;game?:string
  /** Main and accent color of the hero. */
  colors:[string,string]
  /** Who the painter sees. Only for the painting. */
  brief?:string
  /** What each icon shows, in the order of the keys. Only for the icons. */
  icons?:string[]
  /** One line from the creator. */
  wish?:string
  /** A painting whose brushwork the new one follows. */
  like?:string
  /** The painting to change. Everything that the wish leaves out stays. */
  base?:string}

export type CastHero={id:string;name:string;facts:string;spells:string[]
  /** What the creator wants this hero to look like. */
  wish?:string}
/** Titles, stories and notes for the painter, for up to ten heroes at once. */
export type CastOrder={slot:'cast';look:PaintLook;language:string;title:string;world:string;heroes:CastHero[]
  wish?:string
  /** The first words of the notes about heroes that have theirs already. New ones must look different. */
  others?:string[]}
export type CastCard={id:string;title:string;story:string;brief:string;icons:string[]}

/** Middle of the face from the left and from the top, and the height of the whole head, in percent of the painting. */
export type Face=[number,number,number]
/** Where the composition puts the head when nobody looked. */
export const usualFace:Face=[31,28,36]
export const validFace=(v:unknown):v is Face=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isInteger(n)&&n>=0&&n<=100)&&v[2]>=8

/** A picture that was made for one hero. */
export type HeroAsset=ArtAsset&{hero?:string;game?:string;face?:Face;parent?:string}
/** Where the face is in a painting. A long beard was measured as part of the head, so only the upper part of a tall one counts. */
export function faceIn(asset?:HeroAsset):Face{
  if(!asset?.face)return usualFace
  const [x,middle,height]=asset.face
  return height>34?[x,Math.round(middle-height/2)+17,34]:asset.face
}

/** The face is cut out in the browser and stored next to its painting, with its place, free of charge. */
export type FaceCut={slot:'portrait';from:string;face:Face;image:string}
