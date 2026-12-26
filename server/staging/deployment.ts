// This descriptor comes from a running Worker, never a browser request.
// Only the release notes, time and an independent confirmation token leave
// the service. Keep provider version IDs and source fingerprints private.
export interface DeploymentEnv {
  CF_VERSION_METADATA?: {id:string;timestamp:string}
  JOTCADE_DEPLOYMENT?: string
}
export type Deployment = {
  id:string
  date:string
  target:'site'|'ai'
  ref?:string
  buildTime?:string
  notes:string[]
  areas:Record<string,string>
}
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
export function deployment(env:DeploymentEnv,target:Deployment['target']):Deployment|null {
  let data:Partial<Deployment>={}
  if(env.JOTCADE_DEPLOYMENT) {
    try {
      const decoded=Uint8Array.from(atob(env.JOTCADE_DEPLOYMENT),c=>c.charCodeAt(0))
      data=JSON.parse(new TextDecoder().decode(decoded))??{}
    } catch { /* A missing release note cannot prevent the application from loading. */ }
  }
  const ref=typeof data.ref==='string'&&uuid.test(data.ref)?data.ref:undefined
  const id=env.CF_VERSION_METADATA?.id||ref
  const time=Date.parse(env.CF_VERSION_METADATA?.timestamp||data.date||'')
  if(!id||!uuid.test(id)||!Number.isFinite(time))return null
  const buildTime=target==='site'&&typeof data.buildTime==='string'&&
    /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(data.buildTime)?data.buildTime:undefined
  const notes=Array.isArray(data.notes)?data.notes.filter(line=>typeof line==='string'&&
    line.trim()&&line.length<=240&&!/[\p{Cc}\p{Cf}<>]/u.test(line)).slice(0,5):[]
  const areas=Object.fromEntries(Object.entries(data.areas??{}).filter(([title,digest])=>
    /^[A-Za-z0-9][A-Za-z0-9 ,&+/'()-]{0,47}$/.test(title)&&typeof digest==='string'&&
    /^[a-f0-9]{64}$/.test(digest)).slice(0,16))
  return {target,id,date:new Date(time).toISOString(),ref,buildTime,notes,areas}
}
