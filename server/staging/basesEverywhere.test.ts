import {afterAll,expect,test} from 'vitest'
import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {createHash} from 'node:crypto'
import {allBaseGames} from './baseGames.fixture'

// The server builds a game and browsers read it. Both must make exactly the same program of one description.
let mf:Miniflare
afterAll(async()=>mf?.dispose())
test('the server makes the same program of every sample as this machine',async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],stdin:{resolveDir:process.cwd(),contents:
    "import {createHash} from 'node:crypto';import {allBaseGames} from './server/staging/baseGames.fixture';"+
    "export default {fetch(){return Response.json(allBaseGames().map(([name,text])=>[name,createHash('sha256').update(text).digest('hex')]))}}"}}).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat']}))
  const there=await (await mf.dispatchFetch('https://games.test/')).json() as [string,string][]
  const here=allBaseGames().map(([name,text])=>[name,createHash('sha256').update(text).digest('hex')])
  expect(there.length).toBeGreaterThan(60)
  expect(there.filter(([name,print],k)=>here[k][0]!==name||here[k][1]!==print).map(([name])=>name)).toEqual([])
},30_000)
