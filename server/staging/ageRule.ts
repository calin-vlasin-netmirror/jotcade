// Accounts have a minimum age. The date of birth is used once and is not
// stored. Anyone can still play public games without an account.
export type AgeEnv={MINIMUM_AGE?:string}
export const minimumAge=(env:AgeEnv)=>/^1[3-8]$/.test(env.MINIMUM_AGE??'')?Number(env.MINIMUM_AGE):0

export function oldEnough(born:unknown,age:number,now:number):boolean|null{
  if(typeof born!=='string'||!/^(?:19|20)\d\d-\d\d-\d\d$/.test(born))return null
  const day=new Date(born+'T00:00:00Z')
  if(Number.isNaN(day.getTime())||day.toISOString().slice(0,10)!==born||day.getTime()>now)return null
  return String(Number(born.slice(0,4))+age)+born.slice(4)<=new Date(now).toISOString().slice(0,10)
}
const young='__Host-jotcade-young'
/** A refusal, or nothing when the account may be created. */
export function refuseAge(env:AgeEnv,born:unknown,cookie:string|null,now:number){
  const age=minimumAge(env)
  if(!age)return
  const reply=(status:number,error:string,headers?:HeadersInit)=>Response.json({error,age},{status,headers})
  const refused='You need to be at least '+age+' to have an account. You can still play the public games without one.'
  // Going back to type another date does not help for a day.
  if(cookie?.split(/;\s*/).includes(young+'=1'))return reply(403,refused)
  const ok=oldEnough(born,age,now)
  if(ok===null)return reply(400,'Enter your date of birth.')
  if(!ok)return reply(403,refused,{'Set-Cookie':young+'=1; Max-Age=86400; Path=/; Secure; HttpOnly; SameSite=Lax'})
}
