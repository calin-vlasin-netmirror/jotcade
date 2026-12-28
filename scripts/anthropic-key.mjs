// Install the Anthropic key on the staging AI Worker. The key arrives on
// standard input from scripts/anthropic-key.ps1 and stays in memory.
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import Anthropic from '@anthropic-ai/sdk'
import {checkAccount} from './staging-account.mjs'

const config='wrangler.ai.jsonc'
const secret='ANTHROPIC_API_KEY'
export const models=['claude-haiku-5-5','claude-sonnet-5-6','claude-opus-5-6']

/** Listing models is free. It proves that the key works and which models it can use. */
export async function check(key,send=fetch){
  if(!/^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(key))throw Error('This does not look like an Anthropic key. Nothing was changed.')
  const client=new Anthropic({apiKey:key,fetch:send,maxRetries:1,timeout:15000})
  const available=new Set()
  try{
    for await(const model of client.models.list({limit:100}))available.add(model.id)
  }catch(error){
    if(error instanceof Anthropic.AuthenticationError||error instanceof Anthropic.PermissionDeniedError)
      throw Error('Anthropic did not accept this key. Create an API key at platform.claude.com/settings/keys. Nothing was changed.')
    throw Error('Could not check the key with Anthropic'+(error?.status?' (status '+error.status+')':'')+'. Nothing was changed.')
  }
  const missing=models.filter(id=>!available.has(id))
  if(missing.length)throw Error('This key cannot use '+missing.join(', ')+'. Nothing was changed.')
}
export function install(key,env,run=spawnSync){
  if(!/"name"\s*:\s*"jotcade-ai-staging"/.test(readFileSync(config,'utf8')))throw Error('Unexpected Worker configuration.')
  const argv=['node_modules/wrangler/bin/wrangler.js','secret','put',secret,'--config',config]
  if(env.JOTCADE_PROFILE)argv.push('--profile',env.JOTCADE_PROFILE)
  // Output is captured so that no tool can echo the value to the screen.
  const result=run(process.execPath,argv,{env:{...env,WRANGLER_SEND_METRICS:'false'},encoding:'utf8',windowsHide:true,
    input:key,stdio:['pipe','pipe','pipe'],timeout:90000})
  if(result.status!==0)throw Error('Cloudflare did not store the key. Check the Wrangler sign-in and try again.')
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.stdin.isTTY)throw Error('Use the hidden prompt in scripts/anthropic-key.ps1.')
    const key=readFileSync(0,'utf8').trim()
    const env=await checkAccount()
    await check(key)
    console.log('Anthropic accepted the key. Haiku, Sonnet and Opus are available.')
    install(key,env)
    console.log('Saved as a secret on jotcade-ai-staging. The key was not written to disk.')
  }catch(error){
    console.error(error instanceof Error?error.message:'The key was not installed.')
    process.exitCode=1
  }
}
