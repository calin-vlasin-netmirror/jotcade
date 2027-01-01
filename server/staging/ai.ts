import { quotaName, productionBuild } from '../deploymentTarget'
import {plannerModel} from './cloudPolicy'
import {modelCost} from './modelRates'
import {claudeRoute,withClaude} from '../claude'
import {isTier} from '../../src/modelTiers'
import { generateEdit, generatePreview, isEditBase, prepareRunnerEdit, PreviewError, ProviderResponseError, OutputLimitError } from '../openai'
import { InvalidPlaytest } from '../creativeReview'
import {carriedDraft,simulationSignal} from '../creativeSignals'
import {arenaPrompt} from '../../src/arena/project'
import {effectiveRequest} from '../artDirection'
import {arenaChat,arenaRequest,buildArena,completeAnswer} from '../arenaDirector'
import { discuss, parseChat, prepareDiscussion } from '../openaiChat'
import { askGuide, prepareNpc } from '../openaiNpc'
import { generateWorld, isWorldBase, prepareWorld } from '../openaiWorld'
import { generateAdventure, prepareAdventure, wantsAdventure } from '../openai3D'
import { generateCreative, prepareCreative, prepareCreativeChat } from '../creative'
import type { TokenUsage } from '../../src/admin-types'
import type { PreviewIssue } from '../openai'
import limits from '../../src/staging-limits.json'
import {deployment,type DeploymentEnv} from './deployment'
import {parseArtRequest,requestImage} from './artGeneration'
import {requestModel} from './modelGeneration'
import {isModelSlot} from '../../src/artwork'
import {figureCost} from '../../src/coins'
import {parseFigureRequest,requestFigure} from './figures'
import {applySpatialResponse,prepareSpatial,spatialOnly} from '../spatial'
import {requestStructured,summed} from '../openai'
import {prepareMap,checkMapPatch} from '../battlefieldEdit'
import {sceneEditBody,sceneRequest} from '../sceneEdit'
import {editScene} from '../../src/studio3d/commands'
import {probeCreative} from '../creativeProbe'
import {creativeLimits} from '../../src/creative/limits'
import {directorBody,withBrief} from '../gameDirector'
import {validDirectorReview} from '../../src/gameDirector'
import type {PlaytestReport} from '../../src/creative/playtest'

