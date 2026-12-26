// Run with node scripts/wallet-ui.mjs. Only loopback assets and in-memory API fixtures are allowed.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {createServer} from 'vite'
import react from '@vitejs/plugin-react'
import {chromium} from 'playwright'

const server=await createServer({
  configFile:false,envDir:false,mode:'staging',plugins:[react()],logLevel:'error',
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null,open:false},
  define:{'import.meta.env.JOTCADE_VERSION':'"0.0.1"','import.meta.env.JOTCADE_BUILT_AT':'"2026-12-01 00:00:00"'},
})
let browser
try{
  await server.listen()
  const origin='http://127.0.0.1:'+server.httpServer.address().port
  browser=await chromium.launch({executablePath:process.env.JOTCADE_CHROMIUM})
  for(const viewport of [{width:1440,height:900},{width:360,height:740}]){
    await checkWallet(origin,viewport)
  }
}finally{
  await browser?.close()
  await server.close()
}

async function checkWallet(origin,viewport){
  const mobile=viewport.width===360
  const context=await browser.newContext({baseURL:origin,viewport,isMobile:mobile,hasTouch:mobile,
    serviceWorkers:'block',reducedMotion:'reduce',locale:'en-US'})
  const page=await context.newPage()
  const issues=[],withdrawals=[],refunds=[],starts=[]
  const bank={name:'Sandbox Bank',last4:'4321'}
  const username='sandbox_artist'
  const now=Date.UTC(2026,10,3,12)
  const sale={kind:'sponsor',id:randomUUID(),gross:2000,creator:1600,platform:400,refunded:500,paid:now}
  const shared={kind:'club',gross:500,creator:400,platform:100,refunded:0,paid:now-86400000}
  const connected={connected:true,country:'RO',active:true,payouts:true,detailsSubmitted:true,currentlyDue:0}
  let account={connected:false,active:false,payouts:false,detailsSubmitted:false,currentlyDue:0}
  let funds={enabled:false,message:'Complete your setup.',balances:[],payouts:[]}
  const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
  page.setDefaultTimeout(15000)
  page.on('pageerror',error=>issues.push(error.message))
  await context.route('**/*',async route=>{
    const request=route.request()
    const url=new URL(request.url())
    if(url.origin!==origin){
      issues.push('External request blocked: '+url.origin)
      return route.abort()
    }
    const path=url.pathname
    if(!path.startsWith('/api/'))return route.continue()
    const json=data=>route.fulfill({json:data})
    if(request.method()==='GET'){
      if(path==='/api/session')return json({username})
      if(path==='/api/games/manage')return json({games:[],trash:[]})
      if(path==='/api/app-releases')return json({releases:[]})
    }else if(request.method()==='POST'){
      const data=request.postDataJSON()
      if(path==='/api/games/connect'){
        if(data.action==='status')return json(account)
        if(data.action==='start'){
          starts.push(data)
          account={...account,connected:true,country:data.country,currentlyDue:2}
          return json(account)
        }
      }
      if(path==='/api/games/payouts'){
        if(data.action==='status')return json(funds)
        if(data.action==='withdraw'){
          withdrawals.push(data)
          funds.balances[0].available-=data.amount
          funds.payouts.unshift({amount:data.amount,currency:data.currency,created:now,arrival:now+86400000,status:'in_transit'})
          return json({...funds,submitted:true})
        }
      }
      if(path==='/api/games/sponsors'&&data.action==='earnings')return json({mode:'test',rows:[sale,shared]})
      if(path==='/api/games/refund'){
        refunds.push(data)
        if(sale.pending)return json({pending:true})
        sale.refunded+=data.amount
        sale.gross-=data.amount
        sale.creator=sale.gross*0.8
        sale.platform=sale.gross-sale.creator
        return json({pending:false})
      }
    }
    issues.push('Unexpected '+request.method()+' '+path)
    return route.fulfill({status:400,json:{error:'Unexpected fixture request'}})
  })
  const dialog=page.getByRole('dialog',{name:'Earnings & payouts'})
  const button=name=>dialog.getByRole('button',{name,exact:true})
  const ready=async label=>{
    await dialog.getByText(label).first().waitFor()
    await dialog.locator('.creator-wallet[aria-busy="false"]').waitFor()
    await page.evaluate(()=>document.fonts.ready)
    const overflow=await dialog.evaluate(root=>{
      const visibleWidth=document.documentElement.clientWidth
      return [document.documentElement,root,...root.querySelectorAll('.dialog-body,.creator-wallet,.cw-box,nav,button,input,select')]
        .filter(node=>{
          const rect=node.getBoundingClientRect()
          return rect.x< -1||rect.right>visibleWidth+1||node.scrollWidth>node.clientWidth+1
        }).map(el=>[el.tagName,el.className,el.scrollWidth,el.clientWidth])
    })
    assert.deepEqual(overflow,[],String(label)+' overflow at '+viewport.width+'px')
    assert.deepEqual(issues,[])
  }
  try{
    await page.goto('/my-games?connect=refresh')
    await ready('Set up Stripe Express')
    await dialog.getByText(/setup link expired/).waitFor()
    const country=dialog.getByLabel('Business country')
    assert.equal(await country.inputValue(),'RO')
    await button('Connect with Stripe').click()
    await ready('Finish Stripe verification')
    assert.deepEqual(starts,[{action:'start',country:'RO'}])
    assert.equal(await button('Manage bank in Express').count(),0)
    await button('Payouts').click()
    await ready('Complete your setup.')
    assert.equal(await button('Withdraw to bank').count(),0)
    await button('Close').click()
    await dialog.waitFor({state:'hidden'})
    assert.equal(new URL(page.url()).search,'')
    account=connected
    await page.getByRole('button',{name:'Earnings & payouts',exact:true}).click()
    await ready('Payments enabled')
    assert(await button('Manage bank in Express').isEnabled())
    funds={enabled:true,balances:[
      {currency:'ron',available:1445,pending:3560,bank},
      {currency:'eur',available:1010,pending:0},
      {currency:'usd',available:0,pending:2500,bank:{name:'Test USD',last4:'2222'}},
    ],payouts:[]}
    await button('Payouts').click()
    await ready('Sandbox Bank •••• 4321')
    assert.equal(await button('Withdraw to bank').count(),3)
    const card=dialog.locator('.cw-box').filter({hasText:'Sandbox Bank'})
    const withdraw=card.getByRole('button',{name:'Withdraw to bank'})
    assert(await withdraw.isEnabled())
    assert.equal(await dialog.getByRole('button',{name:'Withdraw to bank',disabled:true}).count(),2)
    await withdraw.click()
    await ready('Amount in RON')
    const amount=dialog.getByLabel('Amount in RON')
    const review=button('Review amount')
    assert(await review.isDisabled())
    for(const invalid of ['0','-1.00','14.46','3.141']){
      await amount.fill(invalid)
      assert(await review.isDisabled())
    }
    await button('Use full amount').click()
    assert.equal(await amount.inputValue(),'14.45')
    await amount.fill('10,25')
    await review.click()
    await ready(/Send RON\s*10\.25 to Sandbox Bank •••• 4321/)
    assert.equal(await amount.isEditable(),false)
    assert.equal(withdrawals.length,0)
    await button('Confirm test payout').click()
    await ready(/Payout submitted/)
    assert.equal(withdrawals.length,1)
    assert.match(withdrawals[0].requestId,uuid)
    assert.deepEqual(withdrawals[0],{action:'withdraw',amount:1025,currency:'ron',bankLast4:'4321',requestId:withdrawals[0].requestId})
    await card.getByText(/RON\s*4\.20/).waitFor()
    await dialog.getByText('in transit',{exact:true}).waitFor()
    funds.payouts[0].status='paid'
    await button('Refresh payouts').click()
    await ready('paid')

    await button('Sales').click()
    await ready('Game sponsorship')
    assert.equal(await button('Refund payment').count(),1)
    const personal=dialog.locator('.cw-box').filter({hasText:'Game sponsorship'})
    const legacy=dialog.locator('.cw-box').filter({hasText:'Club membership'})
    assert.equal(await legacy.getByRole('button').count(),0)
    await personal.getByRole('button',{name:'Refund payment'}).click()
    await ready('Refund a payment')
    const refund=dialog.getByLabel('Amount in USD')
    const reason=dialog.getByLabel('Reason for refund')
    await refund.fill('20.01')
    await reason.fill('Customer request')
    assert(await review.isDisabled())
    await refund.fill('5.00')
    await reason.fill('No')
    assert(await review.isDisabled())
    await reason.fill('Customer request')
    await review.click()
    await ready(/Return USD\s*5\.00 to the original payment method/)
    assert(!await reason.isEditable()&&!await refund.isEditable())
    assert.equal(refunds.length,0)
    await button('Confirm test refund').click()
    await ready(/Refund recorded/)
    assert.equal(refunds.length,1)
    assert.match(refunds[0].request,uuid)
    assert.deepEqual(refunds[0],{id:sale.id,amount:500,expected:500,reason:'Customer request',request:refunds[0].request})
    for(const text of [/USD\s*15\.00/,/Refunded USD\s*10\.00/,/You USD\s*12\.00/,/Jotcade USD\s*3\.00/])
      await personal.getByText(text).waitFor()
    sale.pending={request:randomUUID(),amount:225}
    await button('Refresh sales').click()
    await ready('Check pending refund')
    await button('Check pending refund').click()
    await ready('Refund a payment')
    assert.equal(await refund.inputValue(),'2.25')
    assert.equal(await refund.isEditable(),false)
    assert.equal(await button('Use full amount').count(),0)
    await review.click()
    await ready(/Return USD\s*2\.25 to the original payment method/)
    await button('Confirm test refund').click()
    await ready(/Stripe is confirming the refund/)
    assert.equal(refunds.length,2)
    assert.equal(refunds[1].request,sale.pending.request)
    assert.equal(refunds[1].amount,sale.pending.amount)
    assert.equal(refunds[1].expected,1000)
    await personal.getByText(/USD\s*15\.00/).waitFor()
    assert.deepEqual(issues,[])
    console.log('Wallet '+viewport.width+'px · onboarding, withdrawal, refund, balances and layout passed')
  }catch(error){
    if(issues.length)console.error(issues)
    throw error
  }finally{await context.close()}
}
