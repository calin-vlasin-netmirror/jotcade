import type {ModelUsage} from '../../src/admin-types'

// USD per million tokens, which is also micros per token.
// Checked on 2026-12-28 at platform.claude.com/docs/en/about-claude/pricing
// and developers.openai.com/api/docs/models. Update the version with any change.
export const ratesVersion='2026-12-28'
type Rate={input:number;cached:number;write:number;output:number}
const rate=(input:number,cached:number,output:number,write=input*1.25):Rate=>({input,cached,write,output})
const rates:Record<string,Rate>={
  'gpt-5.4-mini':rate(.75,.075,4.5),
  'gpt-5.4-nano':rate(.2,.02,1.25),
  'claude-haiku-5-5':rate(.1,.01,.5),
  // Prompts above 100,000 tokens.
  'claude-haiku-5-5:long':rate(.5,.05,2.5),
  'claude-sonnet-5-6':rate(2,.1,10),
  'claude-opus-5-6':rate(4,.2,20),
  // Models that Anthropic may use after a declined request.
  'claude-sonnet-5-5':rate(2,.1,10),
  'claude-sonnet-5':rate(2,.2,10),
  'claude-opus-5-5':rate(4,.2,20),
  'claude-opus-5':rate(5,.5,25),
  'claude-opus-4-8':rate(5,.5,25),
}
const count=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=10_000_000

/** Cost in micros, or undefined for a receipt we cannot price. Never guess a bill. */
export function modelCost(models:ModelUsage[]):number|undefined{
  let micros=0
  for(const {model,inputTokens,cachedTokens,cacheWriteTokens,outputTokens} of models){
    // Providers may add a release date to the ID.
    const price=typeof model==='string'?rates[model]??rates[model.replace(/-20\d{6}$/,'')]:undefined
    if(!price||![inputTokens,cachedTokens,cacheWriteTokens,outputTokens].every(count)||cachedTokens+cacheWriteTokens>inputTokens)return
    micros+=(inputTokens-cachedTokens-cacheWriteTokens)*price.input+cachedTokens*price.cached+cacheWriteTokens*price.write+outputTokens*price.output
  }
  // Floating point noise must not add a micro.
  return Math.ceil(Math.round(micros*1000)/1000)
}
