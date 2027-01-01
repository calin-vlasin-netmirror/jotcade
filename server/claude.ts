import Anthropic from '@anthropic-ai/sdk'
import {transformJSONSchema} from '@anthropic-ai/sdk/lib/transform-json-schema'
import type {ModelUsage,TokenUsage} from '../src/admin-types'
import {tierInfo,type Tier} from '../src/modelTiers'
import {OutputLimitError,PreviewError,ProviderResponseError} from './providerErrors'
import {modelCost} from './staging/modelRates'

type Effort='low'|'medium'
type Route={model:string;effort:Effort;
  /** Room for reasoning, on top of the answer. It is billed as output. */
  thinking:number
  /** Larger models write more slowly. Multiplies each deadline. The whole step runs
   * inside one alarm, which Cloudflare ends after 15 minutes. */
  patience:number
  /** Complex games get room for more code than the shared limits allow. */
  room?:number}
const routes:Record<Tier,{background:Route;live:Route}>={
  simple:{background:{model:tierInfo.simple.id,effort:'medium',thinking:6000,patience:2},
    live:{model:tierInfo.simple.id,effort:'low',thinking:3000,patience:1}},
  medium:{background:{model:tierInfo.medium.id,effort:'medium',thinking:16000,patience:4.5},
    live:{model:tierInfo.medium.id,effort:'low',thinking:4000,patience:1.5}},
  complex:{background:{model:tierInfo.complex.id,effort:'medium',thinking:24000,patience:6,room:1.6},
    live:{model:tierInfo.complex.id,effort:'low',thinking:4000,patience:1.5}},
}
/** How long the longest build chain may run, for the ledger and the browser. */
export const routePatience=(tier:Tier,background:boolean)=>routes[tier][background?'background':'live'].patience

// Claude counts about 30% more tokens than the output limits were tuned for.
// Convert both ways, so every shared limit keeps meaning the same amount of code.
const density=1.3
// The prompts name their own limits in the tokens those limits were tuned for.
const scaleLimits=(text:string,scale:number)=>text.replace(/\b(Stay (?:below|under)|Target) (\d{3,5})( output)? tokens/g,
  (_,lead,n,kind='')=>lead+' '+Math.floor(Number(n)*scale)+kind+' tokens')
const haikuLong=100_000
/** A picture costs one token for 28 by 28 pixels. A square of 1,120 has 1,600 of them. */
const pictureBytes=1600*2.5
// Bytes of a prompt for each token, on the safe side. The exact number is only
// known after the bill.
const promptDensity=2.5
/** The most a request can cost when its bill is not known. */
export const ceiling=(source:string,outputTokens:number):TokenUsage=>
  ({inputTokens:Math.ceil(new TextEncoder().encode(source).length/promptDensity),cachedTokens:0,outputTokens})
/** The most this job may still cost, in micros, and the price list. */
export type CostLimit={micros:number;cost:(models:ModelUsage[])=>number|undefined}

type Body={instructions:string;input:unknown;max_output_tokens:number;model:string
  text:{format:{schema:Record<string,unknown>}}
  /** Shown before the text. Only Claude gets it, so such a request has no backup. */
  picture?:{type:'image/webp'|'image/jpeg'|'image/png';data:string}
  /** Another pass of this build opens with the same text up to `at`, and shares this schema. */
  cache?:{at:number;part:string;schema:Record<string,unknown>}
  /** A small job beside the build. The smallest model does it, whatever the size of the game. */
  helper?:true
  /** The build goes on without this answer, so its price must be known even when it is cut off. */
  spare?:true
  /** The answer before this one was cut off. Think less, so the shorter answer fits. */
  compact?:true}
type Report=(usage:TokenUsage)=>void
export type ClaudeRoute={
  patience:number
  /** The parsed answer, or undefined when no request started and OpenAI can take over. */
  ask(body:string,timeout:number,onUsage?:Report):Promise<Record<string,unknown>|undefined>
  /** Meter an OpenAI call made by the same operation. */
  other(body:string,onUsage?:Report):Report
  /** Exact tokens for each model. Empty until a request reports its usage. */
  usage():ModelUsage[]
}
const connected=new WeakMap<typeof fetch,ClaudeRoute>()
export const claudeRoute=(send:typeof fetch)=>connected.get(send)
export const allowTime=(send:typeof fetch,ms:number)=>Math.round(ms*(connected.get(send)?.patience??1))

