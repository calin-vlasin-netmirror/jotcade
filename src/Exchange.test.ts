import {isValidElement,type ReactNode} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {afterEach,beforeEach,expect,test,vi} from 'vitest'
import {Exchange} from './Exchange'
import {baseConfig} from './game/engine'
import type {Project} from './projects'

// A minimal hook runtime runs the real store component without a DOM. Child
// components render with the regular React hooks.
type Slot={value?:unknown;set?:(v:unknown)=>void;deps?:unknown[];stop?:void|(()=>void)}
const hooks=vi.hoisted(()=>({on:false,at:0,slots:[] as Slot[],effects:[] as (()=>void)[]}))
vi.mock('react',async original=>{
  const real=await original<typeof import('react')>()
  const slot=()=>hooks.slots[hooks.at++]??={}
  return {...real,
    useState(initial:unknown){
      if(!hooks.on)return real.useState(initial)
      const s=slot()
      if(!s.set){s.value=initial;s.set=v=>{s.value=typeof v==='function'?v(s.value):v}}
      return [s.value,s.set]
    },
    useRef(initial:unknown){return hooks.on?slot().value??={current:initial}:real.useRef(initial)},
    useEffect(run:()=>void|(()=>void),deps:unknown[]){
      if(!hooks.on)return real.useEffect(run,deps)
      const s=slot()
      if(s.deps?.every((v,i)=>Object.is(v,deps[i])))return
      s.deps=deps
      hooks.effects.push(()=>{s.stop?.();s.stop=run()})
    }}
})
const api=vi.hoisted(()=>vi.fn())
vi.mock('./projects',async original=>({...await original<object>(),api}))

type Props=Record<string,unknown>&{children?:ReactNode}
type Body=Record<string,unknown>
const offer=(id:string,more={})=>({id,kind:'template',slug:'fox',version:1,title:'Game '+id,creator:'fox',price:50,own:false,owned:false,claimed:false,rank:0,checkedIn:false,...more})
const empty={wallet:{coins:900,earned:0,paid:0},offers:[] as object[],sales:[] as object[],modules:[],cases:[],teams:[],receipts:[],shares:[],viewer:'lynx',next:null as string|null}
const project=(version:number,live:number)=>({id:'project-1',title:'Draft title',description:'',prompt:'',config:baseConfig,version,updated:1,plays:0,
  live:{visibility:'public',path:'/play/fox',version:live,number:1,compatibility:'x'}}) as Project
let requests:Body[]=[]
let answer:(body:Body)=>object|Promise<object>

beforeEach(()=>{
  vi.useFakeTimers()
  vi.stubGlobal('location',{search:'',origin:'https://jotcade.test',href:'https://jotcade.test/my-games'})
  requests=[]
  answer=()=>empty
  api.mockImplementation(async(_:string,body:Body)=>{requests.push(body);return answer(body)})
})
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals()})

async function store(games:Project[]=[]){
  Object.assign(hooks,{slots:[],effects:[]})
  let tree:ReactNode
  function render(){
    Object.assign(hooks,{on:true,at:0})
    try{tree=Exchange({games})}finally{hooks.on=false}
    for(const effect of hooks.effects.splice(0))effect()
  }
  async function settle(ms=0){
    render()
    for(let i=0;i<8;i++){await vi.advanceTimersByTimeAsync(i?0:ms);render()}
  }
  type Match=(props:Props,type:unknown)=>boolean
  function search(node:ReactNode,match:Match):Props[]{
    if(Array.isArray(node))return node.flatMap(n=>search(n,match))
    if(!isValidElement<Props>(node))return []
    return [...(match(node.props,node.type)?[node.props]:[]),...search(node.props.children,match)]
  }
  const find=(match:Match)=>search(tree,match)
  const call=(props:Props|undefined,event:string,value?:object)=>{
    expect(props?.disabled).toBeFalsy()
    ;(props![event] as (e?:object)=>void)(value&&{target:value})
    render()
  }
  const button=(label:string,at=0)=>find((p,type)=>type==='button'&&renderToStaticMarkup(p.children).startsWith(label)).at(at)
  await settle()
  call(find(p=>p['data-testid']==='market-open')[0],'onClick')
  await settle()
  return {settle,find,button,text:()=>renderToStaticMarkup(tree).replace(/<[^>]+>/g,' ').replace(/\s+/g,' '),
    click:async(label:string,at=0)=>{call(button(label,at),'onClick');await settle()},
    type:(value:string)=>call(find(p=>p.type==='search')[0],'onChange',{value}),
    choose:(value:string)=>call(find((p,type)=>type==='select').at(-1),'onChange',{value}),
    agree:()=>call(find(p=>p.type==='checkbox'&&!p.role)[0],'onChange',{checked:true})}
}

