import type {CreativeProject} from '../creative/types'
import type {Artwork} from '../artwork'
import type {KitSpec} from '../kits/types'
import type {SKU} from '../studioOffers'

// A contest wraps one short game in a branded page. The best score of every
// player is replayed on the server before it reaches the results.
export type ContestLanguage='en'|'ro'
export type ContestSettings={
  name:string
  organiser:string
  language:ContestLanguage
  intro:string
  prize:string
  rules:string
  // Where players can ask questions or have their data removed.
  contact:string
  privacy:string
  accent:string
  opens:number
  closes:number
  email:'none'|'optional'|'required'
  // Wording of an extra, unticked choice for news. Empty leaves it out.
  marketing:string
  // Players confirm this age. 0 leaves the question out.
  age:0|16|18
  buttonLabel:string
  buttonUrl:string
  board:boolean
  winners:number
}
// `own` is one of the organiser's published games. `licence` is a version bought on the market.
export type ContestGame={kind:'kit';spec:KitSpec}|{kind:'own';project:string}|{kind:'licence';offer:string}
export type ContestStatus='draft'|'scheduled'|'live'|'ended'
export type BoardRow={name:string;score:number;you?:boolean}
export type PublicContest={
  slug:string;status:Exclude<ContestStatus,'draft'>;settings:ContestSettings
  game:{title:string;objective:string;project:CreativeProject;artwork?:Artwork;by?:string}
  board:BoardRow[];players:number;badge:boolean;now:number
  // The closing time moved after publishing, so it no longer matches the rules.
  extended:boolean
}
export type Contest={
  id:string;slug:string;status:ContestStatus;settings:ContestSettings;game:ContestGame
  updated:number;published:number|null;closed:number|null;title:string
  // Closed by a Jotcade administrator after reports.
  held:boolean
}
export type ContestSummary={id:string;slug:string;status:ContestStatus;name:string;title:string;opens:number;closes:number;players:number;rounds:number}
export type ContestDay={day:string;views:number;starts:number;finishes:number;entries:number;clicks:number}
export type ContestEntry={id:number;name:string;email:string;marketing:boolean;score:number|null;at:number|null;plays:number;created:number;hidden:boolean;note:string;replay:boolean}
export type ContestSource={kind:'own';project:string;slug:string;title:string}|{kind:'licence';offer:string;title:string;by:string}
export type ContestPlan={sku:SKU|'free';name:string;live:number;players:number;badge:boolean}

export const contestPlans:Record<SKU|'free',ContestPlan>={
  free:{sku:'free',name:'Free',live:1,players:100,badge:true},
  creator:{sku:'creator',name:'Creator',live:3,players:1000,badge:true},
  pro:{sku:'pro',name:'Pro',live:10,players:10000,badge:false},
  studio:{sku:'studio',name:'Studio',live:30,players:50000,badge:false},
  // Extra credits are not a plan.
  pack:{sku:'free',name:'Free',live:1,players:100,badge:true},
}
export const contestLimits={name:60,organiser:60,intro:400,prize:200,rules:6000,contact:160,url:300,marketing:200,button:30,player:24,
  days:366,winners:100,drafts:60,total:150,
  // Long enough to read the intro and finish the longest round.
  ticks:14*60*30}
// Personal data is removed this long after a contest closes.
export const keepDays=90

