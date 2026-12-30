// node scripts/models/build.mjs <folder with the downloaded packs> [--only=knight,castle]
// Writes the small models to public/models and their list to src/models3d/list.json.
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {catalog} from './catalog.mjs'
import {convert} from './convert.mjs'

const [packs,...rest]=process.argv.slice(2)
if(!packs)throw Error('Name the folder with the downloaded packs')
const only=rest.find(a=>a.startsWith('--only='))?.slice(7).split(',')
const out='public/models',list='src/models3d/list.json'
mkdirSync(out,{recursive:true})
if(new Set(catalog.map(e=>e.id)).size<catalog.length)throw Error('Two models share a name')
const before=existsSync(list)?JSON.parse(readFileSync(list,'utf8')):{}
const next={}
let total=0
for(const entry of catalog){
  if(!/^[a-z]{2,20}$/.test(entry.id))throw Error('Use a lowercase word: '+entry.id)
  if(only&&!only.includes(entry.id)&&before[entry.id]){next[entry.id]=before[entry.id];continue}
  const {bytes,info}=await convert(entry,path=>[path,path.replace('.glb','.gltf.glb')].map(p=>join(packs,p)).find(existsSync)??join(packs,path))
  const file=entry.id+'-'+createHash('sha256').update(bytes).digest('hex').slice(0,8)
  writeFileSync(join(out,file+'.jcm'),bytes)
  total+=bytes.length
  next[entry.id]={file,group:entry.group,by:entry.by,box:info.box,...(info.painted?{paint:1}:{}),...(info.poses.length?{poses:info.poses}:{})}
  console.log(entry.id.padEnd(18),String(Math.round(bytes.length/102.4)/10).padStart(6)+' KB',JSON.stringify(info))
}
writeFileSync(list,'{\n'+Object.entries(next).map(([id,v])=>JSON.stringify(id)+':'+JSON.stringify(v)).join(',\n')+'\n}\n')
const groups=[...new Set(Object.values(next).map(v=>v.group))]
writeFileSync('src/models3d/names.ts',`// Written by scripts/models/build.mjs. The names alone stay small enough for the game worker.
export const libraryGroups={
${groups.map(g=>'  '+g+":'"+Object.keys(next).filter(id=>next[id].group===g).join(' ')+"'.split(' '),").join('\n')}
}
export type LibraryGroup=keyof typeof libraryGroups
export const libraryKinds=Object.values(libraryGroups).flat()
const known=new Set(libraryKinds)
export const isLibraryKind=(kind:string)=>known.has(kind)
const moving=new Set<string>([...libraryGroups.people,...libraryGroups.monsters,...libraryGroups.animals,...libraryGroups.vehicles])
/** People, monsters, animals and vehicles. */
export const libraryActor=(kind:string)=>moving.has(kind)
/** Moves that a script can ask of a library model. */
export const libraryPoses=['idle','walk','run','jump','attack','cast','block','hit','die','cheer','open']
`)
const kept=new Set(Object.values(next).map(v=>v.file+'.jcm'))
for(const name of readdirSync(out))if(name.endsWith('.jcm')&&!kept.has(name))rmSync(join(out,name))
console.log(Object.keys(next).length+' models, '+Math.round(total/1024)+' KB written now')
