// node scripts/ci.mjs <group> [--shard=1/3]
// Runs one group of the checks on GitHub, or here. A failure does not stop the
// checks after it, because a list that ends at the first failure hides the rest.
// On GitHub the last lines of a failed check become an annotation, which can be
// read without opening the log.
import {spawn} from 'node:child_process'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {delimiter,resolve} from 'node:path'

const {scripts}=JSON.parse(readFileSync('package.json','utf8'))
const steps=name=>scripts[name].split(' && ')
const bundles=[...steps('build:staging'),
  'wrangler deploy --dry-run --outdir .tmp/worker-ai --config wrangler.ai.jsonc','wrangler deploy --dry-run --outdir .tmp/worker --config wrangler.staging.jsonc']
const shard=process.argv.find(a=>a.startsWith('--shard='))?.slice(8)
const run=(...names)=>names.map(name=>'npm run '+name)
/** The first list is needed by everything after it, so a failure there ends the group. */
const groups={
  unit:[['tsc --noEmit'],['vitest run --maxWorkers=4 --reporter=dot'+(shard?' --shard='+shard:'')]],
  browsers:[['vite build'],['playwright test --trace off']],
  release:[[],['node --test scripts/release-areas.test.mjs scripts/release-deploy.test.mjs',...run('test:email','check:production')]],
  staging:[bundles,steps('staging:test').filter(step=>step.startsWith('node '))],
  market:[bundles,[...run('test:portable','test:launch'),'node scripts/director-live.mjs','node scripts/director-improve.mjs','node scripts/marketplace-local.mjs',
    ...run('test:art:studio','test:manage','test:npc','test:chains')]],
  creative:[bundles,run('test:3d','test:maze','test:patrol','test:creative','test:free','test:inspiration','test:free:performance','test:creative:performance','test:patrol:simulation','test:performance:3d')],
}
const group=process.argv[2]
if(!groups[group]){console.error('Choose one of '+Object.keys(groups).join(', '));process.exit(2)}
const env={...process.env,NO_COLOR:'1',PATH:resolve('node_modules/.bin')+delimiter+(process.env.PATH??process.env.Path)}
delete env.Path
delete env.FORCE_COLOR
const plain=text=>text.replace(/\x1b\[[0-9;]*m/g,'')
const escape=text=>text.replace(/%/g,'%25').replace(/\r/g,'').replace(/\n/g,'%0A')
mkdirSync('.tmp/ci',{recursive:true})
const failed=[]
async function check(command){
  const began=Date.now(),log=[]
  const child=spawn(command,{shell:true,env,stdio:['ignore','pipe','pipe']})
  // A check that hangs must not use up the time of the others.
  const timer=setTimeout(()=>{log.push('Stopped after 12 minutes.\n');child.kill()},12*60000)
  for(const stream of [child.stdout,child.stderr])stream.on('data',part=>{log.push(part.toString());process.stdout.write(part)})
  const code=await new Promise(done=>{child.on('close',done);child.on('error',error=>{log.push(String(error));done(1)})})
  clearTimeout(timer)
  const seconds=Math.round((Date.now()-began)/1000)
  console.log('\n'+(code===0?'PASSED':'FAILED')+' '+command+' '+seconds+'s\n')
  if(code===0)return true
  failed.push(command)
  const lines=plain(log.join('')).split('\n').filter(line=>line.trim()&&!/TLS|^\s+at .*node_modules/.test(line))
  const telling=lines.filter(line=>/FAIL |Error:|failed at|✘/.test(line)).slice(0,14)
  writeFileSync('.tmp/ci/'+group+'-'+failed.length+'.log',command+'\n'+lines.join('\n'))
  if(process.env.GITHUB_ACTIONS)console.log('::error title='+escape(command.replace(/[,:]/g,' ').slice(0,80))+'::'+escape([...telling,'…',...lines.slice(-26)].join('\n').slice(0,3800)))
  return false
}
const [needed,checks]=groups[group]
let ready=true
for(const command of needed)if(!await check(command)){ready=false;break}
if(ready)for(const command of checks)await check(command)
console.log(failed.length?'Failed: '+failed.join(' | '):'All of '+group+' passed.')
process.exitCode=failed.length?1:0
