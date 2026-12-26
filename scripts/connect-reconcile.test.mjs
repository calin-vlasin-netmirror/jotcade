import {test} from 'node:test'
import assert from 'node:assert/strict'
import {reconcile} from './connect-reconcile.mjs'

function fixture(refunded=false){
  const recipient='acct_recipient'
  const amount=2500,fee=500,payment='pi_test'
  const row=(id,amount,currency,bt)=>({id,amount,currency,balance_transaction:bt,
    livemode:false,paid:true,status:'succeeded',refunded,amount_refunded:refunded?amount:0})
  const txn=(amount,fee)=>({amount,fee,net:amount-fee,currency:'ron'})
  const rows={
    'payment_intents/pi_test':{id:payment,amount,amount_received:amount,currency:'usd',application_fee_amount:fee,
      transfer_data:{destination:recipient},latest_charge:'ch_main',livemode:false,status:'succeeded'},
    'charges/ch_main':{...row('ch_main',amount,'usd',{...txn(11250,300),exchange_rate:4.5,
      fee_details:[{amount:300,currency:'ron',type:'stripe_fee'}]}),application_fee_amount:fee,
      payment_intent:payment,amount_captured:amount,transfer_data:{destination:recipient},transfer:'tr_move',application_fee:'fee_app'},
    'transfers/tr_move':{...row('tr_move',11250,'ron',txn(-11250,0)),destination:recipient,destination_payment:'py_recv',
      source_transaction:'ch_main',reversed:refunded,amount_reversed:refunded?11250:0},
    'application_fees/fee_app':{...row('fee_app',2250,'ron',txn(2250,0)),account:recipient,charge:'py_recv'},
    'charges/py_recv':{...row('py_recv',11250,'ron',txn(11250,2250)),source_transfer:'tr_move'}
  }
  const api=async(path,data,idem,account,method)=>{
    assert.equal(data,undefined)
    assert.equal(idem,undefined)
    assert.equal(method,undefined)
    const [resource,query]=path.split('?')
    assert.equal(account,resource==='charges/py_recv'?recipient:undefined)
    if(!resource.startsWith('payment_intents/'))assert.equal(new URLSearchParams(query).get('expand[]'),'balance_transaction')
    return rows[resource]
  }
  return {run:()=>reconcile({api,payment,recipient,amount,fee,refunded}),rows}
}

test('settlement honors FX, Stripe costs and recipient scope without logging identifiers',async()=>{
  const {run,rows}=fixture()
  const result=await run()
  assert.deepEqual(result.sale,{currency:'usd',amount:2500,creator:2000,platform:500})
  assert.deepEqual(result.originalSettlement.platformNet,{currency:'ron',amount:1950})
  assert.deepEqual(result.originalSettlement.stripeFee,{currency:'ron',amount:300})
  assert.equal(result.originalSettlement.creator.net,9000)
  assert.doesNotMatch(JSON.stringify(result),/(pi|ch|fee|acct|tr|py)_/)
  rows['charges/py_recv'].balance_transaction.net+=1
  await assert.rejects(run,/creator payment balance/)
})

test('full refunds require both a transfer reversal and an application fee refund',async()=>{
  const {run,rows}=fixture(true)
  assert.equal((await run()).refunded,true)
  rows['application_fees/fee_app'].amount_refunded=0
  await assert.rejects(run,/application fee refund/)
  rows['application_fees/fee_app'].amount_refunded=2250
  rows['transfers/tr_move'].amount_reversed=0
  await assert.rejects(run,/transfer reversal/)
})
