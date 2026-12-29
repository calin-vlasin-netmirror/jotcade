// node scripts/models/gallery.mjs
// Redraws src/models3d/sheet.webp, the pictures of the model gallery, after a change of the library.
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import sharp from 'sharp'

const list=JSON.parse(readFileSync('src/models3d/list.json','utf8')),groups=[...new Set(Object.values(list).map(m=>m.group))]
const ids=groups.flatMap(g=>Object.keys(list).filter(id=>list[id].group===g)),folder=mkdtempSync(join(tmpdir(),'jotcade-gallery-')),big=join(folder,'sheet.png')
try{
  execFileSync(process.execPath,['scripts/models/sheet.mjs',big,'--cell=192','--columns=12','--ids='+ids.join()],{stdio:'inherit'})
  const {width}=await sharp(big).metadata()
  await sharp(big).resize(width/2).webp({quality:80}).toFile('src/models3d/sheet.webp')
}finally{rmSync(folder,{recursive:true,force:true})}
console.log(ids.length+' models in '+Math.ceil(ids.length/12)+' rows')