test('typing asks the server once after a pause and never drops a change made during a request',async()=>{
  const shop=await store()
  expect(requests).toMatchObject([{action:'browse',query:''}])
  expect(shop.text()).toContain('List a public game as an editable template')
  answer=body=>({...empty,offers:body.query==='lantern'?[offer('old',{title:'Lantern Keeper'})]:[]})
  for(const value of ['l','lan',' lantern ']){shop.type(value);await shop.settle(100)}
  expect(requests).toHaveLength(1)
  await shop.settle(300)
  expect(requests).toHaveLength(2)
  expect(requests[1]).toMatchObject({query:'lantern'})
  expect(shop.text()).toContain('Lantern Keeper')
  // The next answer is slow. The player keeps changing the search meanwhile.
  let reply=(_:object)=>{}
  answer=()=>new Promise<object>(done=>{reply=done})
  shop.type('fox');await shop.settle(300)
  shop.choose('maps');await shop.settle(900)
  expect(requests).toHaveLength(3)
  answer=()=>empty
  reply(empty);await shop.settle();await shop.settle(300)
  expect(requests).toHaveLength(4)
  expect(requests[3]).toMatchObject({query:'fox',kind:'maps'})
  expect(shop.text()).toContain('No matching listings.')
  // A failed search reports its error and does not repeat on its own.
  answer=()=>{throw Error('Store offline.')}
  shop.type('hare');await shop.settle(300);await shop.settle(3000)
  expect(requests).toHaveLength(5)
  expect(shop.text()).toContain('Store offline.')
})

test('Load more appends a page and a purchase there stays on screen',async()=>{
  let owned=false
  answer=body=>body.action!=='browse'?{ok:true}:body.cursor?{...empty,offers:[offer('last',{owned,copy:owned?'copy-1':undefined})]}:
    {...empty,offers:[offer('first')],next:'1000.last'}
  const shop=await store()
  expect(shop.text()).not.toContain('Game last')
  await shop.click('Load more')
  expect(requests.at(-1)).toMatchObject({cursor:'1000.last'})
  expect(shop.text()).toMatch(/Game first.*Game last/)
  expect(shop.button('Load more')).toBeUndefined()
  owned=true
  await shop.click('Buy for 50 coins',-1)
  expect(requests).toContainEqual({action:'buy',id:'last',price:50})
  expect(shop.text()).toMatch(/Game first.*Game last.*Open copy/)
  // A new search starts again from its first page.
  requests=[]
  shop.type('first');await shop.settle(300)
  expect(requests).toHaveLength(1)
  expect(requests[0].cursor).toBeUndefined()
})

test('owned templates offer a new copy, and only a refundable order shows the refund request',async()=>{
  answer=body=>body.action==='browse'?{...empty,offers:[offer('gone',{owned:true}),offer('trash',{owned:true,trashed:true})]}:{ok:true}
  const shop=await store()
  expect(shop.text()).not.toMatch(/Equip in game|Open copy|Request a refund/)
  expect(shop.text()).toContain('Your copy is in Trash. Restore it in My Games.')
  answer=()=>({...empty,offers:[offer('paid',{owned:true,price:0,refundable:true})]})
  await shop.click('Library');await shop.click('Browse')
  expect(shop.text()).toContain('Request a refund')
})

const sale=(more={})=>({id:'sale',project:'project-1',kind:'premium',version:1,title:'Demo',price:100,edition:2,active:1,slug:'fox',stripe:1,stripeReady:1,
  visitors:0,sales:0,gross:0,net:0,viewsB:0,salesB:0,repeatVisits:0,plays:0,shared:0,direct:0,...more})
test.each([['an active',{}],['a stopped',{active:0,slug:null}]])('%s premium edition is listed again from its own draft',async(_,state)=>{
  answer=body=>body.action==='browse'?{...empty,sales:[sale(state)]}:{ok:true}
  const shop=await store([project(5,1)])
  await shop.click('List')
  shop.choose('premium')
  expect(shop.text()).toContain('the saved edition from draft v2 while this game is public')
  expect(shop.text()).not.toContain('snapshot of your latest draft')
  shop.agree()
  await shop.click('List on staging')
  expect(requests).toContainEqual(expect.objectContaining({action:'list',kind:'premium',version:1,draftVersion:2}))
})

test('Earnings explains a listing that an update took off sale and prepares the current version',async()=>{
  answer=()=>({...empty,stripeEnabled:true,sales:[sale({kind:'pass',edition:null,slug:null,price:75})]})
  const shop=await store([project(2,2)])
  await shop.click('Earnings')
  expect(shop.text()).toContain('Not on sale This listing belongs to v1, which is not your current public version.')
  expect(shop.text()).not.toContain('Test checkout is available')
  expect(shop.button('Stop listing')).toBeDefined()
  const notice=shop.find(p=>typeof p.relist==='function')[0]
  ;(notice.relist as ()=>void)()
  await shop.settle()
  expect(shop.text()).toContain('Confirm the terms to list your current public version.')
  expect(shop.find(p=>p.type==='number')[0].value).toBe(75)
  // Nothing to prepare once the current version has its own listing.
  answer=()=>({...empty,sales:[sale({kind:'pass'}),sale({id:'old',kind:'pass',slug:null})]})
  await shop.click('Earnings')
  expect(shop.find(p=>'relist' in p).map(p=>typeof p.relist)).toEqual(['undefined','undefined'])
})
