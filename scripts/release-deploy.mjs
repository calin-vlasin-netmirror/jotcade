import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { releaseAreas } from './release-areas.mjs'

// All notes are public plain text. Do not take notes from shell output,
// commit messages, chat history, or environment variables.
export function releaseNotes(args) {
  const notes=[]
  for(let i=0;i<args.length;i+=2){
    const note=args[i+1]?.trim()
    if(args[i]!=='--note'||!note||note.length>240||notes.length>=5||/[\p{Cc}\p{Cf}<>]/u.test(note))
      throw Error('Expected up to five --note "Public release note" pairs of at most 240 characters each.')
    notes.push(note)
  }
  return notes
}

export function releaseDescriptor(target,args) {
  const notes=releaseNotes(args)
  const buildTime=target==='site'?readFileSync('dist-staging/build-time.txt','utf8').trim():undefined
  if(target==='site' && !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(buildTime))
    throw Error('Missing build time. Run npm run build:staging first.')
  const ref=randomUUID()
  const data={ref,notes,buildTime,date:new Date().toISOString(),areas:releaseAreas(target)}
  return { ref, binding:'JOTCADE_DEPLOYMENT:'+Buffer.from(JSON.stringify(data)).toString('base64') }
}

// Observe the deployed revision through the same read-only endpoint as
// Studio. A stale edge is never proof of a successful rollout.
export async function confirmRelease(target,ref,send=fetch,pause=wait) {
  // The static assets can be live several minutes before the new Durable
  // Object handler is serving. Wait for a matching receipt, never re-upload.
  for(let i=0;i<60;i++) {
    if(i)await pause(i<10?3000:6000)
    if(i%10===0&&i)console.log('Waiting for the '+target+' release to appear in staging history…')
    try {
      const response=await send('https://staging.jotcade.com/api/app-releases',{
        redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000),
      })
      if(!response.ok)continue
      const {releases}=await response.json()
      const release=releases?.find(r=>r.ref===ref&&r.target===target)
      if(release&&/^\d+\.\d+\.\d+$/.test(release.version))return release.version
    } catch { /* Cloudflare can serve the previous version during rollout. */ }
  }
  throw Error('Upload completed, but staging did not confirm this release yet. Check the version history before redeploying.')
}