/** Wrap a transport. Every structured request made with it goes to the tier's model. */
export function withClaude(send:typeof fetch,key:string,tier:Tier,background:boolean,limit?:CostLimit):typeof fetch{
  const route=routes[tier][background?'background':'live']
  const scale=density*(route.room??1)
  const spent=new Map<string,ModelUsage>()
  let available=true
  const add=({model,inputTokens,cachedTokens,cacheWriteTokens,outputTokens}:ModelUsage)=>{
    const total=spent.get(model)??{model,inputTokens:0,cachedTokens:0,cacheWriteTokens:0,outputTokens:0}
    spent.set(model,{model,inputTokens:total.inputTokens+inputTokens,cachedTokens:total.cachedTokens+cachedTokens,
      cacheWriteTokens:total.cacheWriteTokens+cacheWriteTokens,outputTokens:total.outputTokens+outputTokens})
  }
  // Check before each request, because a sent request is always billed. An answer
  // may be shorter than planned. With less than a third of an ordinary answer
  // it would only be cut off. Extra room to think is a chance, not a need.
  function affordable(model:string,source:string,wanted:number,cached=false,usual=wanted){
    if(!limit)return wanted
    const inputTokens=Math.ceil(new TextEncoder().encode(source).length/promptDensity)
    const price=(outputTokens:number)=>limit.cost([{model,inputTokens,cachedTokens:0,cacheWriteTokens:cached?inputTokens:0,outputTokens}])
    const input=price(0),long=price(100_000),used=limit.cost([...spent.values()])
    if(input===undefined||long===undefined||used===undefined)return wanted
    const tokens=Math.floor((limit.micros-used-input)*100_000/(long-input))
    if(tokens<usual/3)throw new PreviewError(422,'This game reached its AI cost limit.','budget')
    return Math.min(tokens,wanted)
  }
  const client=new Anthropic({apiKey:key,fetch:(url,init)=>send(url as string,init),
    // The build queue owns retries. A hidden second attempt could be billed twice.
    maxRetries:0,logLevel:'off'})
  const transport:typeof fetch=(input,init)=>send(input,init)

  async function ask(source:string,timeout:number,onUsage?:Report){
    const body=JSON.parse(source) as Body
    if(!available||typeof body.input!=='string')return
    const shared=body.cache,lane=body.helper?routes.simple[background?'background':'live']:route
    const measured=body.picture?source.replace(body.picture.data,' '.repeat(pictureBytes)):source
    const code=Math.ceil(body.max_output_tokens*(body.helper?density:scale))
    const room=()=>affordable(lane.model,measured,code+lane.thinking,!!shared,code+Math.min(lane.thinking,10_000))
    const signal=AbortSignal.timeout(Math.max(1,timeout)),began=Date.now()
    const left=()=>timeout-(Date.now()-began)
    const attempt=async(limit:number)=>{
      try{return await request(body,limit,signal,left(),lane)}
      catch(error){
        if(body.spare){
          const most=ceiling(measured,limit)
          add({...most,model:lane.model,cacheWriteTokens:0})
          onUsage?.({...most,outputTokens:Math.ceil(limit/scale),lost:modelCost([{...most,model:lane.model,cacheWriteTokens:0}])})
        }
        throw error
      }
    }
    let message=await attempt(room())
    if(!message)return
    const total=report(message)
    // The answer did not follow the schema and is of no use. The same request
    // can succeed, so send it once more while there is money and time for it.
    if((message.stop_reason as string)==='schema_enforcement_failed'&&left()>timeout/3){
      let again:number|undefined
      try{again=room()}catch{/* The first answer explains the stop. */}
      const second=again&&await attempt(again)
      if(second){
        message=second
        const used=report(second)
        for(const name of Object.keys(total) as (keyof typeof total)[])total[name]+=used[name]
      }
    }
    onUsage?.(total)
    const answer=read(message)
    if(!shared||!answer.component||typeof answer.component!=='object')return answer
    const {component,...rest}=answer
    const {part:_part,...fields}=component as Record<string,unknown>
    return {...rest,...fields}
  }
  /** Returns nothing when the request was refused before it started. */
  async function request(body:Body,answerLimit:number,signal:AbortSignal,timeout:number,lane:Route){
    const shared=body.cache
    let started=false
    try{
      const stream=client.beta.messages.stream({
        model:lane.model,
        max_tokens:answerLimit,
        // Writing to the cache costs more than plain input, so only the text
        // that a second pass will certainly read again is marked.
        system:shared?[{type:'text',text:scaleLimits(body.instructions.slice(0,shared.at),scale),cache_control:{type:'ephemeral'}},
          {type:'text',text:scaleLimits(body.instructions.slice(shared.at),scale)+
            '\nReturn this component with part "'+shared.part+'".'}]:scaleLimits(body.instructions,scale),
        messages:[{role:'user',content:body.picture?[
          {type:'image',source:{type:'base64',media_type:body.picture.type,data:body.picture.data}},{type:'text',text:body.input as string}]:body.input as string}],
        output_config:{effort:body.compact?'low':lane.effort,format:{type:'json_schema',
          schema:transformJSONSchema((shared?.schema??body.text.format.schema) as Parameters<typeof transformJSONSchema>[0]) as Record<string,unknown>}},
        // Haiku has no server-side fallback.
        ...(lane.model===tierInfo.simple.id?{}:{betas:['server-side-fallback-2026-07-01'],fallbacks:'default' as const}),
      },{signal,timeout:Math.max(1,timeout)})
      stream.on('streamEvent',()=>{started=true})
      return await stream.finalMessage()
    }catch(error){
      if(signal.aborted)throw new PreviewError(502,'The model did not finish in time. Your draft is unchanged.','timeout')
      // Text that was already streaming may be billed. Leave it for the usage
      // review instead of paying a second provider for the same step.
      if(started)throw new PreviewError(502,'The model stopped before it finished. Your draft is unchanged.')
      const status=error instanceof Anthropic.APIError?error.status:undefined
      // A refused request names the field or the limit at fault. Other errors may quote the key.
      const reason=status===400?(error as {error?:{error?:{message?:unknown}}}).error?.error?.message:undefined
      console.warn('Claude request not started',{model:lane.model,status,type:error instanceof Anthropic.APIError?error.type:'connection',
        reason:typeof reason==='string'?reason.replaceAll(key,'').slice(0,240):undefined})
      // Wrong key, no access or a rejected request will not fix itself within this build.
      if(!body.helper&&status!==undefined&&status<500&&status!==429)available=false
      return
    }
  }
  function report({model,usage}:Anthropic.Beta.BetaMessage){
    // A declined request can run on a second model. Each attempt is billed at
    // the rates of the model that ran it, and only iterations lists them all.
    const attempts=(usage.iterations??[]).flatMap(entry=>
      entry.type==='message'||entry.type==='fallback_message'?[{...entry,model:entry.model??model}]:[])
    const all=attempts.length?attempts:[{...usage,model}]
    let input=0,cached=0,output=0
    for(const entry of all){
      const read=entry.cache_read_input_tokens??0,write=entry.cache_creation_input_tokens??0
      const prompt=entry.input_tokens+read+write
      const id=entry.model.startsWith(tierInfo.simple.id)&&prompt>haikuLong?tierInfo.simple.id+':long':entry.model
      add({model:id,inputTokens:prompt,cachedTokens:read,cacheWriteTokens:write,outputTokens:entry.output_tokens})
      input+=prompt;cached+=read;output+=entry.output_tokens
    }
    const answer=Math.max(0,output-(usage.output_tokens_details?.thinking_tokens??0))
    return {inputTokens:input,cachedTokens:cached,outputTokens:Math.ceil(answer/scale)}
  }
  connected.set(transport,{patience:route.patience,ask,usage:()=>[...spent.values()],
    other:(body,onUsage)=>{
      const {model,max_output_tokens}=JSON.parse(body) as Body
      affordable(model,body,max_output_tokens)
      return usage=>{add({...usage,model,cacheWriteTokens:0});onUsage?.(usage)}
    }})
  return transport
}

function read(message:Anthropic.Beta.BetaMessage):Record<string,unknown>{
  const reason=message.stop_reason
  if(reason==='refusal')throw new PreviewError(422,'The model declined this prompt. Try a different game idea.','declined')
  if(reason==='max_tokens')throw new OutputLimitError(502,'The model reached the output limit for this step.','incomplete')
  if(reason!=='end_turn')console.warn('Claude stopped early',{reason})
  if(reason!=='end_turn')throw new ProviderResponseError(502,'The model returned an incomplete game. Try fewer objects or simpler rules.','incomplete')
  // Unfinished JSON can come before a fallback. The last text block is the answer.
  const text=message.content.flatMap(block=>block.type==='text'?[block.text]:[]).at(-1)
  try{
    const value:unknown=JSON.parse(text??'')
    if(value&&typeof value==='object'&&!Array.isArray(value))return value as Record<string,unknown>
  }catch{/* Report every malformed answer the same way. */}
  throw new PreviewError(502,'The model returned an incomplete or invalid game. Your prompt is still here.','format')
}