import {buildDedicated} from '../director/dedicated'
import {isDedicated} from '../../src/director/engines'
import {repairMechanics} from '../director/design'
import {buildStage, designGame, repairDiagnostic} from '../director'
import {quickChange} from '../director/quickChange'
import type {BrowserWorker} from '@cloudflare/puppeteer'
import type {PlayerAssets} from '../vision/browser'
import {reviewVisuals} from '../vision'
import {reviewDirections} from '../vision/directions'
import {actionAnimation,testedPoses} from '../vision/animation'
import type {CloudTask, TaskOutput} from './cloudTasks'
import {screen,screenInput,type ScreenInput} from './screening'
import {parseHeroTask,requestCast,requestPainting} from './heroArt'
import {castCeiling,coinMicros} from '../../src/coins'
type QuotaEnv={JOTCADE_ENV?:string;AI_DAILY_REQUESTS?:string;STAGING_TEST_MODE?:string}
function dailyLimit(env:QuotaEnv){
  if(env.JOTCADE_ENV!=='production')return limits.stagingDailyAttempts
  const n=Number(env.AI_DAILY_REQUESTS)
  return Number.isSafeInteger(n)&&n>=0&&n<=10000?n:0
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const idHeader = 'Idempotency-Key'

interface QuotaState {
  storage: {
    kv: { get(key: string): unknown; put(key: string, value: number): void }
    transactionSync<T>(callback: () => T): T
  }
}

interface Env extends DeploymentEnv,QuotaEnv {
  BROWSER?:BrowserWorker
  QA_ASSETS?:PlayerAssets
  STAGING_TEST_MODE?: string
  OPENAI_API_KEY?: string
  /** Optional. Without it, every build stays on OpenAI. */
  ANTHROPIC_API_KEY?: string
  JOTCADE_PAUSED?: string | boolean
  PREVIEW_QUOTA: { getByName(name: string): { fetch(req: Request): Promise<Response> } }
}

// The ledger sends the size of the job. Only this Worker holds the keys, so it
// alone decides which provider can serve it and reports what was used.
function builder(env:Env,tier:unknown,background:boolean,budget?:number):typeof fetch{
  const key=env.ANTHROPIC_API_KEY?.trim()
  return key&&isTier(tier)?withClaude(fetch,key,tier,background,
    typeof budget==='number'?{micros:budget,cost:modelCost}:undefined):fetch
}
function receipt(usage:TokenUsage,send:typeof fetch){
  const models=claudeRoute(send)?.usage()
  return JSON.stringify(models?.length?{...usage,models}:usage)
}

function json(data: object, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
}

function failure(status: number, error: string, remaining = 0, issue?: PreviewIssue) {
  const result=json({ error, remaining }, status)
  if (issue) result.headers.set('X-Jotcade-Issue',issue)
  return result
}

// One SQLite-backed Durable Object for all staging requests. No prompts or keys enter it.
export class StagingQuota {
  constructor(private readonly ctx: QuotaState, private readonly env: QuotaEnv = {}) {}

  async fetch(req: Request) {
    const id = req.headers.get(idHeader)?.toLowerCase()
    const { storage } = this.ctx
    const result = storage.transactionSync(() => {
      const day = 'day:' + new Date().toISOString().slice(0, 10)
      const count = storage.kv.get(day) ?? 0
      if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0 || count===Number.MAX_SAFE_INTEGER) {
        throw new Error('Invalid quota state')
      }
      // Keep request tracking and duplicate protection even in open staging.
      // The old client needs a positive numeric availability value. Once
      // limits return, all attempts still count towards this UTC day.
      const limit=dailyLimit(this.env)
      const open = this.env.JOTCADE_ENV!=='production' && this.env.STAGING_TEST_MODE==='open'
      const remaining = open ? limit : Math.max(0,limit - count)
      if (req.method === 'GET') return { status: 200, remaining }
      if (req.method !== 'POST' || !id || !uuid.test(id)) return { status: 400, remaining }
      // Request markers outlive UTC day boundaries, including on timeouts and refusals.
      if (storage.kv.get('used:' + id) !== undefined) return { status: 409, remaining }
      if (!remaining) return { status: 429, remaining }
      storage.kv.put('used:' + id, 1)
      storage.kv.put(day, count + 1)
      return { status: 201, remaining: open ? limit : remaining - 1 }
    })
    return json({ remaining: result.remaining }, result.status)
  }
}

