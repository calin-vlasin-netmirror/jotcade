import {expect,test} from 'vitest'
import {amountText,currencyAmount,stripeConnectLink,toMinor} from './connectMoney'

test('cash input preserves minor units with both English and Romanian decimal separators',()=>{
  expect(toMinor('0,29','ron')).toBe(29)
  expect(toMinor(' 10.1 ')).toBe(1010)
  expect(toMinor('999999.99')).toBe(99999999)
  for(const n of ['-1','1e2','0.999','1,000.00','1000000','0','+1','1 200','NaN',''])expect(toMinor(n)).toBe(0)
  expect(toMinor('5.50','huf')).toBe(0)
  expect(toMinor('5','huf')).toBe(500)
  expect(toMinor('50','jpy')).toBe(50)
  expect(amountText(5)).toBe('0.05')
  expect(currencyAmount(2002,'ron')).toContain('20.02')
})

test('only Stripe Express HTTPS redirects are accepted',()=>{
  const link='https://connect.stripe.com/setup/test'
  expect(stripeConnectLink(link)).toBe(link)
  for(const u of ['/bad','http://connect.stripe.com','https://connect.stripe.com.fake.com','https://foo@connect.stripe.com','javascript:alert(1)'])
    expect(()=>stripeConnectLink(u)).toThrow()
})
