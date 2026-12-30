// node scripts/models/cards.mjs
// Redraws the pictures of the three screens for a new game, after a change of
// the library or of the choices in src/newGame.ts.
import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build} from 'esbuild'
import sharp from 'sharp'

const {outputFiles:[code]}=await build({entryPoints:['src/newGame.ts'],bundle:true,write:false,format:'esm',platform:'node',loader:{'.json':'json'}})
const {cardPictures,wordPictures,pictureColumns}=await import('data:text/javascript;base64,'+Buffer.from(code.contents).toString('base64'))
const folder=mkdtempSync(join(tmpdir(),'jotcade-cards-'))
try{
  for(const [name,ids,size] of [['cards',cardPictures,288],['words',wordPictures,176]]){
    const big=join(folder,name+'.png')
    execFileSync(process.execPath,['scripts/models/sheet.mjs',big,'--clear','--cell='+size*2,'--columns='+pictureColumns,'--ids='+ids.join()],{stdio:'inherit'})
    await sharp(big).resize(size*pictureColumns).webp({quality:82}).toFile('src/new-game-'+name+'.webp')
  }
}finally{rmSync(folder,{recursive:true,force:true})}
