import {useEffect, useMemo, useSyncExternalStore} from 'react'
import {worldGame,type Game} from './catalog'
import {checkpointUpdate,validWorldTape,type WorldResult} from './game2d/resume'
import type { Checkpoint } from './game/checkpoint'
import {checkpoint, replayCheckpoint} from './game/checkpoint'
import type {Run} from './game/engine'
import {api, hosted, type ReleaseIdentity} from './projects'
import {builtin, describe, validRound, type Cloud, type PlayerIdentity, type PlaySave} from './progress'
import {lastRules, markRules, readCopy, writeCopy, type LocalCopy} from './save-storage'

type State={
  favorite:boolean
  favoriting:boolean
  favoriteError:string
  ready:boolean
  player:PlayerIdentity|null
  save:PlaySave|null
  guest:PlaySave|null
  conflict:PlaySave|null
  notice:string
  syncing:boolean
  pending:boolean
  incompatible:boolean
  previousRun?:Cloud['previousRun']
  localError:boolean
}

function equal(a:PlaySave,b:PlaySave){
  return a.round===b.round && a.checkpoint.tick===b.checkpoint.tick && a.checkpoint.tape===b.checkpoint.tape
}

// The cloud copy can be an earlier point of this very run, because the reply to
// our own last write was lost. Continuing it cannot discard anyone's progress.
function continues(game:Game,local:PlaySave,cloud:PlaySave){
  const a=local.checkpoint,b=cloud.checkpoint
  if(local.round!==cloud.round || a.schema!==b.schema || a.config!==b.config || b.tick>a.tick)return false
  if(worldGame(game.config))return a.tape.startsWith(b.tape)
  // Runner tapes are packed. Compare the moves, not the strings.
  const mine=replayCheckpoint(game.config,a)?.moves,theirs=replayCheckpoint(game.config,b)?.moves
  return !!mine && !!theirs && theirs.every((move,i)=>move===mine[i])
}

