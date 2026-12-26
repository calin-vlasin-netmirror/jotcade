// Run after a source illustration changes. The output is checked in so normal builds need no image tools.
import {copyFile,mkdir} from 'node:fs/promises'
import sharp from 'sharp'
const destination='src/featured'
await mkdir(destination,{recursive:true})
async function encode(source,name,width){
  const image=sharp(source)
  const result=await image.resize({width,withoutEnlargement:true}).webp({quality:86,effort:6}).toFile(destination+'/'+name+'.webp')
  console.log(name,result.width+'×'+result.height,result.size+' bytes')
}
await encode('src/arena/frostveil/art/cover.png','frostveil',960)
await copyFile(destination+'/frostveil.webp','public/brand/frostveil-hd.webp')
await encode('src/arena/frostveil/art/cover.png','frostveil-small',480)
for(const slug of ['rooftop-rush','petal-post','pearlbound','pulse-patrol']){
  await encode('public/brand/'+slug+'-hd.webp',slug,576)
}
