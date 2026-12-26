// Compile the opening frame of the bundled game once. The flat renderer still
// lays out text for the current device. No raster or browser is needed here.
import {createServer} from 'vite'
import {writeFileSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const server=await createServer({configFile:false,envDir:false,logLevel:'error',cacheDir:'.tmp/reef-compile',
  server:{middlewareMode:true,ws:false,hmr:false,watch:null},optimizeDeps:{noDiscovery:true}})
try{
  const {pearlbound}=await server.ssrLoadModule('/src/creative/free/pearlbound.ts')
  const {createFree}=await server.ssrLoadModule('/src/creative/free/game.ts')
  const frame=createFree(pearlbound).frame()
  const path='src/try-previews/pearl.json'
  let key=0
  for(const c of JSON.stringify(pearlbound.scripts).split(''))key=(Math.imul(key,31)+c.charCodeAt(0))>>>0
  const result=JSON.stringify({revision:key,commands:frame.commands})+'\n'
  assert.equal(frame.tick,0)
  assert(result.length<120000)
  if(process.argv.includes('--write'))writeFileSync(path,result)
  assert.equal(readFileSync(path,'utf8').trim()===result.trim(),true,'Refresh the capture with node scripts/reef-preview.mjs --write')
  console.log('Verified Pearlbound opening',frame.commands.length,'commands',result.length,'chars')
}finally{await server.close()}
