// Tokens are compared as data. No field access, input polling or hidden cursor.
function token(value:string){
  return value!=='prototype'&&value!=='constructor'&&/^(?:[A-Za-z0-9][A-Za-z0-9_-]{0,31}|-\d{1,16})$/.test(value)
}

export function readPattern(source:unknown){
  if(typeof source!=='string'||source.length>192)throw Error('Use a short string for advancePattern')
  const pattern=source.trim().split(/\s+/)
  if(!pattern[0]||pattern.length>32||!pattern.every(token))
    throw Error('Use 1–32 space-separated names or integer IDs in advancePattern')
  return pattern
}

export function advancePattern(index:unknown,symbol:unknown,pattern:readonly string[]){
  if(typeof index!=='number'||!Number.isInteger(index)||index<0||index>pattern.length)
    throw Error('Use an integer index from 0 to the advancePattern length')
  const event=typeof symbol==='number'&&Number.isSafeInteger(symbol)?String(symbol):symbol
  if(typeof event!=='string'||!token(event))
    throw Error('Use one token or a safe integer as the advancePattern symbol')
  if(index===pattern.length)return index
  return pattern[index]===event?index+1:0
}
