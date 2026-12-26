import {buildSync} from 'esbuild'
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const root=process.cwd()
const out=resolve(root,'Frostveil')
const base={bundle:true,write:false,target:'es2022',minify:true,legalComments:'inline'}
const data=buildSync({...base,format:'esm',platform:'node',stdin:{resolveDir:root,contents:
  "export {frostSpec} from './src/arena/frostveil/spec';export {modulesFor,parseModules} from './src/arena/studio/modules';"}})
const {modulesFor,frostSpec,parseModules}=await import('data:text/javascript;base64,'+Buffer.from(data.outputFiles[0].contents).toString('base64'))
const payload=JSON.stringify(modulesFor(frostSpec),null,2)
assert.deepEqual({...parseModules(JSON.parse(payload))},frostSpec)
// A reusable standalone build for Studio exports without private R2 assets.
const custom=process.argv[2]==='--arena'
const name=custom?process.argv[3]:'Frostveil'
assert(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,80}$/.test(name)&&(!custom||name.toLowerCase()!=='frostveil'),'Expected an arena file stem')
const title=custom?process.argv[4]||name.replaceAll('-',' '):'Frostveil'
assert(title.length<=60&&!/[<>&\x00-\x1f]/.test(title),'Invalid offline title')
const spec=custom?parseModules(JSON.parse(readFileSync(resolve(out,name+'.arena-modules.json'),'utf8'))):frostSpec
assert(spec&&!spec.modelSlots,'Expected a valid arena without private artwork bindings')
const props=custom?JSON.stringify({title,spec}):'{}'
const build=buildSync({...base,outdir:out,jsx:'automatic',format:'iife',platform:'browser',
  loader:{'.png':'dataurl','.woff2':'dataurl','.wav':'dataurl'},define:{'process.env.NODE_ENV':'"production"','import.meta.env.MODE':'"standalone"'},
  stdin:{resolveDir:root,loader:'tsx',contents:
    "import {createRoot} from 'react-dom/client';import Frostveil from './src/arena/frostveil/Frostveil';createRoot(document.getElementById('game')).render(<Frostveil {..."+props+"}/>);"}})
const file=ext=>build.outputFiles.find(o=>o.path.endsWith(ext)).text
const licenses=['three','react','react-dom','scheduler','lucide-react','@fontsource-variable/outfit'].map(pkg=>{
  const filename=['LICENSE','LICENSE.md','LICENSE.txt'].map(name=>resolve('node_modules',pkg,name)).find(p=>existsSync(p))
  return pkg+'\n'+readFileSync(filename,'utf8')
}).join('\n\n')
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Frostveil · Jotcade</title><style>body{margin:0;background:#060f1e}'+file('.css')+'</style></head><body><div id="game"></div><script>'+file('.js').replace(/<\/script/gi,'<\\/script')+'</script><script type="text/plain" id="licenses">'+licenses.replace(/<\/script/gi,'<\\/script')+'</script></body></html>'
mkdirSync(out,{recursive:true})
if(!custom)writeFileSync(resolve(out,'Frostveil.arena-modules.json'),payload)
const output=resolve(out,name+'.html')
writeFileSync(output,html.replace('<title>Frostveil',()=>'<title>'+title))
console.log(pathToFileURL(output).href,Math.round(html.length/1e4)/100,'MB')
