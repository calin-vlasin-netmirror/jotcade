import { productionBuild } from '../deploymentTarget'

type Target = 'site' | 'ai'
export type Bindings = Record<string,unknown>

const required = {
  site: ['ASSETS','GENERATOR','STUDIO','ARENA','DUO','ART_BUCKET'],
  ai: ['PREVIEW_QUOTA'],
}
const optional = {
  site: ['ACCESS_TEAM','ACCESS_AUD','ADMIN_BOOTSTRAP','ADMIN_MFA_KEY','TURN_KEY_ID','TURN_KEY_API_TOKEN',
    'GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','EMAIL','EMAIL_FROM','RESEND_API_KEY'],
  ai: ['OPENAI_API_KEY'],
}
const budgets = {
  site: ['AI_DAILY_MICROS','AI_MONTHLY_MICROS','AI_USER_DAILY_MICROS'],
  ai: ['AI_DAILY_REQUESTS'],
}

function bounded(value:unknown, max:number){
  return typeof value==='string' && /^[1-9]\d{0,8}$/.test(value) && Number(value)<=max
}

// Fail closed on unknown bindings, including staging, Stripe, public preview
// credentials and the other Worker's secrets. Never log the offending key.
export function productionBindings<T>(target:Target, env:Bindings):T {
  const allowed = new Set(['JOTCADE_ENV','CF_VERSION_METADATA','JOTCADE_DEPLOYMENT',
    ...required[target],...budgets[target],...optional[target].map(k=>'PRODUCTION_'+k)])
  if(target==='ai')allowed.add('JOTCADE_PAUSED')
  if(!productionBuild || env.JOTCADE_ENV!=='production' ||
     Object.keys(env).some(key=>!allowed.has(key)) ||
     required[target].some(key=>!env[key]) ||
     budgets[target].some(key=>!bounded(env[key],target==='ai'?200:30_000_000)) ||
     (target==='site' && (Number(env.AI_USER_DAILY_MICROS)>Number(env.AI_DAILY_MICROS) ||
       Number(env.AI_DAILY_MICROS)>Number(env.AI_MONTHLY_MICROS))) ||
     (target==='ai' && env.JOTCADE_PAUSED!=='true' &&
       (env.JOTCADE_PAUSED!=='false'||!env.PRODUCTION_OPENAI_API_KEY))) {
    throw Error('Invalid private production configuration')
  }
  const mapped:Bindings = {}
  for(const key of allowed)if(env[key]!==undefined)mapped[key.replace(/^PRODUCTION_/,'')]=env[key]
  return mapped as T
}

export function unavailable() {
  return Response.json({error:'Service unavailable.'},{status:503,headers:{'Cache-Control':'no-store'}})
}
