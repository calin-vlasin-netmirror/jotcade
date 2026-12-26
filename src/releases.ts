import { hosted } from './deploymentTarget'
export type Release = {
  version: string
  date: string
  target: 'site' | 'ai'
  changes: string[]
  buildTime?: string
}

function validRelease(entry: unknown): entry is Release {
  if (!entry || typeof entry !== 'object') return false
  const {version, date, target, changes, buildTime} = entry as Release
  return typeof version==='string' && /^\d+\.\d+\.\d+$/.test(version) &&
    typeof date==='string' && Number.isFinite(Date.parse(date)) &&
    (target==='site'||target==='ai') && Array.isArray(changes) && changes.length>0 &&
    changes.every(s=>typeof s==='string'&&s.length>0&&s.length<=320) &&
    (buildTime===undefined || (typeof buildTime==='string' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(buildTime)))
}

export async function getReleases():Promise<Release[]> {
  if (hosted) {
    const response=await fetch('/api/app-releases',{
      cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000),
    })
    if(!response.ok)throw Error('Release history unavailable')
    const {releases}=await response.json()
    if(!Array.isArray(releases)||!releases.every(validRelease))throw Error('Invalid release history')
    if(releases.length)return releases
  }
  // The offline preview and simulated Workers do not have a deployment ID.
  const buildTime=import.meta.env.JOTCADE_BUILT_AT as string
  return [{
    target:'site',version:import.meta.env.JOTCADE_VERSION,buildTime,
    date:buildTime.replace(' ','T')+'Z',
    changes:['Open the version button to see what changed in each release.'],
  }]
}