const fail=(message:string):never=>{throw new Error(message)}
const control=/[<>\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u
function text(value:unknown,max:number,name:string,lines=false){
  if(typeof value!=='string')return fail('Check '+name+'.')
  const clean=value.normalize('NFC').replace(/\r\n?/g,'\n').trim()
  if(clean.length>max)return fail(name+' can be up to '+max+' characters.')
  if(control.test(clean)||!lines&&/[\n\t]/.test(clean))return fail(name+' contains characters that cannot be shown.')
  return clean
}
export function httpsLink(value:string){
  try{
    const url=new URL(value)
    return url.protocol==='https:'&&!url.username&&!url.password&&url.hostname.includes('.')
  }catch{return false}
}
const mail=/^[^\s@<>"',;:()[\]\\]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i
export const emailAddress=(value:unknown):value is string=>typeof value==='string'&&value.length<=160&&mail.test(value)
// A contest page collects contact details, so it must never ask for secrets.
const secrets=/\b(?:passwords?|passcode|pin code|cvv|cvc|card (?:number|details)|credit card|bank account|seed phrase|one.time code|parola|parole|codul? pin|numarul cardului|datele cardului|cont(?:ul)? bancar|iban|cnp|cod(?:ul)? (?:din )?sms)\b/i
export function contestRisk(settings:ContestSettings,...more:string[]){
  const all=[settings.name,settings.organiser,settings.intro,settings.prize,settings.rules,settings.marketing,settings.buttonLabel,...more]
    .join('\n').normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu,'')
  if(secrets.test(all))return 'A contest cannot mention passwords, card or bank details, ID numbers or one-time codes. Collect only a name and an optional email address.'
}
/** Validates everything an organiser typed. Drafts may leave required text empty. */
export function cleanSettings(value:unknown,now:number,draft:boolean):ContestSettings{
  if(!value||typeof value!=='object'||Array.isArray(value))return fail('Check the contest settings.')
  const o=value as Record<string,unknown>,max=contestLimits
  const time=(v:unknown,name:string)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0?v:fail('Choose '+name+'.')
  const link=(v:unknown,name:string)=>{
    const url=text(v,max.url,name)
    if(url&&!httpsLink(url))return fail(name+' needs a complete https:// address.')
    return url
  }
  const need=(v:string,least:number,name:string)=>{
    if(!draft&&v.length<least)return fail(least>1?name+' needs at least '+least+' characters.':'Add '+name+'.')
    return v
  }
  const opens=time(o.opens,'when the contest opens'),closes=time(o.closes,'when the contest closes')
  if(closes-opens<10*60000)return fail('The contest must stay open for at least ten minutes.')
  if(closes-opens>max.days*86400000)return fail('A contest can run for up to one year.')
  if(!draft&&closes<=now)return fail('The closing time is in the past.')
  const contact=need(text(o.contact,max.contact,'Contact'),1,'a contact address')
  if(contact&&!emailAddress(contact)&&!httpsLink(contact))return fail('Contact needs an email address or an https:// page.')
  const accent=o.accent
  if(typeof accent!=='string'||!/^#[0-9a-f]{6}$/i.test(accent))return fail('Use a six digit hex colour.')
  const buttonLabel=text(o.buttonLabel,max.button,'Button text'),buttonUrl=link(o.buttonUrl,'Button link')
  if(!draft&&!!buttonLabel!==!!buttonUrl)return fail('The button needs both a text and a link.')
  if(typeof o.board!=='boolean')return fail('Choose whether to show the leaderboard.')
  if(typeof o.winners!=='number'||!Number.isInteger(o.winners)||o.winners<1||o.winners>max.winners)return fail('Choose 1 to '+max.winners+' winners.')
  return {
    name:need(text(o.name,max.name,'Contest name'),1,'a contest name'),organiser:need(text(o.organiser,max.organiser,'Organiser'),1,'the organiser'),
    language:o.language==='ro'?'ro':o.language==='en'?'en':fail('Choose a language.'),
    intro:text(o.intro,max.intro,'Introduction',true),prize:text(o.prize,max.prize,'Prize'),
    rules:need(text(o.rules,max.rules,'Rules',true),40,'Rules'),contact,privacy:link(o.privacy,'Privacy policy'),accent,opens,closes,
    email:o.email==='required'?'required':o.email==='optional'?'optional':o.email==='none'?'none':fail('Choose whether to ask for an email address.'),
    marketing:o.email==='none'?'':text(o.marketing,max.marketing,'News choice'),
    // An email address is personal data, so players confirm they are old enough to give it.
    age:o.age===18?18:o.age===16?16:o.age===0?(draft&&(o.email==='optional'||o.email==='required')?16:0):fail('Choose an age requirement.'),
    buttonLabel,buttonUrl,board:o.board,winners:o.winners,
  }
}
/** Name shown on the leaderboard. */
export function playerName(value:unknown){
  const name=text(value,contestLimits.player,'Name').replace(/\s+/g,' ')
  if(name.length<2||!/[\p{L}\p{N}]/u.test(name))return fail('Use a name of 2 to '+contestLimits.player+' characters.')
  if(/@|https?:|www\.|\d{7}/i.test(name))return fail('Leave contact details and links out of the public name.')
  return name
}
export function statusOf(row:{published:number|null;closed:number|null},settings:Pick<ContestSettings,'opens'|'closes'>,now:number):ContestStatus{
  if(row.published===null)return 'draft'
  if(row.closed!==null||now>=settings.closes)return 'ended'
  return now<settings.opens?'scheduled':'live'
}
/** Fields an organiser may still change while people are playing. */
export function liveChange(before:ContestSettings,after:ContestSettings){
  const {intro:_a,buttonLabel:_b,buttonUrl:_c,contact:_d,closes:_e,privacy:_f,...fixed}=before
  for(const key of Object.keys(fixed) as (keyof typeof fixed)[])if(before[key]!==after[key])return false
  return after.closes>=before.closes
}
export function startingSettings(now:number,language:ContestLanguage='en'):ContestSettings{
  const opens=Math.ceil(now/3600000)*3600000
  return {name:'',organiser:'',language,intro:'',prize:'',rules:'',contact:'',privacy:'',accent:'#c1fb55',opens,closes:opens+14*86400000,
    email:'optional',marketing:'',age:16,buttonLabel:'',buttonUrl:'',board:true,winners:1}
}
