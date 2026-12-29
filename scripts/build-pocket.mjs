// One reusable, host-independent game player. The exporter substitutes only
// the base64 data block. CSP hashes never cover creator data.
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {dirname} from 'node:path'
import {build} from 'esbuild'
import {strToU8,zipSync} from 'fflate'

const read=path=>readFileSync(path,'utf8')
const hash=source=>"'sha256-"+createHash('sha256').update(source).digest('base64')+"'"
const escape=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const common={
  platform:'browser',target:'es2022',bundle:true,minify:true,metafile:true,
  write:false,legalComments:'external',supported:{'inline-script':true,'inline-style':true},
  define:{'process.env.NODE_ENV':'"production"','import.meta.env':JSON.stringify({MODE:'portable',SSR:false})},
}
// Chrome accepts a self-contained classic Blob worker from file:// under a
// hash-only script policy. A module worker would require a looser policy.
const worker=await build({...common,entryPoints:['src/creative/free/free.worker.ts'],outfile:'worker.js',format:'iife'})
const workerSource=worker.outputFiles.find(f=>f.path.endsWith('worker.js')).text
let replacements=0
const app=await build({
  ...common,entryPoints:['src/pocket/Player.tsx'],outfile:'player.js',format:'iife',jsx:'automatic',
  plugins:[{name:'pocket-worker',setup(builder){
    builder.onLoad({filter:/creative[\\/]free[\\/]session\.ts$/},({path})=>{
      const contents=read(path).replace(/new Worker\(new URL\(['"]\.\/free\.worker\.ts['"],\s*import\.meta\.url\),\s*\{type:['"]module['"]\}\)/g,()=>{
        replacements++
        return 'new Worker(__POCKET_WORKER__)'
      })
      return {contents,loader:'ts'}
    })
  }}],
})
if(replacements!==1)throw Error('Expected one Creative interpreter worker')
const js=app.outputFiles.find(f=>f.path.endsWith('player.js')).text
const css=app.outputFiles.find(f=>f.path.endsWith('player.css')).text
const script='const __POCKET_WORKER__=URL.createObjectURL(new Blob(['+JSON.stringify(workerSource)+"],{type:'text/javascript'}));\n"+js
if(/<\/script/i.test(script)||/<\/style|@import|url\(/i.test(css))throw Error('Unexpected external or unsafe content in pocket runtime')

const inputs=[...Object.keys(app.metafile.inputs),...Object.keys(worker.metafile.inputs)]
const libraries=[...new Set(inputs.map(name=>name.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1]).filter(Boolean))].sort()
const notices=libraries.map(name=>{
  const dir='node_modules/'+name+'/'
  const license=readdirSync(dir).find(file=>/^licen[cs]e(?:\.md|\.txt)?$/i.test(file))
  if(!license)throw Error('Review license of '+name)
  return name+' '+JSON.parse(read(dir+'package.json')).version+'\n'+read(dir+license)
})
for(const file of [...app.outputFiles,...worker.outputFiles]){
  if(file.path.endsWith('.LEGAL.txt')&&file.text.trim())notices.push(file.text)
}

const policy=[
  "default-src 'none'","base-uri 'none'","form-action 'none'","connect-src 'none'",
  "worker-src blob:","script-src "+hash(script),"style-src "+hash(css),
].join('; ')
const marker='__JOTCADE_PROJECT_BASE64__'
const html=`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Jotcade</title>
<style>${css}</style>
</head>
<body>
<header><div class="brand">${read('public/jotcade.svg')}Jotcade</div><span class="mode">Offline game</span></header>
<div id="root"><noscript>Enable JavaScript in your browser to play this game.</noscript></div>
<footer>Made with Jotcade<details><summary>Open-source licenses</summary><pre>${escape(notices.join('\n\n'))}</pre></details></footer>
<script id="game" type="application/octet-stream">${marker}</script>
<script>${script}</script>
</body>
</html>`
if(html.split(marker).length!==2)throw Error('Project placeholder must be unique')
const output=(process.argv[2]??'dist-staging')+'/pocket-runtime.zip'
const archive=zipSync({'player.html':strToU8(html)},{level:9,mtime:new Date(2000,0,1)})
mkdirSync(dirname(output),{recursive:true})
writeFileSync(output,archive)
console.log(output,archive.length,'bytes compressed,',libraries.join(', '))

