import type {CreativeProject} from '../../creative/types'
import type {Dial} from '../../creative/free/tuning'
import {changeAction,readAction,tuneKeys,type ActionSpec} from './index'

// Numbers of an action game that anyone can change without an AI request: with
// the Balance sliders, or with a short sentence in Chat.
type Key=typeof tuneKeys[number]|'health'|'waves'|'seconds'
const names:Record<Key,string>={damage:'Weapon damage',fireRate:'Fire rate',heroSpeed:'Player speed',health:'Player health',
  foeCount:'Number of enemies',foeSpeed:'Enemy speed',foeHealth:'Enemy health',bossHealth:'Boss health',waves:'Waves',seconds:'Time to survive'}
const read=(spec:ActionSpec,key:Key)=>key==='health'?spec.hero.hp:key==='waves'?spec.waves:key==='seconds'?spec.seconds:spec.tune[key]
const range=(key:Key):[number,number,string]=>key==='health'?[1,12,'']:key==='waves'?[2,12,'']:key==='seconds'?[45,240,'s']:[25,400,'%']
const offered=(spec:ActionSpec,key:Key)=>key==='bossHealth'?!!spec.boss:key==='seconds'?spec.goal==='survive':key!=='waves'||spec.goal!=='survive'
function write(spec:ActionSpec,key:Key,value:number):ActionSpec{
  if(key==='health')return {...spec,hero:{...spec.hero,hp:value}}
  if(key==='waves')return {...spec,waves:value}
  if(key==='seconds')return {...spec,seconds:value}
  return {...spec,tune:{...spec.tune,[key]:value}}
}
export function actionDials(project:CreativeProject):Dial[]|undefined{
  const spec=readAction(project)
  return spec&&(Object.keys(names) as Key[]).filter(key=>offered(spec,key)).map(key=>{
    const [min,max,unit]=range(key)
    return {key,label:names[key],value:read(spec,key),min,max,step:1,unit}
  })
}
export function applyActionDials(project:CreativeProject,edits:ReadonlyMap<string,number>):CreativeProject{
  const before=readAction(project)
  if(!before)throw Error('The available settings changed. Reopen the balance panel.')
  let spec=before
  for(const [name,value] of edits){
    const key=(Object.keys(names) as Key[]).find(id=>id===name&&offered(before,id))
    if(!key)throw Error('The available settings changed. Reopen the balance panel.')
    const [min,max]=range(key)
    if(!Number.isInteger(value)||value<min||value>max)throw Error(names[key]+' must be between '+min+' and '+max+' in steps of 1.')
    spec=write(spec,key,value)
  }
  if(JSON.stringify(spec)===JSON.stringify(before))throw Error('Change a setting before previewing.')
  return changeAction(project,spec)
}

const plain=(text:string)=>text.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const set=(words:string)=>new Set(words.split(' '))
const filler=set('fa faci face faceti sa vreau vrea as te rog please make the a an i want id like jocul joc game fie aiba have has to be is are este sunt e cu with de la lui my pe pune set mai do can you poti ai avea in of for pentru it them le ii il o da dai give player_s needs should trebuie change schimba modifica just doar numai than as')
const words={
  hero:set('jucator jucatorul jucatorului player hero erou eroul eroului personaj personajul personajului caracterul character mine'),
  foe:set('inamic inamici inamicii inamicilor inamicul dusman dusmani dusmanii dusmanilor enemy enemies monstri monstrii monstrilor monsters monster foes'),
  boss:set('boss bossul bossului boss-ul sef seful sefului'),
  up:set('mare mari marime puternic puternica puternici puternice strong stronger rapid rapida rapizi rapide repede iute iuti fast faster quicker quick mult multa multi multe more many higher high bigger creste mareste ridica increase raise boost adauga add tare'),
  down:set('mic mica mici slab slaba slabi slabe weak weaker lent lenta lenti lente incet slow slower putin putina putini putine less fewer lower low smaller scade scada micsoreaza redu reduce decrease'),
  speed:set('viteza speed miscare miscarea rapid rapida rapizi rapide repede iute iuti fast faster quicker quick lent lenta lenti lente incet slow slower mearga alerge alearga merge move moves run runs miste misca'),
  strong:set('puternic puternica puternici puternice strong stronger slab slaba slabi slabe weak weaker tare'),
  health:set('viata viati vieti inimi inima health hp lives life hearts sanatate'),
  damage:set('damage dmg putere puterea forta power atac atacul attack arma armei weapon daune'),
  rate:set('foc cadenta traga trage tragi shoot shoots shooting fire rate focuri ritmul'),
  waves:set('val valuri valurile wave waves runde rundele rounds'),
  seconds:set('secunde secundele seconds second sec timp timpul time'),
  count:set('mult multa multi multe more many fewer less putin putina putini putine numar numarul number count'),
  easy:set('usor usoara easy easier simplu'),
  hard:set('greu grea hard harder dificil dificila difficult dificultate'),
}
type Group=keyof typeof words
const less=set('putin putina putini putine less fewer'),many=set('multi multe many')
/** "Less fast" is slower. "More fast enemies" is a number and a kind at once, so nobody guesses it. */
function direction(tokens:string[]):-1|0|1{
  const kind=(token:string)=>words.speed.has(token)||words.strong.has(token)
  const up=tokens.filter(t=>words.up.has(t)),down=tokens.filter(t=>words.down.has(t))
  const fast=up.filter(kind).length,slow=down.filter(kind).length
  if(fast||slow){
    const at=tokens.findIndex(t=>kind(t)&&(words.up.has(t)||words.down.has(t)))
    if(fast&&slow||tokens.some(t=>many.has(t))||tokens.slice(0,at).includes('more')&&tokens.slice(at).some(t=>words.foe.has(t)))return 0
    const by=fast?1:-1
    return tokens.some(t=>less.has(t))?by>0?-1:1:by
  }
  return up.length&&down.length||!up.length&&!down.length?0:up.length?1:-1
}
/**
 * Understands short sentences about numbers, in Romanian and English. Every
 * word has to be known, so a request with anything else in it goes to the AI whole.
 */
