import {build} from 'esbuild'
import {writeFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'

const {outputFiles}=await build({
  entryPoints:['server/vision/paint.ts'],bundle:true,platform:'browser',format:'iife',
  target:'chrome120',write:false,minify:true,legalComments:'inline',charset:'ascii',
  define:{'import.meta.env':'{"MODE":"portable"}'},
})
if(outputFiles.length!==1)throw Error('Expected one self-contained Creative renderer.')
const gzip=gzipSync(outputFiles[0].contents,{level:9})
if(gzip.length>600_000)throw Error('Vision renderer exceeds the inline storyboard budget.')
await writeFile('server/vision/renderer.json',JSON.stringify({gzip:gzip.toString('base64')})+'\n')
console.log('Vision renderer:',gzip.length,'bytes compressed')
