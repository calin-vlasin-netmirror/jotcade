import type {Fields} from './language'

// In the same bit order as game.ts buttonsFor. Pointer actions never act as notes.
const keys=['left','right','up','down','a','b','c']
const presses=['pressLeft','pressRight','pressUp','pressDown','pressA','pressB','pressC']
const directions=15,actions=112

export function readPressSequence(source:unknown){
  if(typeof source!=='string'||source.length>192)throw Error('Use a short string for pressSequence')
  const names=source.trim().toLowerCase().split(/\s+/)
  if(!names[0]||names.length>32)throw Error('Use 1–32 notes in pressSequence')
  let mask=0
  const notes=names.map(name=>{
    const index=keys.indexOf(name)
    if(index<0)throw Error('Use left right up down a b c separated by spaces in pressSequence')
    const bit=1<<index
    mask|=bit
    return bit
  })
  const watch=(mask&directions?directions:0)|(mask&actions?actions:0)
  return {notes,mask,watch}
}

// No private cursor or per-run cache. The caller owns the index and the VM
// already derives all press edges from the previous input in its snapshot.
export function advanceSequence(index:unknown,pattern:ReturnType<typeof readPressSequence>,input:Fields){
  const {notes,watch}=pattern
  if(typeof index!=='number'||!Number.isInteger(index)||index<0||index>notes.length)
    throw Error('Use an integer index from 0 to the pressSequence length')
  if(index===notes.length)return index
  let edges=0
  for(let n=0;n<presses.length;n++)if(input[presses[n]])edges|=1<<n
  edges&=watch
  if(!edges)return index
  // A chord of two new notes cannot equal any one expected note.
  return edges===notes[index]?index+1:0
}
