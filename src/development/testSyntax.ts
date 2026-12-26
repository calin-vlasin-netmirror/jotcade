// Shared with the plan parser. Keep the game simulator out of the plan store.
const buttons=['left','right','up','down','a','b','c','click']
export const numeric=/^(score|stage|state\.[a-zA-Z_]\w*)\s*(==|>=|<=|>|<|=)\s*(-?\d+(?:\.\d+)?)$/
export const visible=/^visible (#[\da-f]{6}|[a-z][a-z0-9_]*)$/i
export const duoNumeric=/^(p1|p2)\s*(==|>=|<=|>|<|=)\s*(\d+)$/
function controls(keys:string){
  return keys.toLowerCase().split('+').reduce((mask,key)=>{
    if(key==='idle')return mask
    if(!buttons.includes(key))throw Error('Unknown control '+key)
    return mask|(1<<buttons.indexOf(key))
  },0)
}

export function parseTest(value:string){
  const duo=/^duo\s+/i.test(value.trim())
  const [goal,...actions]=value.trim().replace(/^duo\s+/i,'').split(':').reverse()
  if(actions.length&&!goal.trim())throw Error('Add the expected outcome after the colon.')
  const test=goal.trim()||'draw'
  const valid=duo?duoNumeric.test(test)||['winner1','winner2','tie'].includes(test):numeric.test(test)||visible.test(test)
  if(actions.length>1||!['win','lose','running','draw'].includes(test)&&!valid)throw Error('Use a supported test such as right 60: score >= 1')
  const sequence=(actions[0]??(duo?'idle/idle 1':'idle 1')).split(',').map(a=>{
    const match=/^([a-z+]+)(?:\/([a-z+]+))?\s+(\d{1,3})$/i.exec(a.trim())
    if(!match)throw Error('Use a control and tick count before the colon.')
    if(duo!==!!match[2])throw Error('For two players use duo right/idle 35: running')
    return {mask:controls(match[1]),ticks:Number(match[3]),...(duo?{partner:controls(match[2])}:{})}
  })
  if(sequence.some(s=>s.ticks<1)||sequence.reduce((n,s)=>n+s.ticks,0)>300)throw Error('Keep the test between 1 and 300 ticks.')
  return {sequence,test,...(duo?{duo:true}:{})}
}
