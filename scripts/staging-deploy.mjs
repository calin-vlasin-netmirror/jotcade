import { checkAccount, wrangler } from './staging-account.mjs'
import { releaseDescriptor, confirmRelease } from './release-deploy.mjs'
const target = process.argv[2]
if (!['ai', 'site', 'check'].includes(target)) throw Error('Expected check, ai or site.')
const env = await checkAccount()
if (target !== 'check') {
  if(target==='ai') for(const script of ['vision-build','qa-player-build']){
    (await import('node:child_process')).execFileSync(process.execPath,['scripts/'+script+'.mjs'],{stdio:'inherit'})
  }
  const config = target === 'ai' ? 'wrangler.ai.jsonc' : 'wrangler.staging.jsonc'
  const release=releaseDescriptor(target,process.argv.slice(3))
  wrangler(['deploy', '--config', config, '--keep-vars','--var',release.binding], env)
  const version=await confirmRelease(target,release.ref)
  console.log('Confirmed '+target+' on staging.jotcade.com as v'+version)
}
