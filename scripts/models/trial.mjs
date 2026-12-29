// node scripts/models/trial.mjs <folder with .glb or .gltf files> <empty output folder> [--match=tower|wall]
// Converts a whole pack as it is, to look at it with sheet.mjs --from=<output folder> before choosing.
import {mkdirSync,readdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {convert} from './convert.mjs'

const [from,out,...rest]=process.argv.slice(2)
if(!from||!out)throw Error('Name the folder of the pack and an output folder')
const match=RegExp(rest.find(a=>a.startsWith('--match='))?.slice(8)??'.','i'),list={}
mkdirSync(out,{recursive:true})
for(const file of readdirSync(from).filter(f=>/\.(glb|gltf)$/i.test(f)&&match.test(f)).sort()){
  const id=file.replace(/\.\w+$/,'')
  try{
    const {bytes,info}=await convert({id,file},p=>join(from,p))
    writeFileSync(join(out,id+'.jcm'),bytes)
    list[id]={file:id,box:info.box,kb:Math.round(bytes.length/102.4)/10,near:info.near}
  }catch(error){console.log(id+': '+error.message)}
}
writeFileSync(join(out,'list.json'),JSON.stringify(list))
Object.entries(list).forEach(([id,v],i)=>console.log(i+1,id,v.kb+' KB',v.near))
