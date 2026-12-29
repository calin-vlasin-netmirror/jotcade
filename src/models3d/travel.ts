import {library,modelFile} from './library'

const makers:Record<string,string>={
  KayKit:'KayKit by Kay Lousberg, www.kaylousberg.com',Quaternius:'Quaternius, quaternius.com',Kenney:'Kenney, www.kenney.nl',
}
/** The model files that a game takes along when it leaves the site. */
export async function modelFiles(kinds:string[],get:typeof fetch=fetch){
  const files:Record<string,Uint8Array>={}
  await Promise.all(kinds.map(async kind=>{
    const response=await get('/'+modelFile(kind).replace(/^\.?\//,''),{credentials:'omit',redirect:'error'})
    if(!response.ok)throw Error('Could not package the 3D model '+kind+'. Please retry.')
    const bytes=new Uint8Array(await response.arrayBuffer())
    // Every packed model is one gzip file.
    if(bytes[0]!==31||bytes[1]!==139||bytes.length>1024*1024)throw Error('Could not package the 3D model '+kind+'. Please retry.')
    files[kind]=bytes
  }))
  return files
}
export function modelCredits(kinds:string[]){
  const names=[...new Set(kinds.map(kind=>library[kind].by))].sort().map(by=>makers[by]??by)
  return names.length?'3D models, converted for Jotcade from public domain packs (CC0 1.0):\n'+names.join('\n'):''
}
