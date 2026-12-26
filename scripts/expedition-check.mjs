// Render the Creative kit locally. No login, external network or provider calls.
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {hardwareLaunch,physicalGPU} from './arena-hardware.mjs'

const native=process.argv.includes('--hardware')

const path='local-report/expedition'
mkdirSync(path,{recursive:true})
const bundle=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  import {Color,WebGLRenderer} from 'three'
  import {expeditionKinds} from './src/creative/free/api'
  import {makeScene} from './src/creative/free/scene'
  import {colorReader} from './src/creative/free/drawing'
  import {sprite,spriteStamps} from './src/creative/free/sprites'
  import {setGraphicsLevel} from './src/graphics/preferences'
  import {freeRenderer} from './src/creative/free/render'
  import {createFree} from './src/creative/free/game'
  import {orbit,rally} from './src/creative/free/examples'

  const styles={
    boat:['#eb505b',4.09],lighthouse:['#e94b54',3.5],lantern:['#357591',3.41],chest:['#b85646',3.68],
    fish:['#fe8535',1.99],mushroom:['#fb516c',3.41],key:['#ffbf43',2.73],door:['#379ba9',3.57],
    diver:['#ff9344',3.41],coral:['#ff7387',3.59],sprout:['#58c968',3.55],potion:['#9b58ee',3.44],
  }
  function canvas(w,h=w){
    const c=document.createElement('canvas')
    c.width=w;c.height=h
    return c
  }
  // Fingerprint the visible mask, independent of the test tints. A default
  // ball fallback must fail even if every kind happens to have its own tint.
  function silhouette(c){
    const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data
    let mask='',pixels=0
    for(let i=3;i<data.length;i+=4){
      if(data[i]>127){mask+='1';pixels++}
      else mask+='0'
    }
    if(pixels<c.width*c.height*.04||pixels>c.width*c.height*.82)throw Error('Unexpected coverage '+pixels+' / '+c.width*c.height)
    return mask
  }
  window.collection=()=>{
    setGraphicsLevel('Medium')
    const renderer=new WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
    renderer.setSize(320,320,false)
    window.previewGPU=renderer.domElement
    renderer.setClearColor(0,0)
    const scene=makeScene(false,true)
    scene.camera.aspect=1
    const color=colorReader(),sky=new Color('#86bcde')
    const icons=new Set(),models=new Set(),stamps=new Set()
    try{
      for(const kind of ['ball',...expeditionKinds]){
        const [paint,yaw]=kind==='ball'?['#7733aa',0]:styles[kind]
        const mesh=canvas(320),icon=canvas(192),small=canvas(48)
        scene.update([{op:'camera',args:[0,.45,2,0,0,0,34]},{op:'model',args:[kind,0,0,0,1,paint,yaw]}],color,sky)
        renderer.render(scene.world,scene.camera)
        if(renderer.getContext().getError())throw Error('WebGL error drawing '+kind)
        mesh.getContext('2d').drawImage(renderer.domElement,0,0)
        sprite(icon.getContext('2d'),kind,96,96,170,paint,0)
        const brush=small.getContext('2d'),stamp=spriteStamps(brush,1)
        stamp(kind,paint,32)
        if(!stamp(kind,paint,32))throw Error('Missing cached stamp for '+kind)
        sprite(brush,kind,24,24,32,paint,0,undefined,0,stamp)
        for(const [set,image] of [[icons,icon],[models,mesh],[stamps,small]]){
          const mask=silhouette(image)
          if(set.has(mask))throw Error('Duplicate silhouette for '+kind)
          set.add(mask)
        }
        if(kind==='ball')continue
        const tile=document.createElement('article')
        tile.style.setProperty('--tint',paint)
        tile.innerHTML='<header><b>'+kind+'</b><code>'+paint+'</code></header>'
        tile.append(mesh,icon,small)
        document.querySelector('main').append(tile)
      }
      return {sprites:icons.size-1,models:models.size-1,stamps:stamps.size-1}
    }finally{scene.dispose();renderer.dispose()}
  }
  window.shots=()=>{
    setGraphicsLevel('High')
    const output=[],used=new Set()
    for(const [template,source] of [[orbit,reef],[rally,harbor],[rally,grove],[orbit,cove]]){
      const project={...template,scripts:[{id:'init',source:'s.x=1'},{id:'update',source:'if(i.right)s.x++;if(i.pressA)win()'},{id:'draw',source}]}
      const frame=createFree(project).frame()
      for(const {op,args} of frame.commands)if(op==='sprite'||op==='model')used.add(args[0])
      const c=canvas(960,540)
      const capture=canvas(960,540)
      document.body.append(c)
      const view=freeRenderer(c,project.format,false,undefined,project)
      try{
        view.draw(frame)
        capture.getContext('2d').drawImage(c,0,0,960,540)
        const {drawCalls,triangles}=c.dataset
        if(!(Number(drawCalls)>0))throw Error('No draw calls for '+project.format)
        if(project.format==='3d'&&!(Number(triangles)>0))throw Error('No 3D geometry')
        output.push({format:project.format,commands:frame.commands.length,drawCalls,triangles})
      }finally{view.dispose();c.remove()}
      document.querySelector('footer').append(capture)
    }
    for(const kind of expeditionKinds)if(!used.has(kind))throw Error('Missing from scenes: '+kind)
    return output
  }

  const grove=${JSON.stringify([
    "backdrop('grove')","camera(2.7,3.8,8,0,1.12,0,40)",
    "surface('moss',0,-.23,0,32,.46,16,'#488958')",
    "for(let i=0;i<11;i++){model('tree',-8+1.6*i,1.2+.4*cos(i),-4-1.7*sin(i),2.4+.8*cos(i),i%2?'#4b9a76':'#2c847b')}",
    "for(let j=0;j<8;j++){model('rock',-4.9+1.2*j,.29,-2.7,.8+.37*cos(j*4),'#6c8293',j)}",
    "for(let j=0;j<8;j++){surface('stone',.4+cos(j*.56),.03,-1.5+.68*j,1.37,.12,.53,'#ebbc8b',-.22*cos(j))}",
    "model('door',1.38,1.61,-1.7,3.06,'#c65445',3.48)",
    "for(let k=0;k<2;k++){cylinder(-.12+2.96*k,.42,-1.41,.29,.84,'#45526b');model('lantern',-.12+2.96*k,1.26,-1.41,.84,'#2e83a7')}",
    "model('mushroom',-1.55,.84,.16,1.68,'#e84058',3.7)",
    "model('mushroom',-2.61,.6,.48,1.2,'#ffb346',3.28)",
    "model('mushroom',-1.74,.5,1.25,1,'#8657e5',3.53)",
    "model('key',1.07,1.18,.91,1.06,'#ffc11d',3.08)",
    "model('sprout',3.57,.61,-.44,1.22,'#8be54d',.45)",
    "model('potion',2.86,.61,1.29,1.22,'#b647ec',3.45)",
    "for(let n=0;n<17;n++){if(n<7||n>9)model('flower',-5+.63*n,.29,2.28+.62*sin(n*1.33),.38+.2*cos(n*2),n%2?'#ffe9ae':'#ff7db0',3.58)}",
  ].join(';'))}
  const cove=${JSON.stringify([
    "gradient('#177696','#0f375f')",
    "for(let j=0;j<105;j++){line(j*67%965,j*33%540,j*67%965+6+11*cos(j),j*33%540, 'rgba(126,246,255,.23)',3)}",
    "for(let i=0;i<7;i++){let x=[80,350,662,886,710,116,326][i];let y=[60,89,170,28,462,452,544][i];let r=[102,58,104,97,124,119,55][i];circle(x,y,r+40,'#137994');circle(x,y,r+20,'#37b8bb');circle(x,y,r+7,'#a6e6cd');circle(x,y,r,'#f1c376');circle(x,y-8,r-15,'#78bf6f');sprite('tree',x-r*.58,y-41,r*.82,'#208469');sprite('tree',x+r*.6,y-41,r*.69,'#2d9260')}",
    "sprite('lighthouse',677,142,183,'#ea4a47')",
    "sprite('lighthouse',95,397,157,'#ff7855')",
    "sprite('chest',715,458,103,'#cc5e39')",
    "for(let j=0;j<11;j++){circle(303+27*j,299-56*sin(j*.37),5,'#a6fcff')}",
    "sprite('boat',241,324,134,'#f94b46',.89)",
    "sprite('key',612,325,67,'#ffce3b',.86)",
    "sprite('fish',443,437,64,'#ff753a',2.13)",
    "sprite('fish',406,465,42,'#ffe538',1.94)",
    "sprite('fish',852,246,50,'#bf8dfe',-.31)",
  ].join(';'))}
  const reef=${JSON.stringify([
    "backdrop('reef')",
    "for(let n=0;n<13;n++){sprite('coral',20+85*n,506+26*sin(n*1.35),131+47*sin(n*2.1),n%2?'#ff6d79':'#bf78f1',.12*cos(n))}",
    "sprite('chest',711,408,138,'#ce5e39',-.07)",
    "for(let i=0;i<8;i++){circle(512,242,65-i*6,'rgba(255,205,72,0.048)')}",
    "sprite('key',512,242,75,'#ffd951',.75)",
    "sprite('diver',224,230,130,'#ffa32e',.44)",
    "for(let n=0;n<6;n++){sprite('fish',656+52*n,146+30*sin(n*1.71),58+8*cos(n),n%2?'#ff8d3f':'#f2c943',-1.52+.21*cos(n))}",
    "for(let n=0;n<7;n++){circle(274+11*sin(n*.77)+4*cos(n*3.2),38+19*n,2.4+n*.41+cos(n*3.71)*1.47,'#9ce5ff')}",
  ].join(';'))}
  const harbor=${JSON.stringify([
    "backdrop('aurora')","camera(4.21,3.75,8,0,1.24,0,37)",
    "surface('water',0,-.15,0,320,.3,320,'#08729e')",
    "for(let i=0;i<12;i++){model('rock',-13+2*i,.29,-6-2*sin(i*2),2.1+1.5*sin(i),'#446386',i)}",
    "model('boat',-.16,.93,1.39,2.72,'#ed4846',4.53)",
    "model('boat',-.44,.55,-3.86,1.52,'#fab84a',4.18)",
    "cylinder(-3.1,.05,-.45,1.53,.71,'#546889')",
    "cylinder(-3.1,.43,-.45,1.48,.14,'#82bd74')",
    "model('lighthouse',-3.1,1.97,-.45,2.94,'#e85458',3.5)",
    "model('tree',-4,1.1,0,1.2,'#15998a')",
    "model('tree',-2.11,1.35,-1.18,1.7,'#3ab777')",
    "model('tree',-2.19,1.05,-.58,1.1,'#129380')",
    "for(let j=0;j<14;j++){surface('wood',2.89,.33,2.8-.37*j,1.92,.19,.35,'#cc8451')}",
    "for(let n=0;n<4;n++){cylinder(1.99,.36,2.89-1.67*n,.116,1.03,'#634536');model('lantern',1.99,1.175,2.89-1.67*n,.60,'#227480',3.52)}",
    "model('chest',3.16,.86,.28,1.2,'#b65731',3.54)",
    "model('diver',2.66,1.12,2.25,1.39,'#ffaa3f',2.82)",
    "model('crate',2.63,.91,-1.57,.97,'#d68040',.32)",
    "model('sprout',2.63,1.77,-1.57,.74,'#61c445',.55)",
  ].join(';'))}
