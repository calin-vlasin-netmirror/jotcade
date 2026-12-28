import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {expect,test} from 'vitest'
import {MarketLibrary,PastPurchases,permission,revenueTip,SaleNotice,type MarketDetails,type PastPurchase} from './MarketTools'
import {splitCoins} from '../server/staging/marketTeams'
import {estimateSales,MarketCalculator} from './MarketCalculator'

test('Help me earn matches the ledger for every allowed split and rounds per purchase',()=>{
  const errors=[]
  for(let price=0;price<=1000;price+=5)for(let percent=0;percent<=75;percent+=5){
    const result=estimateSales({price,visitors:237,rate:4.5,percent,linked:true})!
    for(const linked of [false,true]){
      const {owner,platform,amount}=splitCoins(price,linked,percent)
      const {each,total}=linked?result.direct!:result.standard
      if(result.orders!==10||result.gross!==price*10||each.owner!==owner||each.platform!==platform||each.partner!==amount||
          total.owner!==owner*10||total.platform!==platform*10||total.partner!==amount*10)errors.push({price,percent,linked})
    }
  }
  expect(errors).toEqual([])
})

test('simulations handle no traffic, free packs, unavailable links and invalid input',()=>{
  const base={price:105,visitors:100,rate:5,percent:25,linked:true}
  expect(estimateSales(base)).toMatchObject({gross:525,orders:5,standard:{total:{owner:315,partner:105,platform:105}},
    direct:{total:{owner:355,partner:115,platform:55}}})
  expect(estimateSales({...base,price:0,linked:false})).toMatchObject({gross:0,direct:null,standard:{each:{owner:0,partner:0,platform:0}}})
  expect(estimateSales({...base,visitors:0})).toMatchObject({orders:0,gross:0})
  expect(estimateSales({...base,visitors:100000,rate:100,price:1000})).toMatchObject({orders:100000,gross:100000000})
  for(const bad of [{price:2},{price:1005},{rate:NaN},{rate:0.01},{rate:101},{visitors:-1},{visitors:1.1},{visitors:100001},{percent:80}]){
    expect(estimateSales({...base,...bad})).toBeNull()
  }
})

test('calculator keeps pending invitations out of estimates and exposes only eligible channels',()=>{
  const props={price:105,visitors:8,sales:2,linked:true,premium:true}
  const team={partner:'badger',percent:25,accepted:null}
  const render=(accepted:number|null,linked=true)=>renderToStaticMarkup(createElement(MarketCalculator,{...props,linked,team:{...team,accepted}}))
  expect(render(null)).toContain('pending invitation')
  expect(render(null)).toContain('50 extra test coins')
  expect(render(42)).toContain('40 extra test coins')
  expect(render(42)).toContain('Use observed 25%')
  expect(render(42,false)).not.toContain('extra test coins')
  expect(render(42,false)).toContain('Simulation only')
  expect(renderToStaticMarkup(createElement(MarketCalculator,{...props,price:5}))).toContain('same amount on both channels')
})

test('all valid prices and partner percentages preserve whole coins and the channel fee',()=>{
  const errors=[]
  for(const direct of [false,true])for(let gross=0;gross<=1000;gross+=5)for(let percent=0;percent<=75;percent+=5){
    const {owner,amount,platform}=splitCoins(gross,direct,percent)
    const fee=Math.ceil(gross*(direct?1:2)/10)
    if(platform!==fee||amount!==Math.floor((gross-fee)*percent/100)||owner+amount+platform!==gross||
      ![owner,amount,platform].every(value=>value>=0&&Number.isInteger(value)))errors.push({gross,direct,percent})
  }
  expect(errors).toEqual([])
})