import {readPromptBody,validFrame} from './promptRequest'
export {readPromptBody,validFrame}
function prepare(data: Record<string, unknown> & { prompt: string },image?:unknown) {
  const { prompt:message, base } = data
  if('battlefield' in data){
    try{return prepareMap(data.battlefield,message)}catch{throw new PreviewError(400,'Invalid map request.')}
  }
  if('sceneEdit' in data){
    if(!sceneRequest(data.sceneEdit)||message.length>1200)throw new PreviewError(400,'Invalid scene request.')
    return {kind:'sceneEdit',input:data.sceneEdit,body:sceneEditBody(message,data.sceneEdit)} as const
  }
  if('director' in data){
    if(!data.director||typeof data.director!=='object'||(!isWorldBase(base)&&!isEditBase(base))||
      (image!==undefined&&!validFrame(image))||message.length>1200)
      throw new PreviewError(400,'Invalid Director request.')
    return {kind:'director',body:directorBody(base.config,message,data.director,image as string|undefined),frame:!!image} as const
  }
  if ('npc' in data && Object.keys(data).length===2) {
    return {kind:'npc',request:prepareNpc(message,data.npc)} as const
  }
  const creative=data.dimension==='creative'
  const chat = 'chat' in data ? parseChat(data.chat, message, creative) : undefined
  // Keep the original confirmation for Creative's separate review and
  // resolve the actual instruction before choosing the engine.
  const brief=effectiveRequest(message,chat?.history)
  const prompt=creative?message:brief
  const world = isWorldBase(base) ? base.config : undefined
  const runner = isEditBase(base) ? base : undefined
  const { dimension } = data
  if (Object.keys(data).some(key => !['prompt', 'base', 'mode', 'chat', 'dimension'].includes(key) &&
        !(creative && key==='format')) ||
      ('mode' in data && (data.mode !== 'world' || 'base' in data)) ||
      ('base' in data && !world && !runner)) {
    throw new PreviewError(400, 'Invalid game settings for this request.')
  }
  if (creative) {
    const { format } = data
    if (format!==undefined && format!=='fps' && format!=='2d' && format!=='3d' && format!=='arena')
      throw new PreviewError(400, 'Select Auto, 2D, 3D, FPS or MOBA.')
    if (!chat || (base && !world) || (!base && data.mode!==(chat.action==='build'?'world':undefined)))
      throw new PreviewError(400, 'Choose a Creative project or convert a bunker maze.')
    if(format==='arena' || world?.arena || (!world && !format && arenaPrompt(brief))){
      if((world && !world.arena)||(format && format!=='arena'))throw new PreviewError(400,'Start a new project to change the game format.')
      if(chat.action!=='build')return {kind:'discuss',body:arenaChat(brief,world,chat.history,chat.action==='plan'),
        maxReply:chat.action==='plan'?2000:1000,webPrompt:chat.search?prompt:undefined} as const
      return {kind:'arena',request:arenaRequest(brief,world,chat.history)} as const
    }
    if (chat.action!=='build') return {kind:'discuss',body:prepareCreativeChat(chat.action,prompt,world,chat.history,format),
      maxReply:chat.action==='plan'?2000:1000,webPrompt:chat.search?prompt:undefined} as const
    if(world?.creative && format!==undefined && format!==(world.creative.format??'fps'))
      throw new PreviewError(400,'Start a new Creative project to change the game format.')
    if(world?.creative && world.creative.format!=='2d' && spatialOnly(prompt,chat.history))
      return {kind:'spatial',request:prepareSpatial(prompt,world,chat.history)} as const
    return {kind:'creative',request:prepareCreative(prompt,world,chat.history,format,chat.repair)} as const
  }
  if (dimension!==undefined && ((!chat && data.mode!=='world') || base!==undefined || (dimension!=='2d' && dimension!=='3d')))
    throw new PreviewError(400, 'Invalid game mode.')
  if (world?.creative||world?.arena) throw new PreviewError(400,'Select Creative to edit this project.')
  if (chat?.action === 'discuss') {
    return {kind:'discuss',body:prepareDiscussion(prompt,chat.history,world??runner,dimension),webPrompt:chat.search?prompt:undefined} as const
  }
  if (world || data.mode === 'world') {
    if(world?.scene3d?.maze && spatialOnly(prompt,chat?.history))
      return {kind:'spatial',request:prepareSpatial(prompt,world,chat?.history)} as const
    if (world?.scene3d || dimension==='3d' || (!dimension && wantsAdventure(prompt,chat?.history,!!world)))
      return { kind: 'adventure', request: prepareAdventure(prompt, world, chat?.history) } as const
    return { kind: 'world', request: prepareWorld(prompt, world, chat?.history) } as const
  }
  if (runner) return { kind: 'edit', request: prepareRunnerEdit(prompt, runner, chat?.history) } as const
  if (chat) throw new PreviewError(400, 'Choose a game to build or edit.')
  return { kind: 'runner', prompt } as const
}

async function quota(env: Env, id?: string) {
  const stub = env.PREVIEW_QUOTA.getByName(quotaName)
  const response = await stub.fetch(new Request('https://quota.internal/', id
    ? { method: 'POST', headers: { [idHeader]: id } }
    : { method: 'GET' }))
  const { remaining } = await response.json() as { remaining: number }
  if (!Number.isInteger(remaining) || remaining < 0 || remaining > dailyLimit(env) ||
      !(id ? [201, 409, 429] : [200]).includes(response.status)) {
    throw new Error('Invalid quota response')
  }
  return { remaining, status: response.status }
}

