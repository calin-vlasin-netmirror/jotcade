// AI pictures carry a machine-readable mark inside the file, so it stays with
// a copy (EU AI Act, article 50(2)). The value is the IPTC term for media made
// by a trained model, which image tools and search engines already read.
const xmp=Buffer.from('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'+
  '<rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" '+
  'Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"/>'+
  '</rdf:RDF></x:xmpmeta>')

function chunk(name:string,data:Buffer){
  const head=Buffer.alloc(8)
  head.write(name,'latin1')
  head.writeUInt32LE(data.length,4)
  return Buffer.concat([head,data,Buffer.alloc(data.length%2)])
}
/** The same WebP picture with the mark. Anything else comes back unchanged. */
export function markAi(input:ArrayBuffer):ArrayBuffer{
  const file=Buffer.from(input)
  if(file.length<30||file.toString('latin1',0,4)!=='RIFF'||file.toString('latin1',8,12)!=='WEBP')return input
  const parts:{name:string;data:Buffer}[]=[]
  let at=12
  while(at+8<=file.length){
    const size=file.readUInt32LE(at+4)
    if(at+8+size>file.length)return input
    parts.push({name:file.toString('latin1',at,at+4),data:file.subarray(at+8,at+8+size)})
    at+=8+size+size%2
  }
  if(at!==file.length)return input
  // A signed provenance record would break if anything were added to the file.
  if(parts.some(p=>p.name==='XMP '||p.name==='C2PA'))return input
  const first=parts[0]
  let head:Buffer
  if(first.name==='VP8X'&&first.data.length>=10){
    head=Buffer.from(first.data)
    parts.shift()
  }else{
    let w:number,h:number,alpha=false
    if(first.name==='VP8L'&&first.data[0]===0x2f){
      const bits=first.data.readUInt32LE(1)
      w=bits&16383
      h=(bits>>>14)&16383
      alpha=!!(bits>>>28&1)
    }else if(first.name==='VP8 '&&first.data.length>=10){
      w=(first.data.readUInt16LE(6)&16383)-1
      h=(first.data.readUInt16LE(8)&16383)-1
    }else return input
    head=Buffer.alloc(10)
    head[0]=alpha?16:0
    head.writeUIntLE(w,4,3)
    head.writeUIntLE(h,7,3)
  }
  head[0]|=4
  const body=Buffer.concat([Buffer.from('WEBP'),chunk('VP8X',head),...parts.map(p=>chunk(p.name,p.data)),chunk('XMP ',xmp)])
  const riff=Buffer.alloc(8)
  riff.write('RIFF')
  riff.writeUInt32LE(body.length,4)
  const out=Buffer.concat([riff,body])
  return out.buffer.slice(out.byteOffset,out.byteOffset+out.length) as ArrayBuffer
}
