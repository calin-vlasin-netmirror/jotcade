import {constraints,kinds,newId,newNode,sceneIssue,type SceneNode,type StudioScene} from './scene'

export type SceneRequest={scene:StudioScene,selected:string}
export type SceneCommand={op:'edit'|'add'|'light',kind:string,fields:{key:string,value:string}[]}
export const fieldNames=[...Object.keys(constraints),'name','color','texture','body','motion','sky','fog','sun','ambient']
const numeric=new Set([...Object.keys(constraints),'sun','ambient','fog'])
const lights=['sun','ambient','sky','fog']
export function editScene(input:SceneRequest,reply:unknown) {
  const {scene,selected}=input
  const {commands}=(reply??{}) as {commands:SceneCommand[]}
  if(!Array.isArray(commands)||commands.length<1||commands.length>6)throw Error('Ask for one object or change at a time.')
  const next={...scene,nodes:scene.nodes.slice()}
  let focus=selected
  const selectedNode=scene.nodes.find(o=>o.id===selected)
  for(const cmd of commands){
    if(!cmd||!['edit','add','light'].includes(cmd.op)||!Array.isArray(cmd.fields)||cmd.fields.length>24)throw Error('Invalid scene edit.')
    const change:Record<string,string|number>={}
    for(const field of cmd.fields){
      if(!field||typeof field.value!=='string'||typeof field.key!=='string'||!fieldNames.includes(field.key)||
        field.value.length>42||!field.value.trim()||Object.hasOwn(change,field.key)||
        lights.includes(field.key)!==(cmd.op==='light'))throw Error('Check the proposed properties.')
      change[field.key]=numeric.has(field.key)?Number(field.value):field.value
    }
    if(cmd.op==='light')Object.assign(next,change)
    if(cmd.op==='edit'){
      const at=next.nodes.findIndex(n=>n.id===selected)
      if(at<0)throw Error('Select an object to edit.')
      next.nodes[at]={...next.nodes[at],...change}
    }
    if(cmd.op==='add'){
      if(!kinds.includes(cmd.kind as SceneNode['kind'])||cmd.kind==='model')throw Error('Choose an object from the Add menu.')
      const node=newNode(cmd.kind as SceneNode['kind'],newId(next.nodes))
      if(selectedNode)node.parent=selectedNode.id
      if(!focus)focus=node.id
      next.nodes.push({...node,...change})
    }
  }
  const issue=sceneIssue(next)
  if(issue)throw Error(issue)
  if(JSON.stringify(next)===JSON.stringify(scene))throw Error('No properties changed. Try a specific color, size or motion.')
  return {scene:next,focus}
}
