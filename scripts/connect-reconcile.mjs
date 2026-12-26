// Read-only sandbox verification. All amounts remain integer minor units.
// A charge in USD may settle in RON. Never add amounts in different currencies.
const requireMatch=(ok,field)=>{if(!ok)throw Error('Connect: '+field)}
const currency=value=>typeof value==='string'&&/^[a-z]{3}$/.test(value)
const ref=value=>typeof value==='string'?value:value?.id
const minor=Number.isSafeInteger
const near=(a,b)=>Math.abs(a-b)<=1
function balance(object,label,debit=false){
  const b=object.balance_transaction
  requireMatch(b&&currency(b.currency)&&minor(b.amount)&&minor(b.fee)&&minor(b.net)&&
    b.amount-b.fee===b.net&&b.amount*(debit?-1:1)>0,label+' balance')
  const gross=Math.abs(b.amount)
  if(b.currency===object.currency)requireMatch(gross===object.amount,label+' gross')
  else if(b.exchange_rate!=null)requireMatch(Number.isFinite(b.exchange_rate)&&b.exchange_rate>0&&
    near(gross,Math.round(object.amount*b.exchange_rate)),label+' FX')
  return {currency:b.currency,gross,fees:b.fee,net:b.net}
}

export async function reconcile({api,payment,recipient,amount,fee,refunded=false}){
  requireMatch(/^pi_[A-Za-z0-9]+$/.test(payment)&&/^acct_[A-Za-z0-9]+$/.test(recipient)&&
    minor(amount)&&minor(fee)&&amount>fee&&fee>0&&typeof refunded==='boolean','test payment inputs')
  const get=async (path,account)=>{
    const row=await api(path,undefined,undefined,account)
    requireMatch(row?.livemode!==true,'live object refused')
    return row
  }
  const intent=await get('payment_intents/'+payment)
  const chargeId=ref(intent.latest_charge)
  requireMatch(intent.livemode===false&&intent.id===payment&&intent.status==='succeeded'&&
    intent.currency==='usd'&&intent.amount_received===amount&&intent.amount===amount&&
    intent.application_fee_amount===fee&&ref(intent.transfer_data?.destination)===recipient&&
    /^ch_[A-Za-z0-9]+$/.test(chargeId),'payment intent')
  const expand='?expand%5B%5D=balance_transaction'
  const charge=await get('charges/'+chargeId+expand)
  requireMatch(charge.id===chargeId&&charge.livemode===false&&charge.paid&&charge.status==='succeeded'&&
    ref(charge.payment_intent)===payment&&charge.currency==='usd'&&charge.amount===amount&&charge.amount_captured===amount&&
    charge.application_fee_amount===fee&&ref(charge.transfer_data?.destination)===recipient,'platform charge')
  const transferId=ref(charge.transfer),feeId=ref(charge.application_fee)
  requireMatch(/^tr_[A-Za-z0-9]+$/.test(transferId)&&/^fee_[A-Za-z0-9]+$/.test(feeId),'transfer or fee pending')
  const [transfer,application]=await Promise.all([
    get('transfers/'+transferId+expand),get('application_fees/'+feeId+expand)
  ])
  const creditId=ref(transfer.destination_payment)
  requireMatch(transfer.livemode===false&&transfer.id===transferId&&ref(transfer.destination)===recipient&&
    ref(transfer.source_transaction)===chargeId&&/^(py|ch)_[A-Za-z0-9]+$/.test(creditId)&&
    minor(transfer.amount)&&transfer.amount>0&&currency(transfer.currency),'transfer linkage')
  requireMatch(application.livemode===false&&application.id===feeId&&ref(application.account)===recipient&&
    [chargeId,creditId].includes(ref(application.charge))&&minor(application.amount)&&
    application.amount>0&&currency(application.currency),'application fee linkage')
  const credit=await get('charges/'+creditId+expand,recipient)
  requireMatch(credit.livemode===false&&credit.id===creditId&&credit.paid&&credit.status==='succeeded'&&
    (!credit.source_transfer||ref(credit.source_transfer)===transferId)&&minor(credit.amount)&&credit.amount>0&&
    currency(credit.currency),'creator payment')
  const gross=balance(charge,'platform charge')
  const debit=balance(transfer,'transfer',true)
  const commission=balance(application,'platform fee')
  const creator=balance(credit,'creator payment')
  // Compare the gross transfer to the charge in their common settlement
  // currency, or to the original transaction when settlement currencies differ.
  if(transfer.currency==='usd')requireMatch(transfer.amount===amount,'USD transfer')
  else if(transfer.currency===gross.currency)requireMatch(near(transfer.amount,gross.gross),'converted transfer')
  else requireMatch(debit.currency===gross.currency&&near(debit.gross,gross.gross),'transfer settlement')
  if(credit.currency===transfer.currency)requireMatch(credit.amount===transfer.amount,'creator gross')
  if(application.currency==='usd')requireMatch(application.amount===fee,'USD application fee')
  else if(application.currency===transfer.currency)
    requireMatch(near(application.amount,Math.round(transfer.amount*fee/amount)),'converted application fee')
  else requireMatch(commission.currency===gross.currency&&near(commission.gross,Math.round(gross.gross*fee/amount)),'fee settlement')
  requireMatch(near(creator.net,Math.round(creator.gross*(amount-fee)/amount)),'creator share')
  const processing=(charge.balance_transaction.fee_details??[]).filter(v=>v.type==='stripe_fee')
  requireMatch(processing.every(v=>minor(v.amount)&&v.currency===gross.currency),'processing fee currency')
  for(const [label,row] of [['charge',charge],['creator credit',credit],['application fee',application]]){
    requireMatch(row.refunded===refunded&&row.amount_refunded===(refunded?row.amount:0),label+' refund')
  }
  requireMatch(transfer.reversed===refunded&&transfer.amount_reversed===(refunded?transfer.amount:0),'transfer reversal')
  // Original balance deltas are retained for audit even after a full reversal.
  // Refunding the sale does not imply the processor has returned its fees.
  const same=gross.currency===debit.currency&&gross.currency===commission.currency
  return {
    sale:{currency:'usd',amount,creator:amount-fee,platform:fee},refunded,
    originalSettlement:{charge:gross,transfer:debit,platformFee:commission,creator,
      stripeFee:processing.length?{currency:gross.currency,amount:processing.reduce((n,v)=>n+v.amount,0)}:null,
      platformNet:same?{currency:gross.currency,amount:gross.net+debit.net+commission.net}:null}
  }
}
