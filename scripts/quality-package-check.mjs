import {readFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {unzipSync} from 'fflate'
import {createHash} from 'node:crypto'

const dir='local-report/quality/'
const zip=readFileSync(dir+'Jotcade.zip')
const files=unzipSync(zip)
const entries=Object.keys(files)
const data=name=>JSON.parse(Buffer.from(files['Jotcade/'+name]).toString('utf8'))
const local=name=>JSON.parse(readFileSync(dir+name+'.json','utf8'))
const games=data('games.json'),stats=data('metrics.json')
const expected=new Set(['index.html','metrics.json','games.json','jotcade.svg','before.png','after.png',
  'world-before.png','world-after.png','dock-before.png','dock-after.png',
  '2d.webm','3d.webm',...Array.from({length:4},(_,i)=>'studio-'+i+'.png'),
  ...games.flatMap(g=>[g.name+'.html',g.name+'.png',g.name+'.jotcade.json'])])
assert.deepEqual(new Set(entries),new Set([...expected].map(f=>'Jotcade/'+f)))
for(const entry of entries){
  assert(/^Jotcade\/[a-z0-9.-]+$/.test(entry)&&!entry.includes('..'))
  const name=entry.split('/')[1]
  const buf=Buffer.from(files[entry])
  assert(buf.equals(readFileSync(dir+'showcase/'+name)),'Archive mismatch '+name)
  assert(buf.length>30)
  if(/\.(json|html|svg)$/.test(entry)){
    const text=buf.toString('utf8')
    assert(!/sk-(?:proj-|svcacct-)?[a-z0-9_-]{25,}|(?:sk|rk)_(?:test|live)_\w{12,}|-----BEGIN [\w ]*PRIVATE KEY-----|Bearer\s+[a-z0-9._-]{18,}|C:\\+Users\\+|D:\\+PROJECTS\\+|(?:lab|combo|archive)_[a-f0-9]{7,8}\b/i.test(text),name)
  }
}
const offline=local('offline-checks')
for(const g of games){
  const phase=offline.find(o=>o.name===g.name)?.phase
  assert.equal(phase,g.tag==='starter'?'running':'won',g.name)
  const project=data(g.name+'.jotcade.json')
  assert.equal(project.memory,'')
  assert.equal(project.format,g.format)
  const html=Buffer.from(files['Jotcade/'+g.name+'.html']).toString()
  const encoded=html.match(/octet-stream">([A-Za-z0-9+/=]+)<\/script>/)[1]
  assert.deepEqual(JSON.parse(Buffer.from(encoded,'base64').toString()),project)
}
const imp=local('import-check')
assert(imp.created&&imp.removed&&!imp.unexpected&&!imp.errors)
assert.deepEqual(imp.imports,games.map(g=>g.name))
assert.deepEqual(imp.copies.sort(),['2d','3d'])
assert(stats.deployed&&stats.summary.total<=2000000)
assert(stats.flows.every(f=>f.status==='passed'))
console.log({version:stats.version,games:games.length,files:entries.length,bytes:zip.length,
  sha256:createHash('sha256').update(zip).digest('hex')})
