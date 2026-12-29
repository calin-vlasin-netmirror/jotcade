// Intentionally outside both Worker entry graphs. For an offline operator build
// only. Never bind this operation to a public request or an administrator form.
import type {DurableObjectState,R2Bucket} from '@cloudflare/workers-types'
import {loadBackup,readManifest} from './staging/backup'
type RecordPoint={store:string;object:string;at:number;bookmark:string}
type RecoveryBucket=Pick<R2Bucket,'get'|'put'>

export async function reviewCheckpoint(state:DurableObjectState,bucket:RecoveryBucket,
  store:string,at:number,now=Date.now()){
  if(!/^jotcade-(staging|production)-v1$/.test(store)||!Number.isSafeInteger(at)||at>=now||now-at>=28*86400000)
    throw Error('Invalid recovery target or timestamp')
  const key='ops/'+store+'/recovery-'+String(Math.floor(at/21600000)%112).padStart(3,'0')+'.json'
  const point=await (await bucket.get(key))?.json<RecordPoint>()
  if(!point||point.store!==store||state.id.name!==store||point.object!==String(state.id)||
    point.at!==at||!point.bookmark||typeof point.bookmark!=='string')throw Error('Stale or mismatched checkpoint')
  return {at,store,object:point.object,bookmark:point.bookmark}
}

export async function restoreOffline(state:DurableObjectState,bucket:RecoveryBucket,point:RecordPoint,confirm:string){
  const checked=await reviewCheckpoint(state,bucket,point.store,point.at)
  if(confirm!=='RESTORE '+checked.store+' '+checked.at||point.object!==checked.object||point.bookmark!==checked.bookmark)
    throw Error('Recovery authorization mismatch')
  // Keep a private fallback before scheduling a restart. Do not overwrite the
  // safety marker if the operator accidentally retries the same restoration.
  const path='ops/'+checked.store+'/before-'+checked.at+'.json'
  const current=await state.storage.getCurrentBookmark()
  const saved=await bucket.put(path,JSON.stringify({object:checked.object,store:checked.store,bookmark:current,at:Date.now()}),
    {onlyIf:{etagDoesNotMatch:'*'}})
  if(!saved)throw Error('Pre-restore bookmark already exists')
  const undo=await state.storage.onNextSessionRestoreBookmark(checked.bookmark)
  // Persist the provider's exact undo bookmark before aborting the instance.
  await bucket.put(path.replace('.json','-undo.json'),JSON.stringify({object:checked.object,bookmark:undo,at:Date.now()}))
  state.abort('Offline recovery scheduled')
}

/**
 * Replaces the whole store with a daily copy, when Cloudflare's own history
 * cannot help. The marker written first undoes it. People sign in again.
 */
export async function restoreCopyOffline(state:DurableObjectState,bucket:RecoveryBucket,copies:R2Bucket,
  store:string,stamp:string,confirm:string){
  if(state.id.name!==store||confirm!=='REPLACE '+store+' WITH '+stamp)throw Error('Recovery authorization mismatch')
  const manifest=await readManifest(copies,store,stamp)
  const saved=await bucket.put('ops/'+store+'/before-'+stamp+'.json',JSON.stringify({object:String(state.id),store,
    bookmark:await state.storage.getCurrentBookmark(),at:Date.now()}),{onlyIf:{etagDoesNotMatch:'*'}})
  if(!saved)throw Error('Pre-restore bookmark already exists')
  await state.storage.deleteAll()
  return loadBackup(state.storage,copies,manifest)
}
