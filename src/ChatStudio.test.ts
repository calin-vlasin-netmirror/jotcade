import {beforeEach,expect,test,vi} from 'vitest'

// The smallest hook runtime that can run one component without a DOM. Child
// elements stay unrendered, so a test can call the props they receive.
const runtime=vi.hoisted(()=>{
  type Slot={value?:any;set?:any;deps?:any[];cleanup?:any;run?:any}
  let slots:Slot[]=[],at=0,dirty=false,effects:Slot[]=[]
  const next=()=>slots[at++]??={}
  const changed=(a?:any[],b?:any[])=>!a||!b||a.length!==b.length||a.some((value,i)=>!Object.is(value,b[i]))
  const hooks={
    useState(init:any){
      const slot=next()
      if(!slot.set){
        slot.value=typeof init==='function'?init():init
        slot.set=(value:any)=>{
          const updated=typeof value==='function'?value(slot.value):value
          if(!Object.is(updated,slot.value)){slot.value=updated;dirty=true}
        }
      }
      return [slot.value,slot.set]
    },
    useRef(value:any){return next().value??={current:value}},
    useMemo(run:any,deps?:any[]){const slot=next();if(changed(slot.deps,deps)){slot.value=run();slot.deps=deps}return slot.value},
    useCallback(run:any,deps?:any[]){return hooks.useMemo(()=>run,deps)},
    useEffect(run:any,deps?:any[]){const slot=next();if(changed(slot.deps,deps)){slot.deps=deps;slot.run=run;effects.push(slot)}},
    useLayoutEffect(run:any,deps?:any[]){hooks.useEffect(run,deps)},
    useId(){return 'id'+at++},
    useSyncExternalStore(_:any,read:any){return read()},
  }
  const search=(node:any,match:(e:any)=>boolean):any[]=>Array.isArray(node)?node.flatMap(n=>search(n,match)):
    !node||typeof node!=='object'||!node.props?[]:
      [...(match(node)?[node]:[]),...Object.values(node.props).flatMap(value=>search(value,match))]
  function mount(component:any,props:any){
    slots=[];effects=[]
    let tree:any
    const render=()=>{
      for(let n=0;n<60;n++){
        at=0;dirty=false;tree=component(props)
        for(const slot of effects.splice(0)){slot.cleanup?.();slot.cleanup=slot.run()}
        if(!dirty)return
      }
      throw Error('Render loop')
    }
    const settle=async()=>{for(let n=0;n<12;n++){await new Promise(done=>setTimeout(done,4));render()}}
    render()
    return {settle,find:(match:(e:any)=>boolean)=>search(tree,match)}
  }
  return {hooks,mount}
})
vi.mock('react',async original=>({...await original<object>(),...runtime.hooks}))
import {ChatStudio} from './ChatStudio'
import {EnvironmentStudio} from './EnvironmentStudio'
import {creativeWorld} from './creative/project'
import {rally} from './creative/free/examples'

const config=creativeWorld(rally)
const game={id:'11111111-1111-4111-8111-111111111111',version:1,title:config.title,description:config.description,prompt:'',config}
const reset='Environment [3D world]: Reset environment to default.'
const typed='Add a boss with three phases that drops a key after the last lap'
let sent:string[]=[],failing=false
beforeEach(()=>{
  sent=[]
  let messages:object[]=[]
  const storage=()=>{
    const map=new Map<string,string>()
    return {getItem:(key:string)=>map.get(key)??null,setItem:(k:string,v:string)=>map.set(k,v),removeItem:(k:string)=>map.delete(k)}
  }
  const events={addEventListener(){},removeEventListener(){}}
  vi.stubEnv('MODE','staging')
  vi.stubGlobal('location',{hash:'',search:'',pathname:'/studio/'+game.id,origin:'https://studio.invalid',href:'https://studio.invalid/'})
  vi.stubGlobal('sessionStorage',storage());vi.stubGlobal('localStorage',storage())
  vi.stubGlobal('matchMedia',()=>({matches:false,...events}))
  vi.stubGlobal('window',Object.assign(Object.create(globalThis),events,{history:{replaceState(){}}}))
  vi.stubGlobal('document',{hidden:false,activeElement:null,getElementById:()=>null,querySelector:()=>null,...events})
  vi.stubGlobal('requestAnimationFrame',(run:()=>void)=>setTimeout(run,0))
  vi.stubGlobal('fetch',async(path:string,init:RequestInit={})=>{
    const balance={enabled:true,unlimited:true,remaining:50,personalRemaining:50}
    if(!init.body)return Response.json(path.includes('studio-chat')?{messages,cursor:messages.length}:balance)
    if(path!=='/api/preview')return Response.json({error:'Unexpected request'},{status:409})
    const {prompt}=JSON.parse(String(init.body))
    sent.push(prompt)
    if(failing)return Response.json({error:'Try again later.'},{status:503})
    messages=[{role:'user',action:'build',version:1,text:prompt},{role:'assistant',action:'build',version:1,text:'Done'}]
    return Response.json({messages,cursor:2,...balance,local:true,version:1,config})
  })
})
const label=(name:string)=>(e:any)=>e.props['aria-label']===name
const words=(node:any):string=>typeof node==='string'?node:Array.isArray(node)?node.map(words).join(''):node?.props?words(node.props.children):''

async function generate(message:string,request:string){
  const app=runtime.mount(ChatStudio,{owner:'alba',game,save:async()=>false,followBuild(){}})
  await app.settle()
  app.find(label('Message Jotcade AI'))[0].props.onChange({target:{value:message}})
  await app.settle()
  app.find(label('Tools'))[0].props.onClick();await app.settle()
  app.find(label('Environment'))[0].props.onClick();await app.settle()
  app.find(e=>e.type===EnvironmentStudio)[0].props.generate(request)
  await app.settle()
  expect(sent).toEqual([request])
  // A finished preview covers the composer until the creator decides.
  if(!failing){app.find(e=>e.type==='button'&&/^(?:Discard|Keep current)/.test(words(e).trim()))[0].props.onClick();await app.settle()}
  return {app,restore:app.find(label('Restore previous prompt'))}
}

test.each([['a finished environment',false],['a failed environment',true]])('an unsent message can be restored after %s',async(_,fails)=>{
  failing=fails
  const {app,restore}=await generate(typed,reset)
  expect(app.find(label('Message Jotcade AI'))[0].props.value).not.toBe(typed)
  expect(restore).toHaveLength(1)
  restore[0].props.onClick();await app.settle()
  expect(app.find(label('Message Jotcade AI'))[0].props.value).toBe(typed)
})
test('a message already used as the environment description is not offered again',async()=>{
  failing=false
  const {restore}=await generate('Golden dusk over the harbour','Environment [3D world]: Golden dusk over the harbour')
  expect(restore).toHaveLength(0)
})