export default {
  async fetch(req: Request, env: Env) {
    const url = new URL(req.url)
    if(req.method==='GET' && req.url==='https://ai.internal/internal/deployment')
      return json({active:deployment(env,'ai')})
    const art=req.url==='https://ai.internal/internal/artwork' && req.method==='POST'
    const cloud=req.url==='https://ai.internal/internal/cloud-build' && req.method==='POST'
    // Free, and needed even while generation is paused. Only the site can reach it.
    if(req.url==='https://ai.internal/internal/screen'&&req.method==='POST'){
      const screenKey=env.OPENAI_API_KEY?.trim(),input:unknown=await req.json().catch(()=>null)
      if(!screenInput(input))return failure(400,'Invalid content check.')
      if(!screenKey)return failure(503,'Content check unavailable.')
      try{return json({scores:await screen(input,screenKey)})}
      catch(e){console.error('Jotcade content check failed.',(e as Error).message.slice(0,60));return failure(503,'Content check unavailable.')}
    }
    if (!art && !cloud && (url.pathname !== '/api/preview' || url.search)) return failure(404, 'Unknown endpoint.')
    if (req.method !== 'GET' && req.method !== 'POST') return failure(405, 'Use GET or POST.')
    const key = env.OPENAI_API_KEY?.trim()
    if (!key || String(env.JOTCADE_PAUSED).trim().toLowerCase() === 'true') {
      return req.method === 'GET'
        ? json({ enabled: false, remaining: 0 })
        : failure(503, productionBuild?'AI previews are currently paused.':'Staging previews are off. You can still play the demo.',0,'paused')
    }
    try {
      if (req.method === 'GET') {
        const claude=!!env.ANTHROPIC_API_KEY?.trim()
        return json({ enabled: true, remaining: (await quota(env)).remaining, painter:true, ...(claude?{claude}:{}) })
      }
      const id = req.headers.get(idHeader)
      if (!id || !uuid.test(id)) return failure(400, 'Use a valid request ID.', (await quota(env)).remaining)
      if(cloud){
        const task=await req.json() as CloudTask
        const {status,remaining}=await quota(env,id)
        if(status!==201)return failure(status,'Cloud build request unavailable.',remaining)
        let meter='unknown'
        const send=builder(env,task.tier,true,task.budget)
        const record=(usage:TokenUsage)=>{meter=receipt(usage,send)}
        const result=(output:TaskOutput,code=200)=>{
          const response=json(output,code)
          response.headers.set('X-Jotcade-Metering',meter)
          return response
        }
        try{
          const {design,kind,base,index,prompt,memory,format,revision,repair,directorBrief,witnesses,engine,art}=task
          if(engine!==undefined&&!isDedicated(engine))return failure(400,'Unsupported build engine.')
          if(!engine&&base&&!('kind' in base))return failure(400,'Select Runner for this game.')
          const world=base&&'kind' in base?base:undefined
          if(kind==='design'){
            const brief={prompt,format,memory,directorBrief,priorRequests:task.priorRequests,prior:revision?design:undefined,revision,inferredPlan:task.inferredPlan,rich:task.rich}
            let pendingMechanics:TaskOutput['pendingMechanics']
            const plan=await designGame(engine?{...brief,engine,base,art}:{...brief,base:world,autoRoute:task.autoRoute===true&&!base&&!revision},
              key,send,record,task.deferMechanics&&!engine&&!base&&!revision&&task.inferredPlan?
                reason=>{pendingMechanics=reason}:undefined,plannerModel(task))
            return result({design:plan,pendingMechanics})
          }
          if(!design?.steps[index])return failure(400,'Choose a design step.')
          if(kind==='contract'){
            if(engine||index!==0||!task.inferredPlan||design.mechanics)
              return failure(400,'Choose an initial automatic design.')
            return result({design:await repairMechanics(prompt,design,key,send,record)})
          }
          if(kind==='review'){
            if(!base||!engine&&!world?.creative)return failure(400,'The preview is missing.')
            const step=design.steps[index]
            const intent=task.inferredPlan
              ? (index+1<design.steps.length?'Work in progress. Check visible requirements in the current part only. Scope hint: '+step.title+'\n':'')+prompt
              : [design.title,design.concept,design.art,step.title,step.prompt,step.acceptance].join('\n')
            if(!env.BROWSER||!env.QA_ASSETS)return failure(503,'Browser playtesting is unavailable.')
            const game={title:design.title,description:'description' in base?base.description:design.concept,
              config:base,art:art??undefined,artwork:task.appearance?.artwork,kit:task.appearance?.kit}
            const player={game,files:task.files,assets:env.QA_ASSETS,binding:env.BROWSER,alternate:task.sampleAgain,responseProbe:task.responseProbe,
              animationProbe:!task.directionPrior&&!engine&&index===design.steps.length-1&&!testedPoses(world?.creative)?actionAnimation(prompt,task.responseProbe,task.sampleAgain):undefined}
            if(task.directionPrior){
              record({inputTokens:0,outputTokens:0,cachedTokens:0})
              if(!task.editing||engine||!world?.creative?.format||world.creative.format!==task.directionPrior.format)
                return result({error:'Choose a matching saved game for the movement comparison.',diagnosis:'evaluator'},422)
              return result({visual:await reviewDirections(player,task.directionPrior)})
            }
            const visual=await reviewVisuals({intent,key,measuredOnly:task.browserOnly,send:fetch,onUsage:record,timeoutMs:85000,player,
              ...(engine?{native:{engine,config:base,alternate:task.sampleAgain}}:{project:world!.creative!}),
              actions:task.sampleAgain?'wait 3;right 12;a;left 6;b;wait 8;c':undefined})
            if(!visual.providerAttempted&&meter==='unknown')record({inputTokens:0,outputTokens:0,cachedTokens:0})
            return result({visual})
          }
          if(kind!=='build'&&kind!=='repair'&&kind!=='verify')return failure(400,'Unknown build stage.')
          if(kind==='verify'&&(engine||!world?.creative||!task.inferredPlan||index!==0||repair))
            return failure(400,'The saved preview is missing.')
          const input={prompt,design,index,memory,repair,directorBrief,priorRequests:task.priorRequests,recovery:task.recovery,runtimeRepair:task.runtimeRepair,inferredPlan:task.inferredPlan,rich:task.rich}
          if((task.quick||task.small)&&kind==='build'&&task.editing&&!engine&&world?.creative)
            return result({candidate:await quickChange({prompt,base:world,memory,priorRequests:task.priorRequests,notes:directorBrief},key,send,record)})
          return result({candidate:engine?
            await buildDedicated(engine,{...input,base,art},key,send,record):
            await buildStage({...input,base:kind==='verify'?task.editBase:world,resume:kind==='verify'?world?.creative:undefined,
              preview:kind==='build'&&task.preview,previewEdit:kind==='build'&&task.previewEdit,
              editing:task.editing,verificationOnly:kind==='build'&&task.verificationOnly,
              allowFinalReplay:kind==='build'&&task.allowFinalReplay,
              witnesses,openItems:task.openItems,retryAssembly:task.retryAssembly,components:true},key,send,record)})
        }catch(error){
          const draft=task.kind==='build'||task.kind==='repair'||task.kind==='verify'?carriedDraft<TaskOutput['draft']>(error):undefined
          const failed=(output:TaskOutput,code:number)=>result(draft?{...output,draft}:output,code)
          if(error instanceof PreviewError&&error.issue==='budget'){
            // Stopped before the first request. Nothing was sent or billed.
            if(meter==='unknown'&&!claudeRoute(send)?.usage().length)record({inputTokens:0,outputTokens:0,cachedTokens:0})
            return failed({error:error.message+' Your saved versions are safe.',diagnosis:'budget'},422)
          }
          // A fully metered but unusable AI output can use the existing
          // bounded recovery policy. The queue rechecks billing, version,
          // mode and attempt count. Never retry unknown delivery or refusals.
          // Provenance is attached by the local verifier, never inferred from
          // provider text. A broken test cannot authorize a new implementation.
          const signal=simulationSignal(error)
          if(error instanceof InvalidPlaytest||signal==='evaluator'||signal==='unverified'){
            const uncertain=signal==='unverified'
            const message=error instanceof InvalidPlaytest?'The AI playtest report was invalid.':
              uncertain?'The test could not establish whether this action works.':
              'The automated test was inconsistent or incomplete.'
            // Director wraps replay errors with owner-safe measurements.
            // Keep this separate from raw repair instructions and model data.
            const checkDetail=error instanceof PreviewError&&error.issue==='playtest'&&/^Step \d+\. /.test(error.message)
              ?error.message.split(' Your last saved draft')[0].slice(0,450)
              :error instanceof OutputLimitError?'The reviewer reached the response limit while checking the saved game.':undefined
            return failed({error:message+' Your last saved version is safe.',checkDetail,
              diagnosis:uncertain?'unverified':'evaluator'},422)
          }
          if(error instanceof OutputLimitError){
            const reason='The generated response reached its output limit.'
            const recover=(task.kind==='build'||task.kind==='repair'||task.kind==='verify')&&!task.engine&&meter!=='unknown'
            return failed({error:reason+' Your last saved version is safe.',diagnosis:'implementation',
              ...(recover?{rebuild:true,outputLimit:true}:{})},recover?422:502)
          }
          if(error instanceof PreviewError && (error.status===422||error.status===400||error.status===413))
            return failed({error:error.message.slice(0,320),
              diagnosis:signal??(task.kind==='contract'?'evaluator':'implementation'),
              // Other provider failures and unsupported requests are terminal.
              ...((task.kind==='build'||task.kind==='repair'||task.kind==='verify')&&error.status===422&&
                (error.issue==='playtest'||error.issue==='no_change'||error.issue==='rules')?
                {rebuild:true,diagnostic:repairDiagnostic(error)}:{})},error.status)
          return failed({diagnosis:'service',error:error instanceof PreviewError&&error.issue==='format'?
            'The AI response had an invalid format. Your last saved version is safe.':
            error instanceof PreviewError&&error.issue==='incomplete'?'The AI response was incomplete. Your last saved version is safe.':
            error instanceof Error&&(/timeout|abort/i.test(error.name)||error instanceof PreviewError&&error.issue==='timeout')?
            'This step timed out. Check usage before retrying.':'The AI service could not finish this step. Your last saved version is safe.'},502)
        }
      }
      if (art) {
        const asked:unknown=await req.json(),figure=parseFigureRequest(asked)
        if(figure){
          const {status,remaining}=await quota(env,id)
          if(status!==201)return failure(status,'Model request unavailable.',remaining)
          const send=builder(env,figure.tier,false,figureCost(figure.tier))
          return requestFigure(figure,key,send,input=>screen(input,key),usage=>receipt(usage,send))
        }
        const hero=parseHeroTask(asked)
        if(hero){
          const {status,remaining}=await quota(env,id)
          if(status!==201)return failure(status,'Painting request unavailable.',remaining)
          const send=hero.slot==='cast'?builder(env,'medium',false,castCeiling(hero.heroes.length)*coinMicros):builder(env,'simple',false)
          const tools={key,send,screen:(input:ScreenInput)=>screen(input,key),receipt:(usage:TokenUsage)=>receipt(usage,send)}
          return hero.slot==='cast'?requestCast(hero,tools):requestPainting(hero,tools)
        }
        const request=parseArtRequest(asked)
        if (!request) return failure(400,'Choose an art slot, style and prompt.')
        const {status,remaining}=await quota(env,id)
        if (status!==201) return failure(status,'Art request unavailable.',remaining)
        return isModelSlot(request.slot) ? requestModel(request,key) : requestImage(request,key)
      }
      let task: ReturnType<typeof prepare>
      let frame:string|undefined
      try {
        const {frame:image,designBrief,...input}=await readPromptBody(req,true)
        task=prepare(input,image)
        if(designBrief&&input.base&&input.chat){
          if(task.kind==='discuss')task={...task,body:withBrief(task.body,designBrief,input.dimension==='creative'?40:16)}
          else if(task.kind==='creative'){
            const create=task.request.build
            task={...task,request:{...task.request,body:withBrief(task.request.body,designBrief,creativeLimits.buildKiB),
              build:repair=>withBrief(create(repair),designBrief,creativeLimits.buildKiB)}}
          }else if('request' in task&&task.request&&task.kind!=='npc'){
            const cap=task.kind==='arena'?70:task.kind==='edit'?11:26
            Object.assign(task.request,{body:withBrief(task.request.body,designBrief,cap)})
          }
        }
        if(image!==undefined&&task.kind!=='director'){
          if(task.kind!=='discuss'||task.webPrompt||input.dimension!=='creative'||!input.base||!validFrame(image))
            throw new PreviewError(400,'Invalid preview image.')
          frame=image
        }
      } catch (error) {
        if (!(error instanceof PreviewError)) throw error
        return failure(error.status, error.message, (await quota(env)).remaining,
          error.issue ?? (error.status===413?'context':'format'))
      }
      // Reserve once per idempotent operation before any provider traffic.
      // Creative shares a single reservation across build, playtests, review
      // and at most one corrected build with its own follow-up review.
      const { status, remaining } = await quota(env, id)
      if (status === 409) return failure(409, 'This request has already been submitted.', remaining, 'duplicate')
      if (status === 429) return failure(429, productionBuild?'The request limit resets at midnight UTC.':'The staging limit resets at midnight UTC.', remaining, 'quota')
      let metering='unknown'
      const billed=(response:Response)=>{
        response.headers.set('X-Jotcade-Metering',metering)
        return response
      }
      try {
        const send=task.kind==='creative'?builder(env,req.headers.get('X-Jotcade-Tier'),false):fetch
        const record = (usage: TokenUsage) => { metering = receipt(usage,send) }
        if(task.kind==='battlefield'){
          const patch=await requestStructured(task.body,35_000,key,fetch,record)
          try{return billed(json({patch:checkMapPatch(task.input.arena,patch),remaining}))}
          catch(e){return billed(json({error:e instanceof Error?e.message:'The map edit was not valid.'},422))}
        }
        if(task.kind==='sceneEdit'){
          const patch=await requestStructured(task.body,35_000,key,fetch,record)
          try { editScene(task.input,patch) } catch{throw new PreviewError(422,'The proposed object edit did not validate.','format')}
          return billed(json({patch,remaining}))
        }
        if(task.kind==='director'){
          const review=await requestStructured(task.body,35_000,key,fetch,record)
          if(!validDirectorReview(review,task.frame))throw new PreviewError(502,'Invalid review.','format')
          return billed(json({review,remaining}))
        }
        if (task.kind === 'npc') {
          return billed(json(await askGuide(task.request,key,fetch,record)))
        }
        if (task.kind === 'discuss') {
          const reply=await discuss(task.body,key,fetch,record,task.maxReply,task.webPrompt,frame)
          return billed(json({ ...reply, remaining }))
        }
        if(task.kind==='arena'){
          const bill=summed(record)
          const result=await completeAnswer(task.request.body,body=>requestStructured(body,60000,key,fetch,bill))
          return billed(json({...buildArena(task.request,result),remaining}))
        }
        if(task.kind==='spatial'){
          const result=await requestStructured(task.request.body,60000,key,fetch,record)
          const config=applySpatialResponse(task.request,result)
          let playtest:PlaytestReport|undefined
          if(config.creative){
            const probe=probeCreative(config.creative)
            if(probe.issues.length)throw new PreviewError(422,'Playtest runtime failure.','rules')
            playtest={status:'passed',ticks:probe.ticks,runs:probe.runs,won:probe.won,repaired:false,
              checks:[{requirement:'Scenery only',status:'matched',evidence:'The map layout and scripts were preserved. Check the new lighting and scenery in Preview.'}]}
          }
          return billed(json({config,playtest,remaining}))
        }
        if (task.kind === 'creative') {
          const proposal=await generateCreative(task.request,key,send,record)
          return billed(json({ ...proposal, remaining }))
        }
        if (task.kind === 'adventure') {
          return billed(json({ config: await generateAdventure(task.request,key,fetch,record), remaining }))
        }
        if (task.kind === 'world') {
          const config = await generateWorld(task.request, key, fetch, record)
          return billed(json({ config, remaining }))
        }
        const candidate = task.kind === 'edit'
          ? await generateEdit(task.request, key, fetch, record)
          : { config: await generatePreview(task.prompt, key, fetch, record) }
        return billed(json({ ...candidate, remaining }))
      } catch (error) {
        const issue = error instanceof PreviewError ? error.issue ?? 'provider' :
          error instanceof Error && (error.name==='AbortError' || error.name==='TimeoutError') ? 'timeout' : 'provider'
        if (error instanceof PreviewError && (error.status === 422 || ((task.kind === 'world' || task.kind==='adventure' || task.kind==='creative' || task.kind==='arena') && error instanceof ProviderResponseError))) {
          return billed(failure(error.status, error.message, remaining, issue))
        }
        return billed(failure(error instanceof PreviewError && error.status === 429 ? 429 : 502,
          task.kind === 'discuss' ? 'No chat reply received. Check OpenAI usage before trying again.' :
            'No preview received. Check OpenAI usage before trying again.', remaining, issue))
      }
    } catch {
      return failure(503, productionBuild?'Could not verify the AI allowance.':'Could not verify the staging allowance. Generation is on hold.')
    }
  },
}
