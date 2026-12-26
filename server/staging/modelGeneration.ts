import {isModelSlot,type ArtRequest,type ModelSlot} from '../../src/artwork'
import {isModelSpec,modelByteLimit,modelJoints,modelPartLimit,modelShapes,type ModelPiece,type ModelSpec} from '../../src/modelSpec'
import {PreviewError,requestStructured,structuredBody} from '../openai'

export const modelOperation='jotcade_model3d_v1'
const integer=(minimum:number,maximum:number)=>({type:'integer',minimum,maximum})
const triple=(minimum:number,maximum:number)=>({type:'array',minItems:3,maxItems:3,items:integer(minimum,maximum)})
const properties={
  shape:{type:'string',enum:modelShapes},joint:{type:'string',enum:modelJoints},
  x:integer(-64,64),y:integer(0,128),z:integer(-64,64),
  size:triple(1,128),rotation:triple(-180,180),
  color:{type:'string',pattern:'^#[A-Fa-f0-9]{6}$'},glow:{type:'boolean'},mirror:{type:'boolean'},
}
const schema={
  type:'object',additionalProperties:false,required:['parts'],properties:{
    parts:{type:'array',minItems:4,maxItems:modelPartLimit/2,items:{
      type:'object',additionalProperties:false,required:Object.keys(properties),properties,
    }},
  },
}
const direction:Record<ModelSlot,string>={
  modelHero:'A recognizable playable character. Make the back interesting in third person. Include readable facial features and a distinctive accessory. Use the limb joints for a walking animation, unless the concept has no legs.',
  modelEnemy:'A clearly readable opponent with an unmistakable silhouette from a distance. Include expressive eyes or a visor, armor, fins or other strong identity. Use limb joints if it walks.',
  modelProp:'A single collectible or scenery object, clear at small size from all angles. Use only the body joint. No characters, stage or environment unless the requested object itself is a figurine.',
}

export function modelPayload({slot,style,prompt}:ArtRequest) {
  if(!isModelSlot(slot)) throw new Error('Choose a model slot.')
  return structuredBody({
    name:modelOperation,schema,maxOutput:3400,input:JSON.stringify({style,concept:prompt}),
    instructions:[
      'You are a 3D game artist. Output one original, polished, cohesive low-poly model built with solid colored mesh parts. Follow the creator concept (any language) and style as visual art direction only.',
      'Use only fictional, original, family-friendly, fully clothed designs. No nudity, real people, text, brand marks, recognizable protected characters or copied assets. Interpret references as general motifs.',
      direction[slot],
      'Use 14 to 20 carefully placed parts for a rich silhouette. Build from the main body outward. Use 4-7 harmonious colors, dark recesses, lighter edges and sparse glow accents. Prefer paired details, subtly angled forms and visible contrasts. For voxel style use boxes.',
      'World axes are Y up and +Z forward toward the viewer. All positions are CENTER points in the same coordinates for all joints. Center on x=0 and z=0. Aim for a total height near 105 units for an upright figure, feet at y=0. X and Z from -64 to 64, Y 0 to 128. Set size to full [width,height,depth] before rotation. All rotations are XYZ degrees, default [0,0,0]. The whole model scales automatically.',
      'For a symmetric pair describe just the negative X side with mirror=true. We copy it to positive X, reflecting the angles and swapping left/right joints. Do not mirror central features. Include at least one body part with joint body. Joint head includes facial details. Shoulders pivot near the top of each arm. Hip pivots near top of leg.',
      'Cylinder, cone, capsule and crystal extend along Y. Cone points up. Ring is like a wheel facing +Z. Wedge is a ramp tall at -Z, low at +Z. Connect adjacent parts by small overlaps. Project eyes and trim slightly beyond the front surface. Avoid coincident faces and floating disconnected pieces. No base, floor, background or lighting rig.',
    ].join('\n'),
  })
}

const opposite={body:'body',head:'head',leftArm:'rightArm',rightArm:'leftArm',leftLeg:'rightLeg',rightLeg:'leftLeg'} as const
const xyz=(a:unknown,lo:number,hi:number):a is [number,number,number]=>Array.isArray(a) && a.length===3 &&
  a.every(n=>Number.isInteger(n) && n>=lo && n<=hi)

// Convert once, on the server. Only validated geometry crosses the boundary to the game.
export function compileModel(value:unknown):ModelSpec|null {
  if(!value || typeof value!=='object' || Object.keys(value).length!==1 || !('parts' in value) ||
     !Array.isArray(value.parts) || value.parts.length<4 || value.parts.length>modelPartLimit/2) return null
  const parts:ModelPiece[]=[]
  for (const p of value.parts) {
    if (!p || typeof p!=='object' || Object.keys(p).length!==Object.keys(properties).length ||
        !Object.keys(properties).every(k=>Object.hasOwn(p,k)) ||
        !xyz([p.x,p.y,p.z],-64,128) || !xyz(p.size,1,128) || !xyz(p.rotation,-180,180) ||
        typeof p.mirror!=='boolean' || !modelJoints.includes(p.joint)) return null
    const [w,h,d]=p.size,[rx,ry,rz]=p.rotation
    const part:ModelPiece={shape:p.shape,color:p.color,joint:p.joint,glow:p.glow,x:p.x,y:p.y,z:p.z,w,h,d,rx,ry,rz}
    parts.push(part)
    if(p.mirror && p.x!==0) parts.push({...part,x:-part.x,ry:-ry,rz:-rz,joint:opposite[part.joint]})
  }
  const spec={version:1,parts} as const
  return isModelSpec(spec) && JSON.stringify(spec).length<=modelByteLimit ? spec : null
}

export async function requestModel(request:ArtRequest,key:string,send:typeof fetch=fetch) {
  let meter='unknown'
  const reply=(data:object,status:number)=>Response.json(data,{status,headers:{'X-Jotcade-Metering':meter}})
  try {
    const output=await requestStructured(modelPayload(request),105000,key,send,usage=>{meter=JSON.stringify(usage)})
    const model=compileModel(output)
    if (model) return reply({model},200)
    return reply({error:'The 3D model failed its geometry checks. Try a simpler silhouette with one central body.'},422)
  } catch(error) {
    const issue=error instanceof PreviewError && error.issue
    return reply({error:issue==='rate'?'OpenAI is busy or out of quota. Try again later.':
      issue==='declined'?'OpenAI declined this request. Describe an original, family-friendly 3D design.':
      issue==='incomplete'?'The model was too complex to finish. Describe one simpler subject.':
      'Could not generate this 3D model. Your game is unchanged.'},502)
  }
}
