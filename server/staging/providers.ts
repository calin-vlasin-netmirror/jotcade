import {createHash, randomBytes} from 'node:crypto'
import {createRemoteJWKSet, jwtVerify, SignJWT} from 'jose'
import {renderEmail,siteOrigin,type Mail} from './email'
import {templateRoute} from '../../src/artKits'
import {remixLink} from '../../src/remixLink'
import {creatorRoute} from '../../src/creatorRoute'
export {siteOrigin,type Mail}

type Message={from:{email:string;name:string};to:string;subject:string;text:string;html:string
  attachments:{filename:string;contentId:string;content:string;type:'image/png';disposition:'inline'}[]}
export type Providers={
  GOOGLE_CLIENT_ID?:string
  GOOGLE_CLIENT_SECRET?:string
  EMAIL_FROM?:string
  EMAIL?:{send(message:Message):Promise<unknown>}
  RESEND_API_KEY?:string
}
export const secretToken=()=>randomBytes(32).toString('base64url')
export const sha=(token:string)=>createHash('sha256').update(token).digest('base64url')
export function available(env:Providers){
  return {google:!!(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim()),
    email:!!((env.EMAIL || env.RESEND_API_KEY?.trim()) &&
      /^[a-z0-9._+-]+@(?:[a-z0-9-]+\.)*jotcade\.com$/i.test(env.EMAIL_FROM??''))}
}

export async function deliver(env:Providers,mail:Mail) {
  const {image,...body}=renderEmail(mail)
  const sender={email:env.EMAIL_FROM!,name:'Jotcade'}
  const message={to:mail.to,...body}
  if(env.EMAIL){
    await env.EMAIL.send({...message,from:sender,attachments:[{...image,type:'image/png',disposition:'inline'}]})
    return
  }
  const {contentId,filename,content}=image
  const res=await fetch('https://api.resend.com/emails',{method:'POST',redirect:'manual',
    headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
    signal:AbortSignal.timeout(10000),body:JSON.stringify({...message,from:sender.name+' <'+sender.email+'>',
      attachments:[{filename,content,content_id:contentId,content_type:'image/png'}]})})
  await res.body?.cancel()
  if(!res.ok)throw Error('Email provider unavailable')
}

const oauthCookie='__Host-jotcade-oauth'
const callback=siteOrigin+'/api/auth/google/callback'
const keyset=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
const key=(env:Providers)=>createHash('sha256').update('Jotcade OAuth state:'+env.GOOGLE_CLIENT_SECRET).digest()
const cookie=(value:string,age:number)=>oauthCookie+'='+value+'; Secure; HttpOnly; Path=/; SameSite=Lax; Max-Age='+age
const binding=(req:Request)=>sha(req.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-jotcade=([a-f0-9]{64})(?:;|$)/)?.[1]??'')
function redirect(path:string,state?:string,session?:string|null){
  const headers=new Headers({Location:path})
  headers.append('Set-Cookie',cookie(state??'',state?600:0))
  // The date of birth is needed once, on the way back.
  if(!state)headers.append('Set-Cookie','__Host-jotcade-born=; Secure; Path=/; SameSite=Lax; Max-Age=0')
  if(session)headers.append('Set-Cookie',session)
  return new Response(null,{status:303,headers})
}
export const safeReturn=(route:string,creator:boolean)=>creator ?
  (/^\/(?:admin|my-games|try|studio(?:\/[a-f0-9-]{36})?)?$/.test(route)||templateRoute(route)||remixLink(route)||creatorRoute(route)?route:'/') :
  (/^\/(?:explore|dashboard|library|profile|play\/[a-z0-9-]{1,64})$/.test(route)?route:'/dashboard')

export async function beginGoogle(req:Request,env:Providers,creator:boolean){
  if(!available(env).google)return Response.json({error:'Google sign-in is not configured.'},{status:503})
  const params=new URL(req.url).searchParams
  const linking=!creator && params.get('link')==='1'
  const destination=linking?'/profile':safeReturn(params.get('return')??'',creator)
  const verifier=secretToken(),nonce=secretToken(),state=secretToken()
  // Keep PKCE, destination, privilege scope and account binding out of the URL.
  const browser=await new SignJWT({state,verifier,nonce,creator,linking,destination,session:binding(req)})
    .setProtectedHeader({alg:'HS256'}).setAudience('jotcade-oauth').setIssuedAt().setExpirationTime('10m').sign(key(env))
  const query=new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID!,redirect_uri:callback,
    response_type:'code',scope:'openid email',nonce,state,code_challenge:sha(verifier),code_challenge_method:'S256',
    prompt:'select_account'})
  return redirect('https://accounts.google.com/o/oauth2/v2/auth?'+query,browser)
}

export async function finishGoogle(req:Request,env:Providers,studio:(path:string,body:object)=>Promise<Response>){
  const error=(reason:string)=>redirect('/dashboard?auth='+reason)
  try{
    const params=new URL(req.url).searchParams
    const browser=req.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-jotcade-oauth=([\w.-]+)(?:;|$)/)?.[1]
    if(!browser || !available(env).google)return error('error')
    const {payload:flow}=await jwtVerify(browser,key(env),{audience:'jotcade-oauth',algorithms:['HS256'],requiredClaims:['exp','iat']})
    if(flow.state!==params.get('state') || flow.session!==binding(req))return error('error')
    const code=params.get('code')
    if(!code || params.has('error'))return error('denied')
    const result=await fetch('https://oauth2.googleapis.com/token',{method:'POST',redirect:'manual',
      signal:AbortSignal.timeout(10000),body:new URLSearchParams({code,grant_type:'authorization_code',
        redirect_uri:callback,code_verifier:String(flow.verifier),
        client_id:env.GOOGLE_CLIENT_ID!,client_secret:env.GOOGLE_CLIENT_SECRET!})})
    if(!result.ok)return error('error')
    const tokens=await result.json() as {id_token?:string}
    if(!tokens.id_token)return error('error')
    const {payload}=await jwtVerify(tokens.id_token,keyset,{
      algorithms:['RS256'],issuer:['accounts.google.com','https://accounts.google.com'],
      audience:env.GOOGLE_CLIENT_ID!,maxTokenAge:'10m',requiredClaims:['exp','iat','sub','nonce','email','email_verified'],
    })
    if(payload.nonce!==flow.nonce || payload.email_verified!==true ||
      (payload.azp!==undefined && payload.azp!==env.GOOGLE_CLIENT_ID))return error('error')
    const cookies=req.headers.get('Cookie')
    const auth=await studio('/internal/google',{subject:payload.sub,email:payload.email,
      creator:flow.creator===true,link:flow.linking===true,
      invite:cookies?.match(/(?:^|;\s*)__Host-jotcade-invite=([\w-]{1,40})(?:;|$)/)?.[1],
      born:cookies?.match(/(?:^|;\s*)__Host-jotcade-born=([\d-]{10})(?:;|$)/)?.[1],young:/(?:^|;\s*)__Host-jotcade-young=1(?:;|$)/.test(cookies??'')})
    if(!auth.ok&&auth.status!==409){
      const refusal=await auth.clone().json() as {invite?:boolean;age?:number}
      if(refusal.invite)return error('invite')
      if(refusal.age)return redirect('/dashboard?auth='+(auth.status===403?'young':'age'),undefined,auth.headers.get('Set-Cookie'))
    }
    if(!auth.ok)return error(auth.status===409?'conflict':auth.status===403?'denied':'error')
    return redirect(safeReturn(String(flow.destination),flow.creator===true),undefined,auth.headers.get('Set-Cookie'))
  }catch{return error('error')}
}
