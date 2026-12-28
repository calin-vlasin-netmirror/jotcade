import assert from 'node:assert/strict'
import {test} from 'node:test'
import {check,install,models} from './anthropic-key.mjs'

const key='sk-ant-fixture-'+'a'.repeat(40)
const page=ids=>Response.json({data:ids.map(id=>({type:'model',id,display_name:id,created_at:'2026-01-01T00:00:00Z'})),
  has_more:false,first_id:ids[0]??null,last_id:ids.at(-1)??null})
test('accepts a key only after Anthropic lists every model in use',async()=>{
  const calls=[]
  await check(key,async(url,init)=>{calls.push([String(url),init?.method??'GET']);return page(models)})
  assert.equal(calls.length,1)
  assert.match(calls[0][0],/^https:\/\/api\.anthropic\.com\/v1\/models\?/)
  await assert.rejects(check(key,async()=>page(models.slice(1))),/cannot use claude-haiku-5-5/)
})
test('a refused key and a malformed key never reach Cloudflare or an error message',async()=>{
  const refused=async()=>Response.json({type:'error',error:{type:'authentication_error',message:'invalid '+key}},{status:401})
  await assert.rejects(check(key,refused),e=>/did not accept/.test(e.message)&&!e.message.includes(key))
  let sent=false
  await assert.rejects(check('hello',async()=>{sent=true}),/does not look like/)
  assert.equal(sent,false)
})
test('the key goes to the AI Worker through standard input only',()=>{
  let seen
  install(key,{JOTCADE_PROFILE:'jotcade'},(_,argv,options)=>{seen={argv,options};return {status:0}})
  assert.equal(seen.options.input,key)
  assert.ok(!seen.argv.join(' ').includes(key))
  assert.deepEqual(seen.argv.slice(1),['secret','put','ANTHROPIC_API_KEY','--config','wrangler.ai.jsonc','--profile','jotcade'])
  assert.throws(()=>install(key,{},()=>({status:1,stderr:key})),e=>!e.message.includes(key))
})
