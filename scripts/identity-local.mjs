// Isolated service tests. No external requests, real Google project or mailbox.
import assert from 'node:assert/strict'
import {randomUUID,createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {convertV4MiniflareOptions, Miniflare, Response} from 'miniflare'
import {generateKeyPair,exportJWK,SignJWT} from 'jose'
import {checkEmailScreens} from './identity-flows.mjs'

const {privateKey,publicKey}=await generateKeyPair('RS256')
const client=randomUUID()+'.apps.googleusercontent.com'
const secret=randomUUID()
const providerKey=randomUUID()
const letters=[]
const codes=new Map()
let failed=false
let phase='initialization'
async function outbound(req) {
  try{
    if(req.url==='https://api.resend.com/emails'&&req.method==='POST'){
      assert(req.headers.get('authorization')==='Bearer '+providerKey)
      const mail=await req.json()
      assert(mail.to.endsWith('@example.invalid')&&mail.from==='Jotcade <test@jotcade.com>')
      letters.push(mail)
      return Response.json({id:randomUUID()})
    }
    if(req.url==='https://www.googleapis.com/oauth2/v3/certs'){
      return Response.json({keys:[{...await exportJWK(publicKey),kid:'local',alg:'RS256',use:'sig'}]})
    }
    if(req.url==='https://oauth2.googleapis.com/token'&&req.method==='POST'){
      const params=new URLSearchParams(await req.text())
      const code=params.get('code')
      const flow=codes.get(code)
      if(!flow)return Response.json({error:'invalid_grant'},{status:400})
      codes.delete(code)
      assert.equal(params.get('client_secret'),secret)
      assert.equal(params.get('client_id'),client)
      assert.equal(params.get('redirect_uri'),flow.query.get('redirect_uri'))
      assert.equal(createHash('sha256').update(params.get('code_verifier')).digest('base64url'),flow.query.get('code_challenge'))
      const token=await new SignJWT({nonce:flow.query.get('nonce'),email_verified:true,...flow.claims})
        .setProtectedHeader({alg:'RS256',kid:'local'}).setIssuer('https://accounts.google.com')
        .setAudience(client).setIssuedAt().setExpirationTime('5m').sign(privateKey)
      return Response.json({id_token:token})
    }
    throw Error('Unexpected external request')
  }catch{failed=true;return Response.json({error:'Provider fixture failed'},{status:500})}
}
const takeLink=async (email,kind)=>{
  const subjects={signup:'Complete',reset:'Reset',verify:'Verify'}
  for(let i=0;i<50;i++){
    const index=letters.findIndex(m=>m.to===email&&m.subject.startsWith(subjects[kind]))
    if(index>=0){
      // Exercise the HTML action in the browser, checking the plain-text alternative agrees.
      const {html,text}=letters.splice(index,1)[0]
      const link=html.match(/<a\b[^>]*\bhref\s*=\s*["'](https:\/\/[^"'\s]+\/(?:verify-email|reset-password)#[\w-]{43})["']/i)?.[1]
      assert(link && text.includes(link),'Missing or inconsistent email action')
      return link
    }
    await wait(100)
  }
  throw Error('No matching test email')
}
const opts=extra=>convertV4MiniflareOptions({cf:false,host:'127.0.0.1',https:true,port:0,workers:[{
  name:'identity',modules:true,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
  outboundService:outbound,...extra,
}]})
const mf=new Miniflare(opts({script:'export default {fetch(){return Response.error()}}'}))
try{
  const {origin}=await mf.ready
  const script=readFileSync('.tmp/worker/site.js','utf8').replaceAll('https://staging.jotcade.com',origin)
  const basic='Basic '+Buffer.from('local:'+randomUUID()).toString('base64')
  await mf.setOptions(opts({script,bindings:{
    GOOGLE_CLIENT_ID:client, GOOGLE_CLIENT_SECRET:secret, EMAIL_FROM:'test@jotcade.com',RESEND_API_KEY:providerKey,
    STAGING_LOGIN:JSON.stringify({digest:createHash('sha256').update(Buffer.from(basic.slice(6),'base64')).digest('hex'),expiresAt:Date.now()+300000}),
  },assets:{directory:'dist-staging',binding:'ASSETS',run_worker_first:true,routerConfig:{has_user_worker:true,invoke_user_worker_ahead_of_assets:true},assetConfig:{html_handling:'none'}},
  durableObjects:{STUDIO:{className:'StudioStore',useSQLite:true,unsafeUniqueKey:'i'}}}))
  const request=(path,cookie='',data,auth=false)=>mf.dispatchFetch(origin+path,{redirect:'manual',
    headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json',...(auth?{authorization:basic}:{})},
    ...(data?{method:'POST',body:JSON.stringify(data)}:{})})
  const cookieOf=(r,name)=>r.headers.getSetCookie().find(c=>c.startsWith(name+'='))?.split(';')[0]
  const start=async (path,claims,cookie='',auth=false)=>{
    const r=await request(path,cookie,undefined,auth)
    assert.equal(r.status,303)
    const query=new URL(r.headers.get('location')).searchParams
    assert.equal(query.get('redirect_uri'),origin+'/api/auth/google/callback')
    assert.equal(query.get('scope'),'openid email')
    const flow=cookieOf(r,'__Host-jotcade-oauth')
    assert(flow)
    const code=randomUUID()
    codes.set(code,{claims,query})
    const returnUrl='/api/auth/google/callback?code='+code+'&state='+query.get('state')
    return {finish:()=>request(returnUrl,flow+(cookie?'; '+cookie:'')),url:returnUrl}
  }
  phase='Google authorization and PKCE'
  const claims={email:'google@example.invalid',sub:'sub001'}
  const login='/api/auth/google?return=//malicious.invalid'
  const {finish,url}=await start(login,claims)
  assert.equal((await request(url)).headers.get('location'),'/dashboard?auth=error')
  const first=await finish()
  assert.equal(first.headers.get('location'),'/dashboard')
  const session=cookieOf(first,'__Host-jotcade')
  assert(session)
  assert.equal((await finish()).headers.get('location'),'/dashboard?auth=error')
  const dashboard=async c=>(await request('/api/player/dashboard',c)).json()
  const profile=(await dashboard(session)).player
  assert(profile && !profile.creator)
  assert.equal((await request('/api/games',session,undefined,true)).status,401)
  assert.equal((await request('/api/creator/google')).status,401)
  phase='Google identity validation and conflicts'
  for(const invalid of [{email_verified:false},{nonce:'not-valid'},{sub:''}]){
    const result=await (await start(login,{...claims,...invalid})).finish()
    assert(!cookieOf(result,'__Host-jotcade'))
    assert(result.headers.get('location').includes('?auth='))
  }
  const collision=await (await start(login,{...claims,sub:'other'})).finish()
  assert.equal(collision.headers.get('location'),'/dashboard?auth=conflict')
  const creator=await (await start('/api/creator/google?return=/my-games',claims,'',true)).finish()
  const elevated=cookieOf(creator,'__Host-jotcade')
  assert.equal(creator.headers.get('location'),'/my-games')
  assert.equal((await dashboard(elevated)).player.id,profile.id)
  assert.equal((await request('/api/games',elevated,undefined,true)).status,200)
  assert.equal((await request('/api/admin',elevated,undefined,true)).status,403)
  phase='verified sign-up and explicit Google linking'
  const email='link@example.invalid'
  await request('/api/auth/signup','',{email})
  const token=new URL(await takeLink(email,'signup')).hash.slice(1)
  const signup=await request('/api/auth/verify','',{token,username:'verify_me',password:randomUUID()})
  const linked=cookieOf(signup,'__Host-jotcade')
  assert(linked)
  const subject={email,sub:'linked'}
  const duplicate=await (await start(login,subject)).finish()
  assert.equal(duplicate.headers.get('location'),'/dashboard?auth=conflict')
  const consent=await (await start('/api/auth/google?link=1',subject,linked)).finish()
  assert.equal(consent.headers.get('location'),'/profile')
  const sameUser=await (await start(login,subject)).finish()
  assert.equal((await dashboard(cookieOf(sameUser,'__Host-jotcade'))).player.username,'verify_me')
  assert(!failed)
  console.log('Local Google simulation passed. Redirect, PKCE, state, nonce, signature, identity linking and role checks verified.')
  phase='email browser'
  await checkEmailScreens(origin,takeLink)
  assert(!failed)
} catch(e) {
  if(/^Local email screens failed/.test(e.message))throw e
  const line=[...(e.stack||'').matchAll(/identity-local\.mjs:(\d+):/g)].map(m=>m[1]).join('/')||'?'
  throw Error('Identity simulation failed during '+phase+' at '+line+' ('+e.name+').')
} finally {await mf.dispose()}
