export type WorldSpec={seed:number; amplitude:number; biome:'alpine'|'desert'|'islands'}
export const propKinds=['pine','stone','palm','cactus'] as const
export type WorldTile={key:string;spec:WorldSpec;col:number;row:number;heights:Float32Array;
  props:{x:number;y:number;z:number;kind:typeof propKinds[number];size:number;yaw:number}[]}
export function worldSpec(seed:unknown,amplitude:unknown,biome:unknown):WorldSpec{
  if(typeof seed!=='number'||!Number.isInteger(seed)||seed<0||seed>2147483647||
    typeof amplitude!=='number'||!Number.isFinite(amplitude)||amplitude<0||amplitude>60||
    biome!=='alpine'&&biome!=='desert'&&biome!=='islands')
    throw Error("Use a fixed integer world seed (0–2147483647), amplitude 0–60 and 'alpine', 'desert' or 'islands'")
  return {seed,amplitude,biome}
}
function hash(seed:number,x:number,z:number){
  let h=seed^Math.imul(x,0x27d4eb2d)^Math.imul(z,0x165667b1)
  h=Math.imul(h^(h>>>16),0x7feb352d)
  h=Math.imul(h^(h>>>15),0x846ca68b)
  return ((h^(h>>>16))>>>0)/4294967296
}
function noise(s:number,x:number,z:number){
  const i=Math.floor(x),j=Math.floor(z)
  x-=i;z-=j;x=x*x*(3-2*x);z=z*z*(3-2*z)
  return (1-z)*((1-x)*hash(s,i,j)+x*hash(s,i+1,j))+z*((1-x)*hash(s,i,j+1)+x*hash(s,i+1,j+1))
}
// The simulation and mesh use the same quantized global grid, including across negative tile boundaries.
function sample({seed:s,amplitude:a,biome}:WorldSpec,x:number,z:number){
  const n=noise(s+11,x/103,z/103),m=noise(s+23,x/42,z/42),f=noise(s+39,x/16,z/16)
  const value=biome==='desert'?0.4*n+0.4*(0.5+0.5*Math.cos(x/7+z/15+3*m))+0.2*f:
    biome==='islands'?1.7*(0.64*n+0.28*m+0.08*f)-0.7:
    0.52*n+0.36*(1-Math.abs(2*m-1))+0.12*f
  return Math.round(value*a*128)/128 || 0 // canonicalize negative zero before integer transport
}
export function worldHeight(spec:WorldSpec,x:number,z:number){
  const i=Math.floor(x/2)*2,j=Math.floor(z/2)*2,u=(x-i)/2,v=(z-j)/2
  const right=sample(spec,i+2,j),back=sample(spec,i,j+2)
  if(u+v<=1)return u*right+v*back+(1-u-v)*sample(spec,i,j)
  return (1-v)*right+(1-u)*back+(u+v-1)*sample(spec,i+2,j+2)
}
export function gridHeights(spec:WorldSpec,col:number,row:number){
  const heights=new Float32Array(1089)
  for(let j=0;j<=32;j++)for(let i=0;i<=32;i++)heights[j*33+i]=sample(spec,col*64+i*2,row*64+j*2)
  return heights
}
export function getTile(spec:WorldSpec,col:number,row:number):WorldTile{
  return decorateTile(spec,col,row,gridHeights(spec,col,row))
}
export function decorateTile(spec:WorldSpec,col:number,row:number,heights:Float32Array):WorldTile{
  const props:WorldTile['props']=[]
  const {biome,seed}=spec
  for(let k=0;k<36;k++){
    const r=(b:number)=>hash(seed+131+k*5+b,col,row)
    if(r(0)<(biome==='desert'?0.65:0.19))continue
    const x=col*64+(k%6+0.1+0.8*r(1))*64/6,z=row*64+(Math.floor(k/6)+0.1+0.8*r(2))*64/6
    const gx=(x-col*64)/2,gz=(z-row*64)/2,i=Math.floor(gx),j=Math.floor(gz),u=gx-i,v=gz-j,h=j*33+i
    const y=u+v<=1?u*heights[h+1]+v*heights[h+33]+(1-u-v)*heights[h]:
      (1-v)*heights[h+1]+(1-u)*heights[h+33]+(u+v-1)*heights[h+34]
    if(biome==='islands'&&y<0.2)continue
    const kind=r(3)<0.28?'stone':biome==='alpine'?'pine':biome==='desert'?'cactus':'palm'
    props.push({x,y,z,kind,size:0.7+0.9*r(4),yaw:r(3)*Math.PI*2})
  }
  return {spec,col,row,key:col+','+row,heights,props}
}
