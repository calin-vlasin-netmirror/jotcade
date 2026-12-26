import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {test,expect} from 'vitest'

// Execute the Request constructor in workerd. Node accepts a different set
// of redirect options and a stubbed fetch alone would miss those errors.
test('Stripe requests use supported workerd transports and reject all redirects',async()=>{
  const script=buildSync({bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],
    stdin:{resolveDir:process.cwd(),contents:`
      import {checkout,stagingCheckout} from './server/staging/planCheckout'
      import {membershipRoute} from './server/staging/billing'
      import target from './server/staging/stripeSandbox.json'
      const env={STRIPE_TEST_SECRET:'sk_test_mock',STUDIO_TEST_SIGNING:'whsec_test',STRIPE_TEST_SIGNING:'whsec_club',
        STRIPE_TEST_DESTINATIONS:'{"demo":"acct_Fake"}',
        STRIPE_TEST_CATALOG:JSON.stringify({account:target.account,portal:'bpc_fake',
          prices:{pack:'price_pack',studio:'price_studio',creator:'price_creator',pro:'price_pro'}})}
      export default {async fetch(request){
        const seen=[]
        const send=async (url,opts)=>{
          const r=new Request(url,opts)
          if(r.redirect!=='manual'||!r.headers.has('Authorization'))throw Error('Wrong redirect/credential policy')
          seen.push(new URL(url).pathname)
          if(url.endsWith('/account'))return Response.json({id:target.account})
          if(!r.headers.get('Content-Type')?.includes('application/x-www-form-urlencoded'))throw Error('Encoding')
          if((await r.formData()).has('payment_method_types[0]')&&r.headers.get('Stripe-Version')!=='2024-06-20')
            throw Error('Card-only Connect checkout requires the pinned Stripe version')
          return Response.redirect('https://example.invalid',307)
        }
        const order=()=>Response.json({token:crypto.randomUUID(),created:Date.now(),sku:'pack',game:'demo',slug:'demo',action:'checkout'})
        const results=[(await checkout(stagingCheckout(env),order(),send)).status,
          (await checkout(stagingCheckout(env),Response.json({action:'portal',customer:'cus_fake'}),send)).status,
          (await membershipRoute(env,order(),send)).status,
          (await checkout(stagingCheckout(env),Response.json({action:'sponsor',token:crypto.randomUUID(),created:Date.now(),slug:'sample',destination:'acct_Fake'}),send)).status]
        return Response.json({seen,results})
      }}
    `}}).outputFiles[0].text
  const mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat']}))
  try{
    const r=await mf.dispatchFetch('http://fixture.invalid/')
    expect(await r.json()).toEqual({results:[502,502,502,502],seen:['/v1/account','/v1/checkout/sessions','/v1/account',
      '/v1/billing_portal/sessions','/v1/account','/v1/checkout/sessions','/v1/account','/v1/checkout/sessions']})
  }finally{await mf.dispose()}
},20000)
