// Original pixel art for the three inline email illustrations. Build once with
// Node, so the Worker only includes the finished PNGs and never draws at send time.
import { crc32, deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

const W = 280, H = 74
const rgb = hex => Buffer.from(hex, 'hex')
const mix = (a, b, t) => Buffer.from(rgb(a).map((v,i) => Math.round(v*(1-t)+rgb(b)[i]*t))).toString('hex')
const number = value => { const b = Buffer.alloc(4); b.writeUInt32BE(value); return b }
function chunk(tag, bytes) {
  const data = Buffer.concat([Buffer.from(tag), bytes])
  return Buffer.concat([number(bytes.length), data, number(crc32(data))])
}
function png(rows) {
  const lines = rows.map(row => {
    const data = Buffer.alloc(1+6*W)
    row.forEach((color,x) => {
      rgb(color).copy(data, 1+x*6)
      rgb(color).copy(data, 4+x*6)
    })
    return data
  })
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([number(W*2),number(H*2),Buffer.from([8,2,0,0,0])])),
    chunk('IDAT',deflateSync(Buffer.concat(lines.flatMap(row => [row,row])),{level:9})),
    chunk('IEND',Buffer.alloc(0))
  ]).toString('base64')
}

function illustration(kind) {
  let seed = 3201
  const random = n => Math.floor((seed = (seed*16807)%2147483647)/2147483647*n)
  const pixels = Array.from({length:H}, () => Array(W).fill('16172a'))
  function rect(x,y,w,h,c) {
    for(let j=Math.max(0,y);j<Math.min(H,y+h);j++) {
      pixels[j].fill(c, Math.max(0,x), Math.max(0,Math.min(W,x+w)))
    }
  }
  const dot = (x,y,c) => rect(x,y,1,1,c)
  const stops = [[0,'191641'],[15,'3d2684'],[33,'8451bd'],[47,'e26d9b'],[55,'ffaf79'],[74,'ffcf88']]
  for(let i=1;i<stops.length;i++){
    const [start,a] = stops[i-1], [end,b] = stops[i]
    for(let y=start;y<end;y++) rect(0,y,W,1,mix(a,b,(y-start)/(end-start)))
  }
  function shine(x,y,n,color) {
    rect(x-n,y,2*n+1,1,color)
    rect(x,y-n-1,1,2*n+3,color)
    if(n>=3)rect(x-1,y-1,3,3,color)
    dot(x,y,'ffffff')
  }
  for(let i=0;i<114;i++)dot(random(W),random(39),['b094fe','f6ceff','7d64c1'][random(3)])
  for(const [x,y] of [[19,15],[81,22],[224,12],[252,29],[67,9],[182,11]])shine(x,y,1,'fff9e5')
  for (const [x,y] of [[30,19],[194,23],[244,11]]) {
    for(let i=0;i<12;i++) rect(x+i*2,y-i,2,1,mix('faf3ff','5f459d',i/12))
  }
  // A low sun, stepped cloud banks and a four-plane skyline.
  for(let y=-14;y<=14;y++){
    const r=Math.round(Math.sqrt(204-y*y))
    if(![3,7,10].includes(y))rect(208-r,45+y,r*2,1,mix('fff3ae','ff8a6d',(y+14)/28))
  }
  function cloud(x,y,w,c,light) {
    for(let i=0;i<w;i++){
      const height = Math.max(1,Math.round(Math.sin(i/w*Math.PI)*6+Math.sin(i/w*Math.PI*5)*1.6))
      rect(x+i,y-height,1,height,c)
      if(height>2)dot(x+i,y-height,light)
    }
    rect(x-6,y,w+10,1,c)
    rect(x+2,y+2,Math.floor(w/2),1,c)
  }
  cloud(-11,33,50,'613d99','9060c7')
  cloud(42,41,43,'a151a3','e386b0')
  cloud(243,36,42,'77419e','bc67c3')
  cloud(210,46,37,'cd639e','f792ab')
  for (const [p,c,edge,glow] of [
    [0,'a45395','c66aa4','ffac84'],[1,'673984','9253af','ffc285'],
    [2,'362567','57328f','fb849f'],[3,'17182b','352560','7d66cc']
  ]){
    let x=-3
    while(x<W){
      const w=4+random(7)+p*3
      const side=Math.pow(Math.abs(x+w/2-140)/140,2)
      const top=Math.round(52+p*6-side*(11+p*3)-random(9))
      rect(x,top,w,H-top,c)
      rect(x,top,w,1,edge)
      if(random(3)===1)rect(x+1,top-2,Math.floor(w/2),3,c)
      if(p>0&&random(4)===0){
        rect(x+3,top-7,1,8,c)
        dot(x+3,top-7,'ff89bf')
      }
      for(let xx=x+2;xx<x+w-1;xx+=3){
        for(let y=top+3;y<Math.min(top+12,70-p*2);y+=4){
          if(!random(3))rect(xx,y,1,2,random(2)?glow:edge)
        }
      }
      x+=w
    }
  }
  rect(0,71,W,3,'17182b')
  const outline='221641'
  const palette={o:outline,w:'fffdf5',l:'dfedff',s:'aca8ed',v:'7966c1',h:'fafdc8',g:'c8ff46',
    m:'7adb47',b:'329b57',y:'ffde44',a:'ff9f27',r:'d45632'}
  function sprite(x,y,rows,flip=false){
    rows.forEach((row,dy)=>[...row].forEach((p,dx)=>{
      if(palette[p]) dot(x+(flip?-dx:dx),y+dy,palette[p])
    }))
  }
  const wing=[
    'ooooooo','owwwwwwoooo','owwwwwwwwwwooo','olllwwwwwwwwwwooo',
    '.ollllwwwwwwwwwwwo','..ovlllwwwwwwwwwwwo','...oooosllwwwwwwwww',
    '..owwwwllssllwwwwww','..olllllllsslllwwww','...ollllllllsllllww',
    '....ossssssssllslll','.....ooooosslllssll','.....owwwllssllllss',
    '.....olllllllssllss','......ossssssllssss','.......oovvvssssssv',
    '.........ooooovvvvo','..............oooo'
  ]
  for(const mirror of [false,true])sprite(mirror?174:105,23,wing,mirror)
  if(kind==='envelope'){
    rect(122,23,36,24,outline);rect(124,21,32,28,outline)
    rect(124,24,32,22,'7adb47');rect(125,23,30,22,'c8ff46')
    for(let i=0;i<16;i++) {
      const d=Math.floor(i*0.75)
      for(const x of [124+i,155-i]){
        rect(x,44-d,1,2,'7adb47');rect(x,43-d,1,1,'edff81')
        rect(x,24,1,d,'e9ff86');rect(x,24+d,1,3,outline)
      }
    }
    rect(126,23,28,1,'ffffcc')
    sprite(135,31,['..ooooo..','.owwwwwwo','owwwwwwwwo','owwoooowwo','owwoooowwo','owwoooowwo','owwwwwwwwo','.osssssso','..oooooo'])
  } else if(kind==='key'){
    rect(125,31,32,9,outline);rect(145,37,6,9,outline);rect(152,37,6,9,outline)
    rect(125,33,31,5,'ff9f27');rect(125,33,31,3,'ffde44');rect(125,33,31,1,'fff8aa')
    rect(147,36,2,8,'ffb52a');rect(154,36,2,8,'ffb52a')
    for(let r=12;r>0;r--){
      const color=r>10?outline:r>8?'fff7a4':r>6?'ffda3b':r>4?'ffac31':r>2?outline:'75459f'
      const side=Math.round(r*0.55)
      rect(130-r,34-side,2*r,2*side,color);rect(130-side,34-r,2*side,2*r,color)
      for(let j=side;j<r;j++)rect(130-j,34-(r+side-j),j*2,2*(r+side-j),color)
    }
    shine(123,26,2,'fff8c6')
  } else {
    for(let i=0;i<34;i++) {
      const half=i<5?4+i*2:i<18?15:Math.round(15*Math.sqrt(1-((i-17)/16)**2))
      for(let d=0;d<half;d++)for(const x of [139-d,140+d]){
        dot(x,18+i,d>half-3||i<2||i>31?outline:d>half-5||i<4?(x<140?'f1ffad':'7adb47'):x<140?'c8ff46':'a5ed39')
      }
    }
    for(let i=0;i<6;i++)rect(131+i,33+i,3,4,outline)
    for(let i=0;i<12;i++)rect(137+i,38-i,3,4,outline)
  }
  for(const [x,y,n,c] of [[99,20,3,'fff099'],[180,39,3,'fff89f'],[116,47,2,'ffdf94'],[156,14,2,'cfecff'],[170,50,1,'ffffff'],[127,14,1,'feccff']]){
    shine(x,y,n,c)
  }
  return png(pixels)
}

const images = Object.fromEntries(['envelope','key','shield'].map(k=>[k,illustration(k)]))
writeFileSync(new URL('../server/staging/mail-art.json',import.meta.url),JSON.stringify(images,null,2)+'\n')
