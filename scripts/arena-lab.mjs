// Only disposable, unlisted fixtures on our own Worker. Never touch a creator's game.
// Auth is scoped to the API origin. Browser guests get neither credentials nor creator cookies.
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

export async function arenaLab(staging, run, launch={}){
  const issues=[]
  const {local,origin,login}=staging
    ?{origin:'https://staging.jotcade.com',login:JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))}
    :await creativeLocal(()=>{throw Error('Unexpected AI call')},issues)
  let browser
  const accounts=[]
  try{
    if(!staging)assert.match(origin,/^https:\/\/127\.0\.0\.1:\d+$/)
    const bundle=buildSync({entryPoints:['src/arena/project.ts'],format:'esm',write:false,bundle:true})
    const {arenaWorld}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
    browser=await chromium.launch(launch)
    const context=async (creator=false)=>browser.newContext({baseURL:origin,ignoreHTTPSErrors:!staging,serviceWorkers:'block',
      ...(creator?{httpCredentials:{...login,origin,send:'always'}}:{})})
    async function api(ctx,path,data){
      const r=await ctx.request.fetch(path,{method:data?'POST':'GET',data,headers:{Origin:origin},
        maxRetries:0,maxRedirects:0,timeout:20000})
      if(!r.ok())throw Error('Fixture '+path.split('/')[2]+' '+r.status())
      return r.json()
    }
    async function register(creator=false){
      const ctx=await context(creator)
      const user={username:'play_'+randomUUID().slice(0,10).replace('-',''),password:randomUUID()}
      const prefix=creator?'/api':'/api/player'
      await api(ctx,prefix+'/signup',user)
      accounts.push(()=>api(ctx,prefix+'/account/delete',{password:user.password}))
      return ctx
    }
    const creator=await register(true)
    async function publish(settings={}){
      const config=arenaWorld({...arenaWorld().arena,...settings},'Private arena QA')
      const draft={title:config.title,description:config.description,prompt:'Temporary arena playtest',config}
      const {game}=await api(creator,'/api/games',{draft})
      const {game:{live}}=await api(creator,'/api/games/'+game.id+'/publish',{version:1,visibility:'unlisted',expectedRelease:null})
      assert.match(live.path,/^\/play\/u\/[a-f0-9]{32}$/)
      return {path:live.path,slug:live.path.slice(6),spec:config.arena}
    }
    const result=await run({origin,publish,register,context,api,issues})
    assert.deepEqual(issues,[])
    return result
  }finally{
    const failures=[]
    for(const cleanup of accounts.reverse()){
      try{await cleanup()}
      catch(e){failures.push(e)}
    }
    await browser?.close()
    await local?.dispose()
    if(failures.length)throw new AggregateError(failures,'Temporary account cleanup failed')
    console.log('Removed temporary accounts:',accounts.length)
  }
}
