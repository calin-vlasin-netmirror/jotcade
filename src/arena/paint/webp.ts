// Safari shows WebP pictures and cannot make them. This writes a small one by hand:
// lossless WebP with one predictor for the whole picture and no search for repeats.
// Colors are rounded to 64 steps first, which halves the size and does not show in a tile.
const rounded=(v:number)=>Math.min(252,(v+2)&~3)

/** Depth of every symbol in the best code, at most 15. */
function depths(counts:number[]){
  for(let least=1;;least*=2){
    const depth=counts.map(()=>0)
    const nodes=counts.flatMap((n,symbol)=>n?[{n:Math.max(n,least),symbols:[symbol]}]:[])
    while(nodes.length>1){
      nodes.sort((a,b)=>b.n-a.n)
      const a=nodes.pop()!,b=nodes.pop()!,symbols=[...a.symbols,...b.symbols]
      for(const symbol of symbols)depth[symbol]++
      nodes.push({n:a.n+b.n,symbols})
    }
    if(Math.max(...depth)<16)return depth
  }
}

/** `pixels` holds red, green, blue and alpha for each pixel. The picture comes out opaque. */
export function webpOf(pixels:ArrayLike<number>,width:number,height:number):Uint8Array{
  const bytes:number[]=[]
  let hold=0,held=0
  // The lowest bit goes first.
  const put=(value:number,bits:number)=>{
    for(let i=0;i<bits;i++){
      hold|=(value>>>i&1)<<held
      if(++held===8){bytes.push(hold);hold=held=0}
    }
  }
  const single=(symbol:number)=>{put(1,1);put(0,1);put(1,1);put(symbol,8)}
  /** Writes the code of one channel. Returns how to write a symbol with it. */
  const code=(counts:number[])=>{
    const used=counts.flatMap((n,symbol)=>n?[symbol]:[])
    if(used.length<2){single(used[0]??0);return ()=>{/* The only symbol takes no space. */}}
    const depth=depths(counts),codes:number[]=[],next:number[]=[]
    for(let bits=1,at=0;bits<16;bits++){next[bits]=at;at=at+depth.filter(d=>d===bits).length<<1}
    depth.forEach((bits,symbol)=>{if(bits){let turned=0;for(let i=0,c=next[bits]++;i<bits;i++)turned|=(c>>>i&1)<<bits-1-i;codes[symbol]=turned}})
    put(0,1)
    // Each depth from 0 to 15 is written in four bits. 16, 17 and 18 stand for repeats and are not used.
    put(15,4)
    for(const symbol of [17,18,0,1,2,3,4,5,16,6,7,8,9,10,11,12,13,14,15])put(symbol<16?4:0,3)
    put(0,1)
    for(const bits of depth)put((bits&1)<<3|(bits&2)<<1|(bits&4)>>1|bits>>3,4)
    return (symbol:number)=>put(codes[symbol],depth[symbol])
  }
  put(0x2f,8);put(width-1,14);put(height-1,14);put(0,4)
  // First red and blue lose their green part. Then each pixel is what its left or upper neighbor does not say.
  put(1,1);put(2,2)
  put(1,1);put(0,2);put(7,3)
  const across=Math.ceil(width/512)*Math.ceil(height/512)
  if(across!==1)throw Error('This picture is too large.')
  put(0,1);single(11);single(0);single(0);single(0);single(0)
  put(0,1)
  const plain=new Uint8Array(width*height*3)
  for(let i=0;i<width*height;i++){
    const green=rounded(pixels[i*4+1])
    plain[i*3]=green;plain[i*3+1]=rounded(pixels[i*4])-green;plain[i*3+2]=rounded(pixels[i*4+2])-green
  }
  const rest=new Uint8Array(plain.length),counts=[280,256,256].map(n=>Array<number>(n).fill(0))
  for(let y=0,i=0;y<height;y++)for(let x=0;x<width;x++,i+=3){
    const left=i-3,up=i-width*3,corner=up-3
    let from=y?up:left
    if(x&&y){
      let toLeft=0,toUp=0
      for(let c=0;c<3;c++){toLeft+=Math.abs(plain[up+c]-plain[corner+c]);toUp+=Math.abs(plain[left+c]-plain[corner+c])}
      if(toLeft<toUp)from=left
    }
    for(let c=0;c<3;c++){rest[i+c]=plain[i+c]-(x||y?plain[from+c]:0);counts[c][rest[i+c]]++}
  }
  put(0,1);put(0,1)
  const [green,red,blue]=counts.map(code)
  single(0);single(0)
  for(let i=0;i<rest.length;i+=3){green(rest[i]);red(rest[i+1]);blue(rest[i+2])}
  if(held)put(0,8-held)
  const size=bytes.length,file=new Uint8Array(20+size+size%2),view=new DataView(file.buffer)
  ;['RIFF','','WEBP','VP8L'].forEach((name,i)=>{for(let c=0;c<name.length;c++)file[i*4+c]=name.charCodeAt(c)})
  view.setUint32(4,file.length-8,true)
  view.setUint32(16,size,true)
  file.set(bytes,20)
  return file
}
