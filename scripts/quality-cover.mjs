import {chromium} from 'playwright'
import {pathToFileURL} from 'node:url'
const target='local-report/quality/showcase/'
const b=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
try{
  const p=await b.newPage({viewport:{width:1240,height:900},offline:true})
  await p.goto(pathToFileURL(target+'orbit.html').href)
  await p.getByRole('button',{name:'Play game'}).click()
  await p.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>4)
  await p.getByTestId('free-play').screenshot({path:target+'orbit.png'})
}finally{await b.close()}
