import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {mkdir,writeFile} from 'node:fs/promises'
import {build} from 'esbuild'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers')){
  process.env.PLAYWRIGHT_BROWSERS_PATH='0'
}
const {chromium}=await import('playwright')
const {outputFiles}=await build({
  stdin:{contents:`
    export {reviewVisuals} from './server/vision/index'
    export {pearlbound} from './src/creative/free/pearlbound'
    export {lighthouse} from './src/creative/free/lighthouse'
  `,resolveDir:process.cwd()},
  bundle:true,write:false,platform:'node',format:'esm',target:'node22',
})
const {reviewVisuals,pearlbound,lighthouse}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
const software=process.argv.includes('--no-webgl')
const browser=await chromium.launch({
  channel:process.env.JOTCADE_BROWSER||(!existsSync(chromium.executablePath())&&process.platform==='win32'?'chrome':undefined),
  args:software?['--disable-webgl']:['--enable-unsafe-swiftshader','--use-angle=swiftshader'],
})
const dir=software?'local-report/vision/software':'local-report/vision'
const results=[]
try{
  await mkdir(dir,{recursive:true})
  for(const project of [pearlbound,lighthouse]){
    const started=performance.now()
    let jpeg,metrics
    let billed=0
    const check=await reviewVisuals({
      project,intent:'Studio replay sanity check',key:'local-only-credential',timeoutMs:20_000,
      browser:{async quickAction(action,request){
        try{
          assert.equal(action,'screenshot')
          assert.equal(request.url,undefined)
          assert(!request.html.includes('local-only-credential'))
          assert(!request.html.includes(project.memory))
          const page=await browser.newPage({viewport:request.viewport,offline:true})
          const errors=[],network=[]
          page.on('pageerror',error=>errors.push(error.message))
          page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
          page.on('request',request=>network.push(request.url()))
          await page.setContent(request.html)
          const {selector,timeout}=request.waitForSelector
          await page.waitForSelector(selector,{timeout}).catch(e=>{throw Error(errors.join('\n')||e.message)})
          metrics=await page.evaluate(()=>{
            const frames=Array.from(document.querySelectorAll('canvas'),canvas=>{
              const ctx=canvas.getContext('2d')
              const data=ctx.getImageData(0,0,canvas.width,canvas.height).data
              const colors=new Set()
              for(let i=0;i<data.length;i+=16)colors.add(data[i]*65536+data[i+1]*256+data[i+2])
              return {data,renderer:canvas.dataset.renderer,colors:colors.size,calls:Number(canvas.dataset.drawCalls),tick:Number(canvas.dataset.tick)}
            })
            const first=frames[0].data
            return frames.map(({data,colors,calls,tick,renderer})=>{
              let changed=0
              for(let i=0;i<data.length;i+=4){
                if(Math.abs(first[i]-data[i])+Math.abs(first[i+1]-data[i+1])+Math.abs(first[i+2]-data[i+2])>30)changed++
              }
              return {tick,calls,colors,changed,renderer}
            })
          })
          assert.deepEqual(errors,[])
          assert.deepEqual(network,[])
          assert.equal(metrics.length,3)
          assert(metrics.every(frame=>frame.renderer===(project.format==='2d'?'canvas':software?'software':'three')))
          assert(metrics.every(frame=>frame.colors>80&&frame.calls>0))
          assert(metrics[1].changed>200&&metrics[2].changed>200)
          jpeg=await page.screenshot(request.screenshotOptions)
          await page.close()
          await writeFile(dir+'/'+project.format+'.jpg',jpeg)
          return new Response(jpeg,{headers:{'Content-Type':'image/jpeg'}})
        }catch(error){console.error(error);throw error}
      }},
      send:async(url,config)=>{
        assert.equal(url,'https://api.openai.com/v1/responses')
        const body=JSON.parse(config.body)
        assert.equal(body.input[0].content[1].image_url,'data:image/jpeg;base64,'+jpeg.toString('base64'))
        const text=JSON.stringify({status:'passed',summary:'Local provider stub for offline capture.',issues:[]})
        return Response.json({
          status:'completed',usage:{input_tokens:172,output_tokens:19},
          output:[{type:'message',content:[{type:'output_text',text}]}],
        })
      },
      onUsage:usage=>{billed+=usage.inputTokens+usage.outputTokens},
    })
    assert.equal(check.status,'passed',JSON.stringify(check))
    assert.equal(billed,191)
    assert.deepEqual(check.ticks,metrics.map(m=>m.tick))
    const result={project:project.title,format:project.format,elapsedMs:Math.round(performance.now()-started),bytes:jpeg.length,frames:metrics}
    results.push(result)
    console.log(result)
  }
  await writeFile(dir+'/report.json',JSON.stringify({browser:browser.version(),provider:'mock',results},null,2)+'\n')
}finally{await browser.close()}
