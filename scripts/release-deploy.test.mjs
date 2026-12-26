import assert from 'node:assert/strict'
import test from 'node:test'
import { confirmRelease, releaseDescriptor, releaseNotes } from './release-deploy.mjs'

test('preparing a deployment only creates a fresh confirmation token and metadata',()=>{
  const a=releaseDescriptor('ai',['--note','  Better handling of level prompts. '])
  const b=releaseDescriptor('ai',[])
  const unpack=d=>JSON.parse(Buffer.from(d.binding.split(':')[1],'base64').toString('utf8'))
  assert.notEqual(a.ref,b.ref)
  assert.deepEqual(unpack(a).notes,['Better handling of level prompts.'])
  assert.deepEqual(unpack(b).notes,[])
  assert.equal(unpack(a).version,undefined)
  assert.equal(unpack(a).ref,a.ref)
  for (const args of [['--note'],['--token','ignored'],['--note','<script>'],['--note',' '],
    ['--note','x'.repeat(241)],Array(6).fill(['--note','line']).flat()]){
    assert.throws(()=>releaseNotes(args))
  }
})

test('an unconfirmed deployment cannot be counted from an older site or the other worker',async()=>{
  const rows=[new Response('old site',{status:404}),Response.json({releases:[
    {target:'site',ref:'old',version:'0.1.1'},{target:'ai',ref:'current',version:'0.1.2'},
  ]}),Response.json({releases:[{target:'site',ref:'current',version:'0.1.3'}]})]
  const version=await confirmRelease('site','current',async()=>rows.shift(),async()=>{})
  assert.equal(version,'0.1.3')
  assert.equal(rows.length,0)
  await assert.rejects(confirmRelease('site','current',async()=>Response.json({releases:[]}),async()=>{}),
    /did not confirm/)
})