test('store suggestions consider free items, sample size, conversion and repeat visits',()=>{
  const base={visitors:20,sales:4,repeatVisits:5,price:50,plays:90,kind:'frame' as const}
  expect(revenueTip({...base,price:0})).toContain('free item')
  expect(revenueTip({...base,visitors:0})).toContain('Share')
  expect(revenueTip({...base,visitors:4})).toContain('more store visits')
  expect(revenueTip({...base,sales:0})).toContain('lower price')
  expect(revenueTip(base)).toContain('supporter pass')
  expect(revenueTip({...base,kind:'pass'})).not.toContain('supporter pass')
  expect(revenueTip({...base,repeatVisits:4})).not.toContain('supporter pass')
})

test('library presents usable license receipts and drops play and edit links after refunds',()=>{
  const receipt={kind:'premium' as const,version:1,premiumVersion:2,slug:'fox',state:'active',title:'Sky run',
    offer:'edition-one',owner:'fox',gross:25,created:Date.now(),release:1,copy:null,slots:null}
  const data:MarketDetails={viewer:'lynx',teams:[],shares:[],receipts:[receipt]}
  const render=()=>renderToStaticMarkup(createElement(MarketLibrary,{data,busy:false,refresh:async()=>{}}))
  const content=render()
  expect(content).toContain('/play/fox?edition=edition-one')
  expect(content).toContain('jotcade-edition-one.json')
  expect(content).toContain(permission('premium'))
  data.receipts=[{...receipt,state:'refunded'},{...receipt,offer:'template',kind:'template',state:'refunded',copy:'private-uuid'}]
  expect(render()).not.toMatch(/Play edition|Open copy|Request a refund/)
  expect(render()).toContain('license ended')
})

test('a license without a copy offers a new one, unless the copy waits in Trash',()=>{
  const receipt={kind:'template' as const,version:1,premiumVersion:null,slug:null,state:'active',title:'Sky run',
    offer:'pack',owner:'fox',gross:25,created:Date.now(),release:1,copy:null as string|null,trashed:0 as 0|1,slots:null}
  const render=(more={})=>renderToStaticMarkup(createElement(MarketLibrary,{busy:false,refresh:async()=>{},
    data:{viewer:'lynx',teams:[],shares:[],receipts:[{...receipt,...more}]}}))
  expect(render()).toContain('Get a new copy')
  expect(render({copy:'private-uuid'})).toContain('/studio/private-uuid')
  expect(render({trashed:1})).toContain('Restore it in My Games')
  for(const more of [{copy:'private-uuid'},{trashed:1},{state:'refunded'},{kind:'frame'},{kind:'art'}])
    expect(render(more)).not.toContain('Get a new copy')
})

test('past shop purchases keep the refund request, but only an edition stays playable',()=>{
  const item:PastPurchase={offer:'one',kind:'pass',version:1,title:'Sky run',state:'active',created:Date.now()}
  const render=(more:Partial<PastPurchase>={})=>renderToStaticMarkup(createElement(PastPurchases,
    {items:[{...item,...more}],slug:'fox',busy:false,refresh:async()=>{}}))
  expect(render()).toContain('Your previous supporter pass · v1')
  expect(render()).toContain('Request a refund')
  expect(render()).not.toContain('Play edition')
  expect(render({kind:'premium'})).toContain('/play/fox?edition=one')
  expect(render({kind:'premium'})).not.toContain('This item ended')
  expect(render({state:'open'})).toContain('Refund request · open')
  for(const more of [{state:'open'},{created:Date.now()-15*86400000}])expect(render(more)).not.toContain('Request a refund')
})

test('a listing is presented as on sale only for the current public version',()=>{
  const sale={version:1,price:100,active:1,slug:'fox' as string|null,stripe:1 as const,stripeReady:1 as const}
  const render=(more={})=>renderToStaticMarkup(createElement(SaleNotice,{sale:{...sale,...more},busy:false,relist:()=>{}}))
  expect(render()).toContain('Test checkout is available')
  expect(render({slug:null})).toContain('This listing belongs to v1')
  expect(render({slug:null})).toContain('List the current version')
  expect(render({slug:null})).not.toContain('Test checkout')
  expect(render({active:0,slug:null})).toBe('')
})
