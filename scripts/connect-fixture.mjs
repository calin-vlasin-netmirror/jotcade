// Temporary Jotcade identities only. The caller owns the Stripe sandbox
// customer, cancellation, reversals and destination binding for this game.
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {baseConfig} from '../src/game/engine.ts'

const origin='https://staging.jotcade.com'
const validId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)
const check=(ok,message)=>{if(!ok)throw Error('QA Connect '+message)}
function account(player){
  return {player,username:'qa_'+randomUUID().replaceAll('-','').slice(0,14),password:randomUUID()}
}

export async function createFixture({send=fetch,login}={}){
  // A test double must explicitly provide mock credentials.
  check(send===fetch||login,'missing fixture login')
  login??=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
  const auth='Basic '+Buffer.from(login.username+':'+login.password).toString('base64')
  const owner=account(false),buyer=account(true)
  let slug,id,release,closed=false
  async function api(who,path,data,expected=200){
    const headers={Origin:origin}
    if(who===owner)headers.Authorization=auth
    if(who?.cookie)headers.Cookie=who.cookie
    if(data)headers['Content-Type']='application/json'
    const response=await send(origin+'/api/'+path,{method:data?'POST':'GET',redirect:'error',headers,
      body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(20000)})
    check(response.status===expected,path+' '+(data?.action??'')+' expected '+expected+' got '+response.status)
    if(expected!==200)return {status:response.status}
    if(path.endsWith('signup')){
      const cookie=response.headers.get('set-cookie')?.split(';')[0]
      check(/^__Host-jotcade=[a-f0-9]{64}$/.test(cookie),'missing signup session')
      who.cookie=cookie
    }
    return response.json()
  }
  async function cleanup(){
    if(closed)return
    // Hide the release immediately, even if one of the account deletions fails.
    if(owner.cookie&&release){
      try{await api(owner,'games/'+id+'/unpublish',{version:1,expectedRelease:release});release=undefined}
      catch{/* Account deletion below also removes the release. */}
    }
    const results=await Promise.allSettled([buyer,owner].map(async who=>{
      if(!who.cookie)return
      for(let i=0;i<5;i++){
        try{
          await api(who,who.player?'player/account/delete':'account/delete',{password:who.password})
          break
        }catch(error){
          if(i===4||!error.message.endsWith('got 409'))throw error
          await wait(2000)
        }
      }
      who.cookie=undefined
    }))
    const failure=results.find(r=>r.status==='rejected')
    if(failure)throw failure.reason
    if(slug)await api(null,'play/'+slug,undefined,404)
    closed=true
  }

  try{
    for(const who of [owner,buyer]){
      const {username,password}=who
      const result=await api(who,who.player?'player/signup':'signup',{username,password})
      check(result.username===username,'unexpected account')
      if(who===owner)check((await api(owner,'creator/plans',{action:'status'})).mode==='test','sandbox required')
    }
    const draft={title:'Connect QA '+randomUUID().slice(0,8),description:'Temporary checkout test. Sandbox only.',
      prompt:'',config:{...baseConfig,durationSeconds:30},art:2}
    const created=await api(owner,'games',{draft})
    id=created.game.id
    check(validId(id)&&created.game.version===1,'new draft')
    const {game:{live}}=await api(owner,'games/'+id+'/publish',{version:1,visibility:'public',expectedRelease:null})
    check(live?.number===1&&/^\/play\/[a-z0-9-]{1,64}$/.test(live.path),'public release')
    release=live.number
    slug=live.path.slice(6)
    await api(owner,'games/exchange',{action:'list',id,price:40,version:1,kind:'pass',license:true})
    const {game}=await api(null,'play/'+slug)
    const gameId=game.release.gameId
    check(validId(gameId)&&game.release.number===release&&game.creator===owner.username&&game.shopEnabled,'public game identity')
    await api(owner,'games/sponsors',{action:'configure',slug,enabled:true,release})
    const member=(action,expected)=>api(buyer,'player/membership',{slug,action},expected)
    const sponsor=(action,expected)=>api(buyer,'player/sponsors',{slug,action,viewer:buyer.username},expected)
    const clubStatus=()=>member('status')
    const sponsorStatus=()=>sponsor('status')
    const earnings=()=>api(owner,'games/sponsors',{action:'earnings'})
    const connect=(enabled=true)=>api(owner,'games/sponsors',{action:'connect',slug,release,enabled})
    const [club,placement,income]=await Promise.all([clubStatus(),sponsorStatus(),earnings()])
    check(!club.active&&placement.mode==='test'&&placement.enabled&&!placement.active&&
      placement.viewer===buyer.username&&income.mode==='test'&&!income.rows.length,'unexpected initial ledger')
    const hosted=async (result,portal=false)=>{
      const {url}=await result
      check(typeof url==='string'&&(portal?url.startsWith('https://billing.stripe.com/'):
        /^https:\/\/checkout\.stripe\.com\/(?:[^/]+\/)*cs_test_[a-zA-Z0-9]+(?:[?#]|$)/.test(url)),'unexpected hosted session')
      return {url}
    }
    return {gameId,slug,clubStatus,sponsorStatus,earnings,connect,cleanup,
      account:(action='status',country)=>api(owner,'games/connect',{action,country}),
      recipient:()=>api(owner,'games/sponsors',{action:'status',slug}),
      payouts:(args={action:'status'},expected)=>api(owner,'games/payouts',args,expected),
      refund:(args,expected)=>api(owner,'games/refund',args,expected),
      clubCheckout:()=>hosted(member('checkout')),clubPortal:()=>hosted(member('portal'),true),
      sponsorCheckout:()=>hosted(sponsor('book')),
      verifyBlockedClub:()=>member('checkout',409),verifyBlockedSponsor:()=>sponsor('book',409)}
  }catch(error){
    await cleanup()
    throw error
  }
}
