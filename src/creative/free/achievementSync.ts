import {loadRewards} from './rewards'

export type AwardAccount={slug:string;release:number;playerId:string}
export async function syncAwards(account:AwardAccount,mask?:number){
  const {slug,release}=account
  const response=await fetch('/api/player/achievements',{
    method:'POST',cache:'no-store',redirect:'error',keepalive:true,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({slug,release,mask}),
    signal:AbortSignal.timeout(15000)
  })
  if(!response.ok)throw Error('Unable to sync achievements')
  const data=await response.json()
  if(!Number.isInteger(data?.mask)||data.mask<0||data.mask>7)throw Error('Invalid award set')
  return data.mask as number
}

// No local preview or guest data is sent to another user. A slow read can
// complete after a win without overwriting badges unlocked in the meantime.
export function awardSession(guestKey:string,account:AwardAccount|undefined,change:(bits:number,synced:boolean)=>void,send=syncAwards){
  const key=account?'jotcade.free.account.'+JSON.stringify([account.playerId,account.slug,account.release]):guestKey
  let record=loadRewards(key),remote=0,seen=false,closed=false
  function notify(){
    if(closed)return
    change(record,seen&&(record&~remote)===0)
    try{localStorage.setItem(key,String(record))}catch{/* optional browser storage */}
  }
  async function refresh(mask?:number){
    if(!account||closed)return
    try{
      const result=await send(account,mask)
      if(closed)return
      remote|=result;record|=remote|loadRewards(key);seen=true
      notify()
      if(mask===undefined&&record&~remote)void refresh(record)
    }catch{notify()}
  }
  change(record,false)
  void refresh()
  return {
    earn(bits:number){
      const next=bits&7&~record
      if(next&&!closed){
        record|=next|loadRewards(key)
        notify()
        void refresh(record)
        return next
      }
      return 0
    },
    close(){closed=true}
  }
}