export function actionWords(project:CreativeProject,request:string):{project:CreativeProject;done:string[]}|undefined{
  if(request.length>160)return
  const before=readAction(project)
  if(!before)return
  const text=plain(request).replace(/["'’`]/g,'').replace(/(\d+)\s*(?:%|la suta|percent)/g,' $1pc ')
    .replace(/\b(?:de doua ori|dublu|dubla|dubleaza|double|twice)\b/g,' x2 ').replace(/\b(?:de trei ori|triplu|triple)\b/g,' x3 ')
    .replace(/\b(?:pe jumatate|jumatate din|la jumatate|jumatate|half)\b/g,' x05 ')
    .replace(/\b(?:cu )?mult mai\b|\b(?:much|a lot|way|far)\b/g,' big ').replace(/\b(?:un pic|putin|nitel) mai\b|\b(?:a bit|a little|slightly)\b/g,' small ')
  let spec=before,actor:'hero'|'foe'|'boss'|undefined
  const own=(name:string)=>plain(name).split(/[^a-z0-9-]+/).filter(Boolean)
  const heroName=new Set(own(before.hero.name)),bossName=new Set(before.boss?own(before.boss.name):[])
  const touched:Key[]=[]
  for(const clause of text.split(/[,;.!?\n]+|\s(?:si|and|dar|but|iar|plus)\s/)){
    const tokens=clause.trim().split(/\s+/).filter(Boolean)
    if(!tokens.length)continue
    const has=new Set<Group>()
    let factor:number|undefined,share:number|undefined,number:number|undefined,size=1.25
    for(const token of tokens){
      const groups=(Object.keys(words) as Group[]).filter(group=>words[group].has(token))
      if(groups.length)for(const group of groups)has.add(group)
      else if(/^\d{1,3}pc$/.test(token))share=parseInt(token)
      else if(/^\d{1,3}$/.test(token)){if(number!==undefined)return;number=Number(token)}
      else if(token==='x2'||token==='x3')factor=Number(token[1])
      else if(token==='x05')factor=.5
      else if(token==='big')size=1.6
      else if(token==='small')size=1.12
      else if(heroName.has(token))has.add('hero')
      else if(bossName.has(token))has.add('boss')
      else if(!filler.has(token))return
    }
    if(!has.size)return
    const actors=(['hero','foe','boss'] as const).filter(name=>has.has(name))
    if(actors.length>1)return
    actor=actors[0]??actor
    const subject=['damage','rate','waves','seconds'].some(name=>has.has(name as Group))?actors[0]:actor
    if(has.has('easy')||has.has('hard')){
      if(has.has('easy')===has.has('hard')||[...has].some(group=>!['easy','hard','up','count','foe','boss'].includes(group))||number!==undefined)return
      const by=has.has('hard')?size:1/size,keys:Key[]=subject==='boss'?['bossHealth']:subject==='foe'?['foeHealth']:before.boss?['foeHealth','foeCount','bossHealth']:['foeHealth','foeCount']
      for(const key of keys){spec=write(spec,key,Math.max(25,Math.min(400,Math.round(read(spec,key)*by))));touched.push(key)}
      continue
    }
    let key:Key|undefined
    if(has.has('waves')||has.has('seconds'))key=subject||has.has('speed')||has.has('strong')||has.has('waves')&&has.has('seconds')?undefined:has.has('waves')?'waves':'seconds'
    else if(has.has('rate'))key=subject&&subject!=='hero'?undefined:'fireRate'
    else if(has.has('damage'))key=subject&&subject!=='hero'||has.has('speed')?undefined:'damage'
    else if(has.has('health'))key=subject==='foe'?'foeHealth':subject==='boss'?'bossHealth':'health'
    else if(has.has('speed'))key=subject==='foe'?'foeSpeed':subject==='boss'?undefined:'heroSpeed'
    else if(has.has('strong'))key=subject==='foe'?'foeHealth':subject==='boss'?'bossHealth':'damage'
    else if(subject==='foe'&&(has.has('count')||factor))key='foeCount'
    if(!key||!offered(before,key))return
    const [min,max,unit]=range(key),now=read(spec,key)
    let value:number
    if(number!==undefined){
      // A bare number is only clear for things that are counted.
      if(unit==='%'||factor||share)return
      value=number
    }else if(factor)value=now*factor
    else{
      const way=direction(tokens)
      if(!way)return
      const up=way>0
      const by=share?share/100:0
      value=share?now*(up?1+by:1-by):up?now*size:now/size
      if(unit!=='%')value=up?Math.max(now+1,Math.round(value)):Math.min(now-1,Math.round(value))
    }
    value=Math.round(value)
    if(value<min||value>max||value===now)return
    spec=write(spec,key,value);touched.push(key)
  }
  if(!touched.length||JSON.stringify(spec)===JSON.stringify(before))return
  return {project:changeAction(project,spec),done:[...new Set(touched)].map(key=>names[key]+' '+read(before,key)+range(key)[2]+' to '+read(spec,key)+range(key)[2])}
}
