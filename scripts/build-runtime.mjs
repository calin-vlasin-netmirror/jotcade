import {build} from 'vite'
import react from '@vitejs/plugin-react'
import {zipSync,strToU8} from 'fflate'
import {readFileSync,writeFileSync,readdirSync,statSync,existsSync} from 'node:fs'

const dir='.tmp/portable-build'
await build({mode:'portable',base:'./',configFile:false,envDir:false,plugins:[
  {name:'local-files',enforce:'pre',transform(source,id){
    if(!/[/\\]src[/\\].*\.(tsx?|css)$/.test(id))return
    if(id.endsWith('.css'))return
    return source.replace(/(["'(])\/(brand|art|models)\//g,'$1./$2/').replaceAll('"/jotcade.svg"','"./jotcade.svg"')
  }},react()
],build:{outDir:dir,emptyOutDir:true,rollupOptions:{input:'portable.html'}}})
const files={}
for(const item of readdirSync(dir,{recursive:true})){
  const path=dir+'/'+item
  if(!statSync(path).isFile())continue
  const name=item.replaceAll('\\','/')
  // Models are large together. An exported game takes along only the ones it uses.
  if(name.startsWith('models/'))continue
  if(!/^(assets\/|brand\/|art\/|jotcade.svg$|portable.html$)/.test(name))throw Error(name)
  files[name==='portable.html'?'index.html':name]=readFileSync(path)
}
const licenses=[]
for(const pkg of ['react','react-dom','scheduler','fflate','phaser','three','lucide-react','acorn','@fontsource-variable/outfit','@fontsource-variable/dm-sans']){
  const found=['LICENSE','LICENSE.txt','LICENSE.md','LICENSE-MIT','OFL.txt'].map(f=>'node_modules/'+pkg+'/'+f).find(p=>existsSync(p))
  if(found)licenses.push(pkg+'\n'+readFileSync(found,'utf8'))
}
files['NOTICES.txt']=strToU8(licenses.join('\n\n'))
const zip=zipSync(files,{level:4})
if(!files['index.html']||zip.length>24000000)throw Error('Invalid player package')
writeFileSync((process.argv[2]??'dist-staging')+'/portable-runtime.zip',zip)
console.log('Portable player · '+Object.keys(files).length+' files · '+zip.length+' bytes')
