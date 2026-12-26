// Publishing strips the existing design.md field. Only the creator edits
// pinned text. AI patches may refresh the notes below it.
const heading='## Creator brief\n'
const divider='\n\n## Design notes\n'
export const briefLimit=2400
export const notesLimit=2000
export function readBrief(memory:string){
  const end=memory.indexOf(divider,heading.length)
  return memory.startsWith(heading)&&end>=heading.length?
    {brief:memory.slice(heading.length,end),notes:memory.slice(end+divider.length)}:
    {brief:'',notes:memory}
}
export function writeBrief(brief:string,notes:string){
  return brief.trim()?heading+brief.trim()+divider+notes:notes
}
export function mergeDesign(memory:string|undefined,generated:string){
  const previous=readBrief(memory??'')
  const notes=readBrief(generated).notes.trim()
  return writeBrief(previous.brief,notes||previous.notes)
}
