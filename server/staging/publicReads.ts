// The list of games and a game itself are the same for every visitor. While
// many people open them at once, one answer of the store serves all requests
// that reach this Worker within a few seconds. An answer that was taken down
// or changed is gone after that time.
export const freshFor=3000
/** One request fetches the next answer. The others get the last one for at most this long. */
export const spareFor=1000
const most=200,largest=512*1024
// Only finished data is kept. A Worker must not wait for the work of another request.
type Kept={until:number;headers:[string,string][];body:ArrayBuffer}

/** An answer that everybody waits for should take milliseconds. After this long the store is too busy. */
export const slowAfter=2500
/** Addresses that answer everybody in the same way. */
export const shared=/^\/api\/(?:explore|play\/(?:[a-z0-9-]{1,64}|u\/[a-f0-9]{32}))$/
/** The name of a question about public things, or nothing when the answer could be for one person. */
export function publicQuestion(data:object):string|undefined{
  const {action,creator,slug,daily,...rest}=data as Record<string,unknown>
  if(Object.keys(rest).length)return
  if(action==='feed'&&slug===undefined&&daily===undefined&&(creator===undefined||typeof creator==='string'))return JSON.stringify(['feed',creator??''])
  if(action==='board'&&creator===undefined&&typeof slug==='string')return JSON.stringify(['board',slug,!!daily])
}

export function publicReads(now=()=>Date.now()){
  const kept=new Map<string,Kept>()
  let noted=-60_000
  const read=async(key:string,ask:()=>Promise<Response>,slow?:()=>void):Promise<Response>=>{
    const known=kept.get(key),asked=now()
    if(known){
      if(known.until>now())return new Response(known.body,{headers:known.headers})
      known.until=now()+spareFor
    }
    let answer:Kept|undefined
    try{
      const response=await ask()
      // At most once a minute, because a busy store does not need more questions.
      if(slow&&now()-asked>slowAfter&&now()-noted>=60_000){noted=now();slow()}
      // Only a plain answer for everybody is shared. A refusal or a cookie belongs to one visitor.
      if(response.status!==200||response.headers.has('Set-Cookie'))return response
      const body=await response.arrayBuffer(),headers=[...response.headers] as [string,string][]
      if(body.byteLength<=largest)answer={until:now()+freshFor,headers,body}
      return new Response(body,{headers})
    }finally{
      kept.delete(key)
      if(answer){
        // A map keeps the order in which the answers came, so the oldest go first.
        for(const name of kept.keys())if(kept.size>=most)kept.delete(name);else break
        kept.set(key,answer)
      }
    }
  }
  return Object.assign(read,{forget:()=>kept.clear()})
}
