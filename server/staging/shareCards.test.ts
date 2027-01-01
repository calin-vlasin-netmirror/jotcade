import {test,expect,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {builtins} from '../../src/catalog'
import {arenaWorld} from '../../src/arena/project'
import {defaultArena} from '../../src/arena/spec'
import {shareCard} from './shareCards'
import {remixLink} from '../../src/remixLink'

const origin='https://staging.jotcade.com'
const publicGame={slug:'custom',creator:'alice',title:'A $& "run"',description:'<script>bad</script>',
  release:{number:1},rating:{count:0,average:null,written:0},prompt:'private'}
const render=(slug:string,read:()=>Promise<Response>,agent='Discordbot')=>shareCard(
  new Request('https://staging.jotcade.com/play/'+slug,{headers:{'User-Agent':agent}}),
  new Response('<title>Default</title><meta property="og:image" content="initial">',{headers:{'Content-Type':'text/html'}}),read)
test('card previews use an absolute cover and escape titles, exclude sensitive fields and all unlisted links',async()=>{
  const get=vi.fn(async()=>Response.json({game:publicGame}))
  const html=await (await render('rooftop-rush',get)).text()
  expect(html).toContain('https://staging.jotcade.com/brand/rooftop-rush-hd.webp')
  expect(html).not.toContain('initial')
  await render('u/'+'a'.repeat(32),get)
  await render('custom',get,'Mozilla/5.0')
  expect(get).not.toHaveBeenCalled()
  const other=await (await render('custom',get)).text()
  expect(other).toContain('A $&amp; &quot;run&quot;')
  expect(other).not.toMatch(/private|<script>/)
})

test('every built-in has a usable same-origin card without querying creator games',async()=>{
  const get=vi.fn(async()=>new Response(null,{status:404}))
  const shell=readFileSync('index.html','utf8')
  for(const {slug,title} of [...builtins,{slug:'frostveil',title:'Frostveil'}]){
    const req=new Request(origin+'/play/'+slug+'/?room=room-secret',{headers:{'User-Agent':'WhatsApp','Cookie':'private-cookie'}})
    const res=await shareCard(req,new Response(shell,{headers:{'Content-Type':'text/html;charset=utf-8'}}),get)
    const html=await res.text()
    const path='/brand/'+slug+'-hd.webp'
    expect(readFileSync('public'+path).subarray(8,12).toString()).toBe('WEBP')
    expect(html).toContain('<title>'+title+' · Jotcade</title>')
    expect(html).toContain('property="og:url" content="'+origin+'/play/'+slug+'"')
    expect(html).toContain('property="og:image" content="'+origin+path+'"')
    expect(html).toContain('name="twitter:image" content="'+origin+path+'"')
    expect(html).toContain('property="og:image:alt" content="'+title+' cover"')
    expect(html.match(/name="description"/g)).toHaveLength(1)
    expect(html.match(/property="og:title"/g)).toHaveLength(1)
    expect(html).not.toMatch(/room-secret|private-cookie|orbit-sm/)
  }
  expect(get).not.toHaveBeenCalled()
})

test('only released background artwork gets a preview and a withdrawn link loses its card',async()=>{
  const first='11a73acf-e925-4d19-bd9c-165509765223',second='3b6af067-16bf-438a-94bc-e29a7c8854af'
  const release=(background:string)=>Response.json({game:{...publicGame,artwork:{background,hero:'hidden-hero'}}})
  const get=vi.fn().mockResolvedValueOnce(release(first)).mockResolvedValueOnce(release(second))
    .mockResolvedValueOnce(new Response(null,{status:404}))
  const original=await render('custom?invite=private-query',get)
  expect(original.headers.get('Cache-Control')).toContain('no-store')
  const html=await original.text()
  expect(html).toContain('property="og:image" content="'+origin+'/api/artwork/'+first+'"')
  expect(html).toContain('content="A $&amp; &quot;run&quot; game background"')
  expect(html).not.toMatch(/private|hidden-hero|<script>/)
  expect(get.mock.calls[0]).toEqual(['/api/play/custom'])
  const next=await (await render('custom',get)).text()
  expect(next).toContain(second)
  expect(next).not.toContain(first)
  const retired=await (await render('custom',get)).text()
  expect(retired).toContain('<title>Default</title>')
  expect(retired).not.toContain(second)
})

test('a lane battle is shared with the painting of its first painted hero',async()=>{
  const painting='11a73acf-e925-4d19-bd9c-165509765223',face='3b6af067-16bf-438a-94bc-e29a7c8854af'
  const config=arenaWorld({...defaultArena(),heroes:['flint','sable']},'Painted')
  const card=async(artwork:Record<string,string>)=>(await render('custom',async()=>Response.json({game:{...publicGame,config,artwork}}))).text()
  expect(await card({'portrait-flint':face,'splash-sable':painting})).toContain('property="og:image" content="'+origin+'/api/artwork/'+painting+'"')
  for(const artwork of [{'portrait-flint':face},{'splash-orrun':painting},{'splash-flint':'not-a-picture'}] as Record<string,string>[])
    expect(await card(artwork)).toContain('/brand/orbit-sm.webp')
})

test('private, unlisted, mismatched and incomplete releases do not customize the shell',async()=>{
  for(const patch of [{preview:true},{rating:undefined},{release:undefined},{slug:'u/secret'},{slug:'other'}]){
    const html=await (await render('custom',async()=>Response.json({game:{...publicGame,...patch}}))).text()
    expect(html).toContain('<title>Default</title>')
    expect(html).not.toContain('run')
  }
  for(const background of ['../account','https://example.org','asset" onload="bad','not-an-image']){
    const html=await (await render('custom',async()=>Response.json({game:{...publicGame,artwork:{background}}}))).text()
    expect(html).toContain('/brand/orbit-sm.webp')
    expect(html).not.toContain(background)
  }
})
test('remix return paths permit only a literal local Studio path and a positive release number',()=>{
  expect(remixLink('/studio?remix=game-23&release=42')?.slice(1)).toEqual(['game-23','42'])
  for(const path of ['/studio?remix=x&release=0','//other.invalid','/studio?remix=x&release=1&next=abc','/studio?remix=u/abc&release=1'])expect(remixLink(path)).toBeNull()
})

test('a contest link shows its name, organiser and format cover, and a draft keeps the default card',async()=>{
  const card=(read:()=>Promise<Response>)=>shareCard(new Request(origin+'/c/summer-catch-ab12c',{headers:{'User-Agent':'WhatsApp'}}),
    new Response('<title>Default</title>',{headers:{'Content-Type':'text/html'}}),read)
  const contest={settings:{name:'Summer "Catch"',organiser:'Bakery',intro:'',prize:'A cake'},
    game:{title:'Berry',project:{scripts:[{source:'// @jotcade-kit {"kit":"catch","look":"reef"}\n'}]}}}
  const get=vi.fn(async()=>Response.json(contest))
  const html=await (await card(get)).text()
  expect(get.mock.calls).toEqual([['/api/c/summer-catch-ab12c']])
  expect(html).toContain('Summer &quot;Catch&quot; · Bakery')
  expect(html).toContain('A cake')
  expect(html).toContain('content="'+origin+'/art/kit-catch.webp"')
  expect(html).toContain('content="'+origin+'/c/summer-catch-ab12c"')
  expect(await (await card(async()=>new Response(null,{status:404}))).text()).toContain('<title>Default</title>')
})
