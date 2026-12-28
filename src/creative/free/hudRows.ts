import {height,width} from './api'

export type HUDLabel={x:number;y:number;size:number;limit:number;backed:boolean
  /** A line that had to leave its own place brings a dark strip with it. */
  plate?:{left:number;top:number;width:number;height:number}}
export type HUDBox={left:number;right:number;center:number;half:number}
export type Readout={
  left:number;right:number;originalY:number;font:number;text:string
  panel?:HUDBox;label?:HUDLabel;metrics:TextMetrics
}

const crosses=(a:Readout,b:Pick<HUDBox,'left'|'right'>)=>a.left<b.right+4&&b.left<a.right+4
const size=(a:Readout)=>a.label?.size??a.font
const center=(a:Readout)=>a.label?.y??a.originalY
const topOf=(a:Readout)=>center(a)-(a.metrics.actualBoundingBoxAscent??size(a)/2)
const bottomOf=(a:Readout)=>center(a)+(a.metrics.actualBoundingBoxDescent??size(a)/2)

type Row={items:Readout[];half:number;goal:number}

// Fit a short stack in reading order. For each possible baseline remember
// only the cheapest compatible prefix, so work is linear in rows × pixels.
// Commit atomically. If it cannot fit near the edge, leave the art alone.
function stack(rows:Row[],fixed:HUDBox[],top:boolean){
  const start=top?0:height-136
  const costs:number[][]=[],parents:number[][]=[]
  let last=-1
  for(const [index,row] of rows.entries()){
    const prior=rows[index-1],values:number[]=[],from:number[]=[]
    let best=-1
    last=-1
    for(let i=0;i<=136;i++){
      const y=start+i
      if(prior){
        const k=i-Math.ceil(prior.half+row.half+4)
        if(k>=0&&costs[index-1][k]<Infinity&&(best<0||costs[index-1][k]<costs[index-1][best]))best=k
      }
      values[i]=Infinity
      if(prior&&best<0||y<5+row.half||y>height-5-row.half||Math.abs(y-row.items[0].originalY)>40)continue
      if(fixed.some(block=>Math.abs(y-block.center)<row.half+block.half+4&&row.items.some(a=>crosses(a,block))))continue
      from[i]=best
      values[i]=(prior?costs[index-1][best]:0)+(y-row.goal)**2
      if(last<0||values[i]<values[last])last=i
    }
    if(last<0)return
    costs.push(values);parents.push(from)
  }
  for(let i=rows.length-1;i>=0;i--){
    for(const item of rows[i].items){
      const label=item.label!
      label.y=start+last
      if(item.panel)label.backed=Math.abs(label.y-item.panel.center)+label.size/2<=item.panel.half
    }
    last=parents[i][last]
  }
}

function settle(edge:Readout[],boxes:HUDBox[],top:boolean){
  if(edge.length<2||edge.length>10)return
  const crowded=new Set<Readout>()
  for(let i=0;i<edge.length;i++)for(let j=0;j<i;j++){
    const a=edge[i],b=edge[j]
    if(!crosses(a,b)||topOf(a)>=bottomOf(b)+1||topOf(b)>=bottomOf(a)+1)continue
    // Authors commonly draw the same string twice with a tiny offset.
    if(a.text===b.text&&Math.abs(a.left-b.left)<=5&&Math.abs(a.originalY-b.originalY)<=5)return
    crowded.add(a);crowded.add(b)
  }
  if(!crowded.size)return

  // A small panel might be a button. Keep its authored anchors. Undo only
  // the optional mobile enlargement if a stack would no longer fit there.
  const banners=new Set<HUDBox>()
  for(const {panel} of crowded){
    if(!panel||banners.has(panel))continue
    const peers=edge.filter(a=>a.panel===panel)
    if(peers.length<2)continue
    const span=panel.right-panel.left
    if(span>=width*.58&&peers.some(a=>a.right-a.left>span*.55)){
      banners.add(panel)
    }else{
      for(const item of peers)if(item.label)item.label.size=item.font
    }
  }
  // Only a colliding, shared status strip can release labels from its
  // backing. Independent panels, controls and adjacent world labels stay put.
  const eligible=edge.filter(a=>a.label&&(!a.panel||banners.has(a.panel)))
  const moving=eligible.filter(a=>crowded.has(a))
  if(!moving.length)return
  // Include only nearby rows affected by this stack, including the other
  // half of an aligned counter pair. Separate columns need not move.
  for(const item of moving){
    for(const next of eligible){
      if(moving.includes(next))continue
      const distance=Math.abs(item.originalY-next.originalY)
      if(!distance||distance<=50&&crosses(item,next))moving.push(next)
    }
  }
  const fixed=boxes.filter(b=>!banners.has(b))
  for(const item of edge)if(!moving.includes(item))fixed.push({...item,center:center(item),half:size(item)/2})
  const rows:Row[]=[]
  for(const item of moving.sort((a,b)=>a.originalY-b.originalY)){
    const same=rows.find(row=>row.items[0].originalY===item.originalY&&row.items.every(other=>!crosses(item,other)))
    if(same){
      same.items.push(item)
      same.half=Math.max(same.half,size(item)/2)
    }else rows.push({items:[item],half:size(item)/2,goal:item.originalY})
  }
  // Keep the widest line on its banner and balance the readouts above
  // and below. The outer lines get the standard keyline if they leave it.
  for(const panel of banners){
    const onPanel=rows.filter(row=>row.items.some(a=>a.panel===panel))
    const main=onPanel.find(row=>row.items.some(a=>a.right-a.left>(panel.right-panel.left)*.55))
    if(!main)continue
    for(const row of onPanel){
      const side=Math.sign(onPanel.indexOf(row)-onPanel.indexOf(main))
      row.goal=panel.center+side*(panel.half+row.half+1)
    }
  }
  if(rows.length<=5)stack(rows,fixed,top)
}

export function settleReadouts(readouts:Readout[],boxes:HUDBox[]){
  if(readouts.length<2||readouts.length>20)return
  settle(readouts.filter(a=>a.originalY<height/2),boxes,true)
  settle(readouts.filter(a=>a.originalY>=height/2),boxes,false)
}
