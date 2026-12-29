import {strFromU8,strToU8,unzipSync,zipSync} from 'fflate'
import {worldGame,type Game} from './catalog'
import {isModelSlot,artUrl,type ArtSlot} from './artwork'
import {usedModels} from './creative/free/usedModels'
import {modelCredits,modelFiles} from './models3d/travel'
import {modelFile} from './models3d/library'

export function publicFiles(source:Game){
  const {title,description,config,slug,art,kit,release,origin}=source
  if(!release||!/^[a-z0-9-]{1,64}$/.test(slug)||worldGame(config)&&config.arena)
    throw Error('Choose a public single-player release.')
  const playable=structuredClone(config)
  if(worldGame(playable)&&playable.creative)playable.creative.memory=''
  const {number,engine,schema,compatibility}=release
  return {title,description,config:playable,slug,art,kit,origin,
    release:{number,engine,schema,compatibility,gameId:'portable-'+slug}} as Game
}

export function offlineSource(names:string[],revision:string){
  // Limit both interception and eviction to this export. Leave unrelated app caches alone.
  return `const root=self.registration.scope,prefix='jotcade:'+root+':',cache=prefix+${JSON.stringify(revision)}
const paths=new Set(${JSON.stringify(names)}.map(path=>new URL(path,root).href))
self.addEventListener('install',event=>event.waitUntil(caches.open(cache).then(store=>store.addAll([...paths].map(url=>new Request(url,{cache:'reload'}))))))
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(prefix)&&key!==cache).map(key=>caches.delete(key)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return
 const url=new URL(event.request.url)
 url.search=''
 const href=url.href===root?root+'index.html':url.href
 if(paths.has(href))event.respondWith(caches.open(cache).then(store=>store.match(href)).then(hit=>hit||fetch(event.request)))
})`
}