`},bundle:true,platform:'browser',format:'iife',write:false,define:{'import.meta.env':'{"MODE":"portable","SSR":false}'}})

const browser=await chromium.launch(native?hardwareLaunch:{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
try{
  const errors=[]
  const page=await browser.newPage({viewport:{width:1360,height:935}})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('**/*',route=>route.abort())
  await page.setContent(`<!doctype html><style>
    *{box-sizing:border-box;margin:0}body{color:#eaf1fa;font:18px/1.3 Arial,sans-serif;background:#0c1221}
    section{padding:34px 42px 42px;max-width:1360px;margin:auto}
    h1{font-size:31px;letter-spacing:-1px;margin-bottom:23px}
    h1 span{font-weight:400;letter-spacing:0;color:#9faeca;float:right;font-size:18px;padding-top:10px}
    h1 em{color:#bcf154;font-style:normal}
    main{display:grid;grid-template-columns:repeat(4,1fr);gap:15px}
    article{border-radius:18px;height:231px;background:radial-gradient(ellipse at 33% 60%,#33435f,#182236 70%);position:relative;border:1px solid #2a344a}
    header{display:flex;align-items:center;justify-content:space-between;margin:16px 20px}
    code{color:#acb8cf;font:13px monospace;display:flex;align-items:center;gap:7px}
    code:before{content:'';display:block;width:10px;height:10px;border-radius:50%;background:var(--tint)}
    article canvas{display:block;position:absolute;width:180px;height:180px;left:5px;top:39px}
    article canvas:nth-of-type(2){left:194px;top:53px;width:92px;height:92px}
    article canvas:nth-of-type(3){left:216px;top:151px;width:48px;height:48px}
    footer{display:grid;grid-template-columns:repeat(2,1fr);padding:25px;gap:18px}
    footer canvas{width:100%;border-radius:18px}
    body>canvas{width:960px;height:540px}
  </style><section><h1><em>Jotcade</em> &ensp;Expedition <span>Creative &ensp;/&ensp; 3D model &nbsp;·&nbsp; 2D sprite &nbsp;·&nbsp; 32 px stamp</span></h1><main></main></section><footer></footer>`)
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const result=await page.evaluate(()=>window.collection())
  if(native)console.log(await (await page.evaluateHandle(()=>window.previewGPU)).evaluate(physicalGPU))
  assert.deepEqual(result,{sprites:12,models:12,stamps:12})
  await page.locator('section').screenshot({path:path+'/collection.png'})
  const shots=await page.evaluate(()=>window.shots())
  await page.locator('footer').screenshot({path:path+'/scenes.png'})
  assert.deepEqual(errors,[])
  console.log({path,...result,shots})
}finally{await browser.close()}
