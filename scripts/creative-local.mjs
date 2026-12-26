// Two real staging Workers, ephemeral SQLite and a local OpenAI fixture.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare'

export async function creativeLocal(fixture,issues,deployments={}) {
  const login={username:'local',password:randomUUID()}
  async function fake(req) {
    try {
      assert.equal(req.url,'https://api.openai.com/v1/'+(deployments.images?'images/generations':'responses'))
      assert.equal(req.headers.get('authorization'),'Bearer fixture')
      assert(!req.headers.has('cookie'))
      const data=fixture(await req.json())
      if(data instanceof Response)return data
      if(data.scripts)data.scripts=data.scripts.map(f=>({...f,source:f.source.split('\n')}))
      return Response.json({status:'completed',usage:{input_tokens:2000,output_tokens:510},
        output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(data)}]}]})
    } catch(error) {
      issues.push(error)
      return new Response(null,{status:500})
    }
  }
  const common={modules:true,compatibilityDate:'2026-03-01'}
  const options=workers=>convertV4MiniflareOptions({host:'127.0.0.1',port:0,https:true,cf:false,workers})
  const local=new Miniflare(options([{...common,name:'site',script:'export default {fetch(){return Response.error()}}'}]))
  try {
    const origin=(await local.ready).origin
    assert.match(origin,/^https:\/\/127\.0\.0\.1:\d+$/)
    await local.setOptions(options([{
      ...common,name:'site',compatibilityFlags:['nodejs_compat'],
      ...(deployments.r2?{r2Buckets:['ART_BUCKET']}:{}),
      script:readFileSync(deployments.siteBundle??'.tmp/worker/site.js','utf8').replaceAll('https://staging.jotcade.com',origin).replaceAll('wss://staging.jotcade.com',origin.replace('https:','wss:')),
      bindings:{...deployments.site,STAGING_TEST_MODE:'open',STAGING_LOGIN:JSON.stringify({
        digest:createHash('sha256').update(login.username+':'+login.password).digest('hex'),expiresAt:Date.now()+300000,
      })},
      assets:{directory:deployments.assetDirectory??'dist-staging',binding:'ASSETS',run_worker_first:true,
        routerConfig:{has_user_worker:true,invoke_user_worker_ahead_of_assets:true},assetConfig:{html_handling:'none'}},
      durableObjects:{DUO:{className:'DuoRoom',useSQLite:true,unsafeUniqueKey:'creative-duo'},ARENA:{className:'ArenaRoom',useSQLite:true,unsafeUniqueKey:'creative-arena'},STUDIO:{className:'StudioStore',useSQLite:true,unsafeUniqueKey:'creative'}},
      serviceBindings:{GENERATOR:'ai'},outboundService:()=>{issues.push('Unexpected outbound request');return new Response(null,{status:403})},
    },{
      ...common,name:'ai',compatibilityFlags:['nodejs_compat'], scriptPath:deployments.aiBundle??'.tmp/worker-ai/ai.js',bindings:{...deployments.ai,STAGING_TEST_MODE:'open',OPENAI_API_KEY:'fixture'},
      durableObjects:{PREVIEW_QUOTA:{className:'StagingQuota',useSQLite:true,unsafeUniqueKey:'creative-quota'}},outboundService:fake,
    }]))
    await local.ready
    return {local,origin,login}
  } catch(error) {
    await local.dispose()
    throw error
  }
}
