// Only test commands, engine metrics and measured numbers may reach Studio.
export function interactionFailure(reason:string,outcome:string,keyboard=false){
  const [kind,field,actions,result,phase,ticks,...extra]=reason.split('|')
  if(kind!=='Playtest behavior mismatch. interaction'||extra.length||
    !['score','stage','running','won','lost','counter'].includes(field)||!actions||actions.length>200||!result)return
  const commands=actions.split(';').map(c=>c.trim().toLowerCase())
  if(commands.length>32||commands.some(c=>!/^(?:(?:wait|(?:left|right|up|down|a|b|c)(?:\+(?:left|right|up|down|a|b|c))*)(?: +\d{1,3})?|tap +\d{1,3} +\d{1,3})$/.test(c)))return
  const values=/^(?:Observed (-?[\d.]{1,18})|Missing numeric or boolean value) \(expected (>=|<=|<|>|=) (-?[\d.]{1,18})\)\.?$/.exec(result)
  if(!values||!Number.isFinite(Number(values[3]))||values[1]&&!Number.isFinite(Number(values[1])))return
  const keys:Record<string,string>={a:'Space',b:'E',c:'Q'}
  const steps=commands.map(c=>keyboard?c.replace(/\b[abc]\b/g,k=>keys[k]):c).join(' → ')
  const status=phase==='late'?'One tick late. ':['won','lost','running'].includes(phase)&&/^\d{1,3}$/.test(ticks)?'Tick '+ticks+' ('+phase+'). ':''
  const comparison=({'>=':'at least','<=':'at most','>':'above','<':'below'} as Record<string,string>)[values[2]]??'='
  const label=field==='won'?'victory':field==='lost'?'defeat':field
  const actual=values[1]===undefined?'missing':values[1]
  const detail=keyboard&&['won','lost','running'].includes(field)&&comparison==='='&&['0','1'].includes(values[3])
    ?'Expected '+(values[3]==='1'?'':'no ')+(field==='running'?'ongoing play':label)+'. '
    :'Expected '+label+' '+comparison+' '+values[3]+', got '+actual+'. '
  return {diagnostic:'playtest_interaction',
    error:'Playtest failed after '+(steps.length>72?steps.slice(0,69)+'…':steps)+'. '+detail+status+outcome}
}
