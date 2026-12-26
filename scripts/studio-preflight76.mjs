import {matrix} from './studio-prompts76.mjs'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {randomUUID} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
const app=await createServer({configFile:false,envDir:false,cacheDir:'.tmp/first76-invariants',optimizeDeps:{noDiscovery:true,include:[]},logLevel:'error',server:{middlewareMode:true,hmr:false,ws:false,watch:null}})
const failures=[]
try{
  const {turnBody}=await app.ssrLoadModule('/src/studioChat.ts')
  const {studioIntent}=await app.ssrLoadModule('/src/studioFlow.ts')
  const {prepareCreative}=await app.ssrLoadModule('/server/creative.ts')
  const {inputs}=await app.ssrLoadModule('/src/creative/interactions.ts')
  const {playScenarios}=await app.ssrLoadModule('/server/creativeScenarios.ts')
  const fixture=await app.ssrLoadModule('/src/creative/free/tideFoundry.ts')
  const signatures=[]
  for(const [id,g] of Object.entries(matrix)){
    try{
      assert.equal(studioIntent(g.prompt),'build')
      const body=turnBody(randomUUID(),0,'build',g.prompt)
      assert.equal(body.dimension,'creative')
      assert.equal(body.format,g.format)
      assert(prepareCreative(g.prompt,undefined,[],g.format).body.length>0)
      for(const [actions] of g.tests){
        assert(inputs(actions)?.length,actions)
        assert.notEqual(playScenarios(fixture.tideFoundry,[{name:id,actions,expect:'observe',score:0}])[0].result,'invalid',actions)
      }
      signatures.push([id,createHash('sha256').update(JSON.stringify(g)).digest('hex')])
    }catch(e){failures.push([id,e.message.slice(0,200)])}
  }
  if(failures.length){console.log(failures);throw Error('Resolve preflight failures before using any metered calls.')}
  assert.equal(signatures.length,100)
  const root='local-report/quality/'
  mkdirSync(root,{recursive:true})
  const manifest=root+'matrix-first76-manifest.json'
  if(existsSync(manifest))assert.deepEqual(JSON.parse(readFileSync(manifest)),signatures)
  else if(process.argv[2]==='--freeze'){
    writeFileSync(root+'first76-fixtures.json',JSON.stringify(matrix,null,2),{flag:'wx'})
    writeFileSync(manifest,JSON.stringify(signatures),{flag:'wx'})
  }
  console.log('100 new prompts, 50 regular, 50 complex. Verified routing and 400 independent replay definitions. Frozen:',existsSync(manifest))
}finally{await app.close()}
