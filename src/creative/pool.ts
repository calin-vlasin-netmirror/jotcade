type Job={message:unknown;done:(answer:unknown)=>void;fail:(reason:Error)=>void}
type Player={worker:Worker;job?:Job;clock?:ReturnType<typeof setTimeout>}
/** Asks workers one question at a time, on several processor cores. Null as an answer stops them all. */
export function pool(make:()=>Worker,patience=90_000){
  const cores=typeof navigator==='undefined'?2:navigator.hardwareConcurrency||2,most=Math.max(1,Math.min(4,cores-1))
  const waiting:Job[]=[],team:Player[]=[]
  let over=false
  function stop(reason=new Error('stopped')){
    over=true
    for(const {worker,job,clock} of team){clearTimeout(clock);worker.terminate();job?.fail(reason)}
    for(const job of waiting.splice(0))job.fail(reason)
    team.length=0
  }
  function join(){
    const one:Player={worker:make()}
    one.worker.onmessage=({data})=>{
      const {job}=one
      clearTimeout(one.clock);one.job=undefined
      if(data===null){const reason=new Error('A test game stopped.');stop(reason);job?.fail(reason);return}
      job?.done(data);next()
    }
    one.worker.onerror=one.worker.onmessageerror=()=>stop(new Error('A test game stopped.'))
    team.push(one)
    return one
  }
  function next(){
    while(!over&&waiting.length){
      const player=team.find(one=>!one.job)??(team.length<most?join():undefined)
      if(!player)return
      const job=player.job=waiting.shift()!
      player.clock=setTimeout(()=>stop(new Error('A test game took too long.')),patience)
      player.worker.postMessage(job.message)
    }
  }
  return {stop:()=>stop(),
    ask:<T>(message:unknown)=>new Promise<T>((done,fail)=>{
      if(over){fail(new Error('stopped'));return}
      waiting.push({message,done:done as Job['done'],fail});next()
    })}
}