// All writes for one player/game/compatibility are serialized. A late response
// may advance our server revision, but cannot replace a newer local checkpoint.
class GameProgress {
  readonly release:ReleaseIdentity|undefined
  private endpoint:string
  private listeners=new Set<()=>void>()
  private slot=''
  private key=''
  private confirmed:PlaySave|null=null
  private state:State={ready:false,player:null,save:null,guest:null,conflict:null,notice:'',favorite:false,favoriting:false,favoriteError:'',
    syncing:false,pending:false,incompatible:false,localError:false}
  constructor(private game:Game){
    this.release=game.preview ? undefined : game.release??builtin(game.slug)?.release
    this.endpoint='/api/player/progress/'+game.slug
    if(!this.release)this.state.ready=true
  }
  subscribe=(cb:()=>void)=>{this.listeners.add(cb);return ()=>{this.listeners.delete(cb)}}
  snapshot=()=>this.state
  private patch(fields:Partial<State>){
    this.state={...this.state,...fields}
    for(const cb of this.listeners)cb()
  }
  private async local(key:string):Promise<LocalCopy|null>{
    const entry=await readCopy(key)
    const save=entry?.save
    if(!entry||!save||!validRound(save.round)||!Number.isSafeInteger(save.revision)||
      !Number.isSafeInteger(save.best)||!Number.isSafeInteger(save.updated))return null
    // 2D games replay in the simulation worker on resume. The server replays
    // every input independently before accepting scores or cloud saves.
    if(worldGame(this.game.config)) {
      if(!this.release || !validWorldTape(save.checkpoint,this.release.compatibility,this.game.config) ||
        !Number.isSafeInteger(save.score) || !['paused','lost','won'].includes(save.status))return null
      return entry
    }
    const replay=replayCheckpoint(this.game.config,save.checkpoint)
    if(!replay || replay.tick===0)return null
    return {pending:!!entry.pending,save:describe(replay,save.round,save.checkpoint,save.number,
      save.best,save.revision,save.updated)}
  }
  async load(){
    if(!this.release || this.state.ready)return
    const {gameId,compatibility}=this.release
    const guestKey='guest/'+gameId+'/'+compatibility
    const guestTask=this.local(guestKey)
    let cloud:Cloud & {release?:ReleaseIdentity}={player:null,save:null,incompatible:false}
    let notice=''
    if(hosted){
      try{
        const result=await api<typeof cloud>(this.endpoint)
        if(result.player && (result.release?.gameId!==gameId || result.release.compatibility!==compatibility)){
          notice='A new version is live. Reload to sync your progress.'
        }else cloud=result
      }catch{notice='Account unavailable. Playing as a guest on this device.'}
    }
    const guest=await guestTask
    this.slot=(cloud.player?.id??'guest')+'/'+gameId
    this.key=this.slot+'/'+compatibility
    const local=cloud.player ? await this.local(this.key) : guest
    this.confirmed=cloud.save
    let save=cloud.player?cloud.save:local?.save??null
    let conflict:PlaySave|null=null
    let pending=false
    if(cloud.player && local?.pending && (!cloud.save || !equal(cloud.save,local.save))){
      save=local.save
      pending=true
      if(cloud.save && cloud.save.revision!==save.revision){
        if(continues(this.game,save,cloud.save))
          save={...save,revision:cloud.save.revision,best:Math.max(save.best,cloud.save.best)}
        else conflict=cloud.save
      }
    }
    let imported=false
    try{imported=!!guest && localStorage.getItem('jotcade.import.'+this.key)===guest.save.round+':'+guest.save.updated}catch{ /* optional */ }
    this.patch({ready:true,player:cloud.player,save,conflict,notice,pending,favorite:!!cloud.favorite,
      guest:!imported && cloud.player && guest && (!save || !equal(save,guest.save))?guest.save:null,
      incompatible:!save && (cloud.incompatible||lastRules(this.slot,compatibility)),previousRun:cloud.previousRun})
    if(cloud.player && save)this.persist()
    if(pending)void this.sync()
  }
  migrate=async()=>{
    const {player,previousRun,save,syncing}=this.state
    if(!player||!previousRun||save||syncing||!this.release)return
    this.patch({syncing:true,notice:''})
    try{
      const {save:restored}=await api<{save:PlaySave}>(this.endpoint,{
        playerId:player.id,gameId:this.release.gameId,compatibility:this.release.compatibility,
        migrate:previousRun.compatibility,sourceRevision:previousRun.revision,round:crypto.randomUUID(),revision:0,
      })
      this.confirmed=restored
      // A player can start another run while the server is checking a long replay.
      if(this.state.save)this.patch({conflict:restored,syncing:false})
      else{
        this.patch({save:restored,previousRun:undefined,incompatible:false,syncing:false,notice:'Save copied. You can continue your run.'})
        this.persist()
      }
    }catch(error){
      this.patch({syncing:false,notice:(error as Error).message})
      if(this.state.pending)void this.sync()
    }
  }
  toggleFavorite=async()=>{
    const {player,favorite,favoriting}=this.state
    if(!player||favoriting)return
    this.patch({favoriting:true,favoriteError:''})
    try{
      const result=await api<{favorite:boolean}>('/api/player/favorite',{playerId:player.id,slug:this.game.slug,favorite:!favorite})
      this.patch({favorite:result.favorite})
    }catch(e){this.patch({favoriteError:(e as Error).message})}
    finally{this.patch({favoriting:false})}
  }
  private persist(){
    const {save,pending}=this.state
    if(!save || !this.release)return
    markRules(this.slot,this.release.compatibility)
    void writeCopy(this.key,{save,pending}).then(ok=>{
      if(save===this.state.save && this.state.localError!==(!ok))this.patch({localError:!ok})
    })
  }
  record(run:Run,round:string){
    this.commit(run,round,checkpoint(run))
  }
  recordWorld(run:WorldResult,tape:string,round:string):Checkpoint|undefined{
    if(!this.release || run.status==='error' || !worldGame(this.game.config))return
    const data:Checkpoint={schema:2,config:this.release.compatibility,tick:run.tick,tape}
    if(!validWorldTape(data,this.release.compatibility,this.game.config))return
    this.commit(run,round,data)
    return data
  }
  private commit(run:Run|WorldResult,round:string,data:Checkpoint) {
    if(!this.release || !run.tick || !this.state.ready)return
    const previous=this.state.save
    const next=describe(run,round,data,this.release.number,previous?.best??0,
      previous?.revision??0,Date.now())
    if(previous && equal(next,previous))return
    this.patch({save:next,pending:!!this.state.player,incompatible:false})
    this.persist()
    void this.sync()
  }
  dismissImport=()=>{
    const guest=this.state.guest
    if(guest)try{ localStorage.setItem('jotcade.import.'+this.key,guest.round+':'+guest.updated) }catch{ /* optional */ }
    this.patch({guest:null})
  }
  importGuest=()=>{
    const {guest,save,player,conflict,syncing,pending}=this.state
    if(!guest||!player||conflict||syncing||pending)return
    this.dismissImport()
    // A reload before confirmation must encounter the conflict again.
    this.patch({save:{...guest,revision:0},pending:true,conflict:save,incompatible:false})
    this.persist()
    if(!save)void this.sync()
  }
  resolve=(choice:'cloud'|'local')=>{
    const {conflict,save}=this.state
    if(!conflict||!save)return
    this.patch({conflict:null,pending:choice==='local',notice:'',
      save:choice==='cloud'?conflict:{...save,revision:conflict.revision}})
    this.persist()
    if(choice==='local')void this.sync()
  }
  sync=async()=>{
    const {player,save,pending,conflict,syncing}=this.state
    if(!player||!save||!pending||conflict||syncing||!this.release)return
    this.patch({syncing:true,notice:''})
    try{
      const update=worldGame(this.game.config) && (this.game.config.creative||this.game.config.stages?.[0]?.mapWidth) ?
        checkpointUpdate(save,this.confirmed) : {checkpoint:save.checkpoint}
      const body=JSON.stringify({playerId:player.id,gameId:this.release.gameId,compatibility:this.release.compatibility,
        round:save.round,revision:save.revision,...update})
      // Fetch keepalive rejects large offline imports before sending them.
      const result=await fetch(this.endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        keepalive:body.length<60*1024,redirect:'error',signal:AbortSignal.timeout(12000),body})
      const data=await result.json()
      // A delta acknowledgement omits the already known tape. Use the exact
      // write just sent, even if more inputs arrived while it was in flight.
      if(result.ok && data.accepted)data.save={...data.accepted,checkpoint:save.checkpoint}
      const current=this.state.save!
      if(data.conflict && data.save && !equal(data.save,save)){
        this.confirmed=data.save
        if(!continues(this.game,save,data.save)){
          this.patch({conflict:data.save,syncing:false})
          return
        }
        this.patch({save:{...current,revision:data.save.revision,best:Math.max(data.save.best,current.best)},syncing:false})
        this.persist()
        void this.sync()
        return
      }
      if(!data.save || (!result.ok && !data.conflict)){
        this.patch({notice:data.error||'Could not sync this run.',syncing:false})
        return
      }
      this.confirmed=data.save
      this.patch({save:current===save ? data.save :
        {...current,revision:data.save.revision,best:Math.max(data.save.best,current.best)},
        pending:current!==save,syncing:false})
      this.persist()
      if(current!==save)void this.sync()
    }catch{this.patch({syncing:false,notice:'Cloud sync interrupted. Retry when connected.'})}
  }
}

export function useProgress(game:Game){
  const manager=useMemo(()=>new GameProgress(game),[game])
  useEffect(()=>{
    void manager.load()
    window.addEventListener('online',manager.sync)
    return ()=>window.removeEventListener('online',manager.sync)
  },[manager])
  const state=useSyncExternalStore(manager.subscribe, manager.snapshot)
  return {manager,...state}
}
