import type {ContestEntry} from './spec'

// Spreadsheets run cells that start with these characters as formulas.
const cell=(value:string|number)=>{
  const text=typeof value==='string'&&/^[\s]*[=+\-@\t\r]/.test(value)?"'"+value:String(value)
  return /[",\r\n;]/.test(text)?'"'+text.replaceAll('"','""')+'"':text
}
const date=(at:number|null)=>at===null?'':new Date(at).toISOString()
export function resultsCsv(entries:ContestEntry[],winners:number){
  let place=0
  const lines=entries.map(e=>{
    const ranked=!e.hidden&&e.score!==null
    if(ranked)place++
    return [ranked?place:'',ranked&&place<=winners?'yes':'',e.name,e.email,e.marketing?'yes':'no',e.score??'',date(e.at),e.plays,date(e.created),e.hidden?'yes':'',e.note]
      .map(cell).join(',')
  })
  // The mark helps Excel open Romanian letters correctly.
  return '\ufeff'+['Place,Winner,Name,Email,Agreed to news,Best score,Reached at (UTC),Rounds,Entered at (UTC),Hidden,Note',...lines].join('\r\n')+'\r\n'
}
