import {strFromU8,strToU8,unzipSync} from 'fflate'
import {worldGame,type Game} from '../catalog'
import {hasCustomDuo} from '../creative/duo/custom'
import type {CreativeProject} from '../creative/types'
import {sceneModels} from '../creative/free/dressing'
import {modelCredits,modelFiles} from '../models3d/travel'

export function eligible(game:Game){
  if(!game.release||!Number.isSafeInteger(game.release.number)||game.release.number<1||
    !/^[a-z0-9-]{1,64}$/.test(game.slug)||game.preview||game.premiumEdition!==undefined||
    game.shopEnabled||Object.values(game.artwork??{}).some(Boolean))return false
  if(!worldGame(game.config)||game.config.arena||game.config.npcChat)return false
  const p=game.config.creative
  return !!p&&(p.format==='2d'||p.format==='3d')&&p.version===1&&!p.scenes.length&&
    !p.studio?.nodes.some(node=>node.license||node.materialLicense)&&!hasCustomDuo(p)
}

// Never put the API response, a draft, chat messages, account details, or a
// JavaScript program in the template. Only the interpreter reads project data.
export function packData(project:CreativeProject,title=project.title,origin?:Game['origin'],models?:Record<string,Uint8Array>){
  const {version,format,objective,scripts,audio,environments,studio,keyboard}=project
  // Without the keyboard setting the file would bring back keys the creator turned off.
  const data={version,format,title,objective,audio,environments,studio,keyboard,
    scripts:scripts.map(({id,source})=>({id,source})),scenes:[],memory:'',
    ...(origin?{attribution:'Remixed from @'+origin.owner+' / '+origin.slug+' v'+origin.release}:{})}
  const bytes=strToU8(JSON.stringify(data))
  if(bytes.length>1024*1024)throw Error('This release is too large for one file. Choose the ZIP instead.')
  if(!models||!Object.keys(models).length)return text64(bytes)
  const packed=Object.fromEntries(Object.entries(models).map(([kind,file])=>[kind,text64(file)]))
  return text64(strToU8(JSON.stringify({...data,models:packed,modelCredits:modelCredits(Object.keys(models))})))
}
function text64(bytes:Uint8Array){
  let binary=''
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(binary)
}

const marker='__JOTCADE_PROJECT_BASE64__'
const invalid=()=>Error('The offline player is unavailable. Please try again or download the ZIP.')
export async function standalone(game:Game,get:typeof fetch=fetch){
  if(!eligible(game)||!worldGame(game.config)||!game.config.creative)throw Error('This release needs the full ZIP player.')
  const project=game.config.creative
  return fill(packData(project,game.title,game.origin,await modelFiles(sceneModels(project),get)),get)
}
/** One offline file from a project that has no account data, artwork or licences. */
export const standaloneProject=async(project:CreativeProject,get:typeof fetch=fetch)=>
  fill(packData(project,project.title,undefined,await modelFiles(sceneModels(project),get)),get)
async function fill(encoded:string,get:typeof fetch){
  const res=await get('/pocket-runtime.zip',{credentials:'omit',redirect:'error'})
  if(!res.ok)throw invalid()
  const bytes=new Uint8Array(await res.arrayBuffer())
  if(bytes.length>4*1024*1024)throw invalid()
  const files=unzipSync(bytes,{filter:entry=>entry.name==='player.html'&&entry.originalSize<=10*1024*1024})
  if(!files['player.html'])throw invalid()
  const source=strFromU8(files['player.html'])
  const position=source.indexOf(marker)
  if(position<0||position!==source.lastIndexOf(marker)||!source.includes('id="game" type="application/octet-stream">'+marker+'</script>')||
    !source.includes('Content-Security-Policy')||!source.includes("default-src 'none'"))throw invalid()
  return source.replace(marker,encoded)
}
