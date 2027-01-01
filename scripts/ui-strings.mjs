// Lists the English texts of the interface that have no Romanian yet.
// node scripts/ui-strings.mjs [--json] [--files=src/Home.tsx,...]
// node scripts/ui-strings.mjs --split puts what players see in ro.json and the
// rest in ro-studio.json, so a player never downloads the creator texts.
import {existsSync,readFileSync,readdirSync,statSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import ts from 'typescript'

const root='src'
// Owner console, developer tools and exported pages stay in English.
const skip=/\/(?:Admin|AdminAccess|AdminFinance|AdminReleases|AdminAlerts|ModelPreview|qaPlayer|portable|LaunchPoster|SpriteImporter)\.tsx$|\/(?:legal|studio3d|pocket|i18n|frostveil)\/|\.test\./
const only=process.argv.find(a=>a.startsWith('--files='))?.slice(8).split(',')
const files=[]
const walk=dir=>{for(const name of readdirSync(dir)){const path=join(dir,name).replaceAll('\\','/');if(statSync(path).isDirectory())walk(path);else if(/\.tsx$/.test(name)&&!skip.test('/'+path))files.push(path)}}
walk(root)
// Labels and messages that live outside the components.
const shared=['catalog','coins','releaseReview','projects','studioFlow','studioJourney','modelTiers','useProgress','useReviews','GameIssue','reviewTypes','studioOffers','gameDirector','models3d/labels','graphicsDirector','kits/index','kits/looks','kits/shared','campaigns/spec','campaigns/ready','campaigns/rules','market/shared','director/shared','progress','saves','discoveryBrowse','projectBrowse','creatorBrowse','library']
  .map(name=>'src/'+name+'.ts').filter(path=>existsSync(path))
const answers=readdirSync('server/staging').filter(name=>/\.ts$/.test(name)&&!/\.test\.|^(?:admin|ai|screening|alerts|backup|operations|email)\.ts$/.test(name)).map(name=>'server/staging/'+name)
const spoken=new Set(['aria-label','aria-description','aria-valuetext','placeholder','title','alt','label','hint','detail','description','note'])
export function collect(path){
  const file=ts.createSourceFile(path,readFileSync(path,'utf8'),ts.ScriptTarget.Latest,true,path.endsWith('x')?ts.ScriptKind.TSX:ts.ScriptKind.TS),found=new Map()
  const clean=text=>text.replace(/\s+/g,' ').trim()
  const add=(text,parts)=>{const t=clean(text);if(/[A-Za-z]{2}/.test(t.replaceAll('{}','')))found.set(t,parts??found.get(t))}
  const decode=s=>s.replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>')
  const sentence=t=>/^[A-Z“"][^{}<>]*$/.test(t)&&(/\s/.test(t)||/^[A-Z][a-z]{2,}$/.test(t))||/^ ?(?:[a-z’']+ )+[a-z’']+[.,]?$/.test(t)
  // "a "+x+" b" and \`a \${x} b\` become "a {} b".
  const template=node=>{
    if(ts.isStringLiteralLike(node))return node.text
    if(ts.isTemplateExpression(node))return node.head.text+node.templateSpans.map(s=>'{}'+s.literal.text).join('')
    if(ts.isParenthesizedExpression(node))return template(node.expression)
    if(ts.isBinaryExpression(node)&&node.operatorToken.kind===ts.SyntaxKind.PlusToken)return template(node.left)+template(node.right)
    return '{}'
  }
  const inClass=node=>{for(let n=node.parent;n;n=n.parent){if(ts.isJsxAttribute(n))return !spoken.has(n.name.getText(file))&&!/^(?:on|label|text|name|hint)/.test(n.name.getText(file));if(ts.isJsxElement(n)||ts.isFunctionLike(n))return false}return false}
  const server=path.startsWith('server/')
  const answer=node=>{for(let n=node.parent;n&&!ts.isStatement(n);n=n.parent)if(ts.isCallExpression(n)&&/^(?:fail|failure|error|problem|refuse|json)$/.test(n.expression.getText(file)))return true;return false}
  const visit=node=>{
    if(ts.isImportDeclaration(node)||ts.isTypeNode(node))return
    if(ts.isJsxElement(node)||ts.isJsxFragment(node)){
      // Text and values side by side are one sentence when nothing else is between them.
      const kids=node.children.filter(c=>!(ts.isJsxText(c)&&!c.text.trim()&&c.text.includes('\n'))&&!(ts.isJsxExpression(c)&&!c.expression))
      if(kids.length>1&&kids.some(ts.isJsxText)&&kids.every(c=>ts.isJsxText(c)||ts.isJsxExpression(c)&&!ts.isJsxElement(c.expression)&&!c.expression.getText(file).includes('<'))){
        add(kids.map(c=>ts.isJsxText(c)?decode(c.text):template(c.expression)).join(''),kids.filter(ts.isJsxText).map(c=>clean(decode(c.text))).filter(t=>/[A-Za-z]{2}/.test(t)))
        kids.forEach(c=>{if(!ts.isJsxText(c))visit(c)})
        return
      }
    }
    if(ts.isJsxText(node))add(decode(node.text))
    else if(ts.isBinaryExpression(node)&&node.operatorToken.kind===ts.SyntaxKind.PlusToken||ts.isTemplateExpression(node)){
      const t=template(node)
      if(/[A-Za-z]{2,}/.test(t.replaceAll('{}',''))&&/\s/.test(t)&&!inClass(node)&&(!server||answer(node))&&!/[<>=;]|https?:|--|^\/|^\{\}$/.test(t)){add(t);if(!ts.isTemplateExpression(node))node.forEachChild(c=>{if(!ts.isStringLiteralLike(c)&&!ts.isBinaryExpression(c))visit(c)});return}
    }else if(ts.isStringLiteralLike(node)&&!inClass(node)&&!ts.isPropertyAccessExpression(node.parent)&&!ts.isLiteralTypeNode(node.parent)){
      const attribute=ts.isJsxAttribute(node.parent)&&spoken.has(node.parent.name.getText(file))
      if((attribute||sentence(node.text))&&(!server||answer(node)))add(node.text)
    }
    node.forEachChild(visit)
  }
  visit(file)
  return found
}
const read=name=>existsSync('src/i18n/'+name+'.json')?JSON.parse(readFileSync('src/i18n/'+name+'.json','utf8')):{}
const words={...read('ro'),...read('ro-studio')}
const shape=text=>text.replace(/\d(?:[\d.,]*\d)?|#/g,'{}')
const known=new Set(Object.keys(words).map(shape))
const has=text=>known.has(shape(text))||/^[\W\d_]*$/.test(text.replaceAll('{}',''))
const all=new Map()
for(const path of only??[...files,...shared,...answers])for(const [text,parts] of collect(path))
  if(!has(text)&&!(parts?.length&&parts.every(has)))all.set(text,[...(all.get(text)??[]),path.replace('src/','')])
if(process.argv.includes('--json'))console.log(JSON.stringify([...all.keys()]))
else for(const [text,paths] of all)console.log(paths[0]+' | '+text)
if(process.argv.includes('--split')){
  const play=/\/(?:Home|GameLibrary|Player|Account|AuthFields|AuthAction|PlayerAccount|PersonalBar|Discovery|Reviews|Rating|Challenge|GameIssue|SocialPanel|Support|SizeChoice|CoinQuote|main|Hosted|EmbeddedGame|ui|AppVersion|PromoCard|GameArt|FamilyArcade|Discussion|Shell|Links|FormatStrip|CreativeGame|CreativePlayer|MissionIntro|TimeTrial|FreePlayer|ControlHelp|TouchControls|ShareResult|HighlightExport|WorldPlayer|DuoPlayer|CupPanel|VoiceChannel|Match|ArenaPlayer|Shop|OnlineTeams|QuestPanel|QuestChain|NpcChat|RunShop|MazeHud|catalog|coins|useProgress|useReviews|progress|saves|games|reviews|identity|providers|social|discover|player)\.tsx?$/
  // Short names a player sees that are built from data.
  // Facts about weapons, abilities and items, from src/arena/facts.ts.
  const facts=['#% critical hits','#% lifesteal','Ignores #% armor','Splash #','#% chance to stun','#% chance to slow','#% chance to poison','Stun #s','Slow #s','Poison #s','Haste #s',
    'Push #','Pull #','Heal #','Shield #','Heals #%','# damage per second','-#% speed','+#% speed','+#% attack speed','+#% spell power','+#% lifesteal','+#% critical chance','+# health','+# mana','+# attack','+# armor','+# speed','+# health per second']
  const shown=new Set([...facts,'Terms','Privacy','Staging','3D racing','3D MOBA · 5v5 · Online & solo','Play Frostveil','# games','# game','# coins','# coin','Small game','Medium game','Large game','Size of the game','Paintings in progress hold # coins for now.','{} Check My builds in Studio before trying again.',
    'Entering the arena…','Invite a friend to a private room. You can both play as guests.','Show password','Hide password','Tundra','Castle',...readFileSync('src/kits/names.ts','utf8').matchAll(/\['[a-z]+','([^']+)'\]/g)].map(name=>shape(Array.isArray(name)?name[1]:name)))
  for(const path of [...files,...shared,...answers])if(play.test(path))for(const [text,parts] of collect(path))for(const t of [text,...parts??[]])shown.add(shape(t))
  const out=[{},{}]
  for(const key of Object.keys(words).sort((a,b)=>a<b?-1:1))out[shown.has(shape(key))?0:1][key]=words[key]
  ;['ro','ro-studio'].forEach((name,i)=>writeFileSync('src/i18n/'+name+'.json',JSON.stringify(out[i],null,0).replace(/","(?=(?:[^"\\]|\\.)*":)/g,'",\n"')+'\n'))
  console.log(Object.keys(out[0]).length+' for players, '+Object.keys(out[1]).length+' for creators')
}
console.error(all.size+' texts without Romanian in '+(only??[...files,...shared,...answers]).length+' files')
