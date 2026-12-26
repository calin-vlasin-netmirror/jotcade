import {createElement} from 'react'
import {renderToStaticMarkup as html} from 'react-dom/server'
import {expect,test} from 'vitest'
import {checkAgain,checkoutLink,checkoutReturn,OpenCheckouts,StripeEarnings,StripeOption,
  type PaymentState,type StripeSale} from './MarketCheckout'
import {MarketLibrary,type MarketDetails} from './MarketTools'

const token='89b3cf49-e7d4-4cbd-8134-14d592c67972'

test('both Checkout return paths identify an order, with no payment or cancellation authority',()=>{
  for(const result of ['cancel','success']){
    expect(checkoutReturn('?market='+token+'&result='+result+'&paid=true&cancel=true')).toBe(token)
  }
  for(const query of ['?market='+token,'?result=success','?result=paid&market='+token,
    '?market='+token+'&result=cancel&result=success','?market='+token+'&market='+token+'&result=success',
    '?result=success&market=../../../other','?result=success&market='+token+'0']){
    expect(checkoutReturn(query)).toBeUndefined()
  }
})

test('allows only hosted Stripe Checkout sessions from the sandbox',()=>{
  const url='https://checkout.stripe.com/c/pay/cs_test_Eg13GT#hosted-session'
  expect(checkoutLink(url)).toBe(url)
  const hosted=url.replace('/c/pay/','/g/pay/')
  expect(checkoutLink(hosted)).toBe(hosted)
  for(const invalid of [undefined,'javascript:alert(1)',url.replace('cs_test','cs_live'),url.replace('https','http'),
    url.replace('stripe.com','stripe.com.example.net'),url.replace('stripe.com','stripe.com:1234'),
    url.replace('//','//user:pass@'),url.replace('/c/pay','/billing'),url.replace('Eg13GT','Eg13GT/another')]){
    expect(()=>checkoutLink(invalid)).toThrow(/verify/)
  }
})

test('USD alternative requires a valid listing price and labels demo beneficiaries',()=>{
  const render=(price:number,demo=false)=>html(createElement(StripeOption,{price,demo,busy:false,start:()=>{}}))
  for(const price of [0,45,51,90.5,1005,NaN])expect(render(price)).toBe('')
  expect(render(50)).toContain('$0.50')
  expect(render(105)).toContain('$1.05')
  expect(render(1000)).toContain('$10.00')
  expect(render(105)).not.toContain('preset')
  expect(render(105,true)).toContain('preset Stripe sandbox accounts')
})

test('resume and cancel appear only on open sessions and polling ends on settled or manual review states',()=>{
  const render=(state:PaymentState)=>html(createElement(OpenCheckouts,{busy:false,check:()=>{},
    orders:[{offer:'fox',title:'Fox race',token,state,gross:105}]}))
  expect(render('open')).toMatch(/Resume checkout.*Cancel checkout/)
  for(const state of ['review','processing','opening','refunding'] as const){
    expect(render(state)).toContain('Check status')
    expect(render(state)).not.toMatch(/Resume checkout|Cancel checkout|Stripe payment confirmed/)
  }
  for(const state of ['processing','opening','refunding'] as const)expect(checkAgain(state)).toBe(true)
  for(const state of ['paid','open','expired','refunded','review'] as const)expect(checkAgain(state)).toBe(false)
  expect(checkAgain('open',true)).toBe(true)
  expect(checkAgain('review',true)).toBe(false)
})

test('owner and partner see the same cents, original channel and transfer reversals in a separate ledger',()=>{
  const sale:StripeSale={title:'Fox race',created:Date.now(),offer:'fox',direct:1,role:'owner',state:'paid',gross:105,
    owner:71,partner:23,platform:11,transfers:2,reversals:0}
  const render=(change:Partial<StripeSale>)=>html(createElement(StripeEarnings,{sales:[{...sale,...change}]}))
  const original=render({})
  expect(original).toMatch(/Transferred.*Creator link.*\$1\.05.*Creator · you.*\$0\.71.*\$0\.23.*\$0\.11.*2 transfers · 0 reversals/)
  expect(render({role:'partner'})).toContain('Collaborator · you')
  expect(render({direct:0,owner:63,partner:21,platform:21})).toMatch(/Standard.*\$0\.63.*\$0\.21.*\$0\.21/)
  expect(render({state:'refunding',reversals:1})).not.toContain('$0.00 retained')
  expect(render({state:'refunded',reversals:2})).toContain('2 transfers · 2 reversals · Split reversed · $0.00 retained')
  expect(original).not.toContain('test coins')
})

test('receipt states the payment unit and removes access after Stripe refunds',()=>{
  const data:MarketDetails={viewer:'lynx',teams:[],shares:[],receipts:[{kind:'premium',version:1,premiumVersion:2,slug:'fox',
    state:'active',title:'Fox race',offer:'fox',owner:'creator',gross:105,created:Date.now(),release:1,copy:null,slots:null,stripe:1}]}
  const render=()=>html(createElement(MarketLibrary,{data,busy:false,refresh:async()=>{}}))
  const payment=()=>JSON.parse(decodeURIComponent(/application\/json;charset=utf-8,([^"]+)/.exec(render())![1])).payment
  expect(render()).toContain('$1.05 USD · Stripe sandbox')
  expect(payment()).toEqual({method:'stripe_test',currency:'USD',cents:105})
  data.receipts[0].state='refunded'
  expect(render()).not.toMatch(/Play edition|Request a refund/)
  data.receipts[0].stripe=0
  expect(render()).toContain('105 test coins')
  expect(payment()).toEqual({method:'test_coins',coins:105})
})