export async function gameBundle(source:Game,get:typeof fetch=fetch){
  const game=publicFiles(source)
  const response=await get('/portable-runtime.zip',{redirect:'error',credentials:'omit'})
  if(!response.ok)throw Error('Player package unavailable. Please retry.')
  const root=unzipSync(new Uint8Array(await response.arrayBuffer()))
  if(!root['index.html']||Object.keys(root).some(p=>p.includes('..')||!/^[\w./-]+$/.test(p)||p.startsWith('/')))throw Error('Invalid runtime.')
  for(const [slot,id] of Object.entries(source.artwork??{})){
    if(!id||!/^[a-f0-9-]{36}$/.test(id))throw Error('Invalid art reference.')
    const model=isModelSlot(slot)
    const asset=await get(artUrl(id),{redirect:'error',credentials:'omit'})
    const mime=asset.headers.get('content-type')?.split(';')[0]
    if(!asset.ok||!(model?mime==='application/json':mime&&/^image\/(png|webp|jpeg)$/.test(mime)))throw Error('Could not package '+slot+'. Check this release.')
    const name=(model?'model-':'image-')+slot
    const bytes=new Uint8Array(await asset.arrayBuffer())
    if(model)root['artwork/'+name+'.json']=bytes
    else if(mime==='image/png')root['artwork/'+name+'.png']=bytes
    else{
      const img=await createImageBitmap(new Blob([bytes]))
      const canvas=document.createElement('canvas')
      canvas.width=img.width;canvas.height=img.height;canvas.getContext('2d')!.drawImage(img,0,0);img.close()
      const png=await new Promise<Blob>((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('Image conversion failed.'))))
      root['artwork/'+name+'.png']=new Uint8Array(await png.arrayBuffer())
    }
    game.artwork??={}
    game.artwork[slot as ArtSlot]=name
  }
  const kinds=worldGame(game.config)?usedModels(game.config.creative):[]
  for(const [kind,bytes] of Object.entries(await modelFiles(kinds,get)))root[modelFile(kind).replace(/^\.?\//,'')]=new Uint8Array(bytes)
  if(kinds.length)root['NOTICES.txt']=strToU8([strFromU8(root['NOTICES.txt']??new Uint8Array()),modelCredits(kinds)].filter(Boolean).join('\n\n'))
  const {title,slug}=game
  root['sdk.js']=strToU8(`// Public, local-only game events for integrations in index.html.
export function onRound(listener){
  const receive=event=>listener(Object.freeze({...event.detail}))
  window.addEventListener('jotcade:round',receive)
  return ()=>window.removeEventListener('jotcade:round',receive)
}
export async function metadata(){
  const {title,slug,description,release}=await (await fetch(new URL('./game.json',import.meta.url))).json()
  return Object.freeze({title,slug,description,release:release.number})
}`)
  const manifest={name:title,short_name:title.slice(0,18),id:'./',start_url:'./',scope:'./',display:'standalone',
    background_color:'#111527',theme_color:'#111527',icons:[{src:'./jotcade.svg',sizes:'any',type:'image/svg+xml'}]}
  root['app.webmanifest']=strToU8(JSON.stringify(manifest))
  root['game.json']=strToU8(JSON.stringify(game))
  root['offline.js']=strToU8(offlineSource(Object.keys(root),crypto.randomUUID()))
  const out:Record<string,Uint8Array>={}
  for(const [path,content] of Object.entries(root))out['web/'+path]=content
  const id='com.jotcade.g'+slug.replace(/-/g,'').slice(0,43)
  out['capacitor.config.json']=strToU8(JSON.stringify({appId:id,appName:title,webDir:'web'}))
  out['package.json']=strToU8(JSON.stringify({private:true,name:'jotcade-'+slug,version:'1.0.0',main:'desktop.cjs',
    scripts:{desktop:'electron .',android:'cap add android',ios:'cap add ios',sync:'cap sync'},
    dependencies:{'@capacitor/core':'^8','@capacitor/ios':'^8','@capacitor/android':'^8'},
    devDependencies:{'@capacitor/cli':'^8',electron:'^42'}},null,2))
  out['desktop.cjs']=strToU8(`const {app,BrowserWindow,protocol,net}=require('electron')
const path=require('node:path'),{pathToFileURL}=require('node:url')
protocol.registerSchemesAsPrivileged([{scheme:'game',privileges:{secure:true,standard:true,supportFetchAPI:true,corsEnabled:true}}])
app.whenReady().then(()=>{
 const dir=path.join(__dirname,'web')
 protocol.handle('game',req=>{
   const url=new URL(req.url),p=url.pathname.slice(1)||'index.html'
   if(url.host!=='localhost'||!/^[\\w./-]+$/.test(p)||p.includes('..'))return new Response(null,{status:404})
   return net.fetch(pathToFileURL(path.join(dir,p)).href)
 })
 const win=new BrowserWindow({width:1280,height:800,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}})
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
 win.webContents.on('will-navigate',event=>event.preventDefault())
 win.loadURL('game://localhost/')
})
app.on('window-all-closed',()=>app.quit())`)
  out['README.txt']=strToU8(`Host the contents of web/ together on a dedicated HTTPS origin or subfolder. Use localhost during development. First load installs the offline cache where supported. Do not open index.html as a file.
Local saves only. Multiplayer, hosted AI conversations, Jotcade sign-in, rankings and purchases require the hosted game.
Integration SDK: import {onRound, metadata} from './sdk.js' in your own module. Try console.log(await metadata()) and const stop = onRound(console.log). Call stop() to unsubscribe. Events are for local UI only, never trust scores for payments.
Native starter projects require local dependencies, native toolchains and signing. Set your unique app ID in capacitor.config.json. Run npm install then npm run android or npm run ios on macOS. Use npm run sync after updates. For a desktop preview run npm run desktop.
Check your distribution rights for all art, game content and dependencies. Review web/NOTICES.txt and retain attribution.
${game.origin?'Remixed from @'+game.origin.owner+' / '+game.origin.slug+' v'+game.origin.release:''}`)
  return zipSync(out,{level:0})
}
