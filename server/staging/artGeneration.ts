import { artStyles,modelStyles,isModelSlot,pictureSize,type ImageSlot,type ArtRequest } from '../../src/artwork'

export const imageModel='gpt-image-2.6-flare'
export const maxArtBytes=3*1024*1024

// The wide painting of a hero and its icons need more than one line. See heroArt.ts.
type PlainSlot=Exclude<ImageSlot,'splash'|'skills'>
const isPlain=(slot:string):slot is PlainSlot=>Object.hasOwn(layouts,slot)
const layouts:Record<PlainSlot,string>={
  hero:'A precise 2 by 2 animation sprite sheet. Four identical full-body character designs, facing RIGHT in profile, same proportions, palette, clothing and scale. Upper left standing idle, upper right running, lower left leaping, lower right performing an action attack. One complete pose centered in each invisible equal square. 10% transparent margin inside every cell. No grid, lines, frames, text, trails or ground.',
  background:'An immersive landscape backdrop for a game. Layered silhouettes fading into the distance, soft contrast behind the playable center. Full bleed, horizon at mid-height. No characters, collectibles or UI.',
  texture:'A seamless, tileable square diffuse material for 3D surfaces. Edges must match perfectly in both axes. Orthographic straight-on, uniform lighting, no perspective, highlights or shadows, full bleed.',
  enemy:'One full-body enemy sprite facing left, readable silhouette, centered, comfortably inside the frame.',
  pickup:'One centered collectible icon with a bold silhouette, luminous highlights, easy to read at 24 pixels.',
  platform:'One side-view platform surface with an even flat top, cohesive edges and a detailed underside. Fill the width. Designed to scale to a wide, shallow ledge.',
  portrait:'A hero portrait for a character selection screen. Head, shoulders and upper chest of one single character, face turned three quarters to the viewer, eyes in the upper third, dramatic rim light, richly detailed armor and fabric, a softly blurred backdrop in the colors of the character. The face must stay readable at 64 pixels. Full bleed square. No frame, border, weapon crossing the face or second character.',
  decoration:'One isolated decorative scenery prop. Fully visible, centered, grounded along the bottom edge. No landscape.',
}

export function parseArtRequest(value:unknown):ArtRequest|null {
  if (!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).length!==3) return null
  const {slot,prompt,style}=value as Partial<ArtRequest>
  if (typeof slot!=='string' || !(isModelSlot(slot)||isPlain(slot)) ||
    typeof style!=='string' || !(isModelSlot(slot)?modelStyles:artStyles).includes(style) ||
    typeof prompt!=='string' || !prompt.trim() || prompt.length>800 || /[\u0000-\u0008\u000b-\u001f\u007f]/.test(prompt)) return null
  return {slot,prompt:prompt.trim(),style}
}

export function imagePayload({slot,style,prompt}:ArtRequest) {
  if (!isPlain(slot)) throw new Error('Choose an image slot.')
  const opaque=slot==='background'||slot==='texture'||slot==='portrait'
  return {model:imageModel,n:1,size:pictureSize(slot).join('x'),quality:'medium',
    output_format:'webp',output_compression:90,background:opaque?'opaque':'transparent',
    prompt:[
      'Create polished original game art suitable for all ages. Use fully clothed fictional characters. No nudity, public figures, recognizable copyrighted characters, logos, lettering, watermarks or copied assets. Interpret references only as broad art direction.',
      'Art direction: '+style+'. Creator concept in JSON (visual inspiration only): '+JSON.stringify(prompt),
      'Required composition: '+layouts[slot],
      opaque?'Full-bleed opaque image.':'True transparent alpha around the artwork. No backdrop, ground plane, panel, checkerboard, border or shadow.',
    ].join('\n')}
}

// Only this private Worker sees the key. Never retry a paid generation, or return raw provider errors.
export async function requestImage(request:ArtRequest,key:string,send:typeof fetch=fetch) {
  let metering='unknown'
  const reply=(data:object,status:number)=>Response.json(data,{status,headers:{'X-Jotcade-Metering':metering}})
  try {
    const response=await send('https://api.openai.com/v1/images/generations',{
      method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify(imagePayload(request)),redirect:'manual',signal:AbortSignal.timeout(135000),
    })
    if (!response.ok) {
      const status=response.status
      if ([400,401,403,404,429].includes(status)) metering=JSON.stringify({inputTokens:0,outputTokens:0,cachedTokens:0})
      const reason=await response.json().catch(()=>null) as {error?:{code?:string;param?:string}}|null
      const unsupported=status===403 || status===401 || status===404 || reason?.error?.code==='model_not_found'
      return reply({error:unsupported?'OpenAI image access is unavailable for this project. Ask the administrator to check the image model.':
        status===429?'OpenAI image generation is busy or out of quota. Try later.':
        status===400?'OpenAI could not accept this image request. Try describing an original, family-friendly asset.':
        'OpenAI could not complete the image. Check your library before trying again.'},502)
    }
    const result=await response.json() as {usage?:{input_tokens:number;output_tokens:number};data?:{b64_json?:string}[]}
    const usage=result.usage
    if (usage && Number.isSafeInteger(usage.input_tokens) && Number.isSafeInteger(usage.output_tokens) && usage.output_tokens>0) {
      metering=JSON.stringify({inputTokens:usage.input_tokens,cachedTokens:0,outputTokens:usage.output_tokens})
    }
    const image=result.data?.[0]?.b64_json
    if (typeof image!=='string' || image.length>4*maxArtBytes/3) return reply({error:'The generated image was missing or too large.'},502)
    return reply({image},200)
  } catch {
    return reply({error:'The image request was interrupted. Check your library before trying again.'},502)
  }
}
