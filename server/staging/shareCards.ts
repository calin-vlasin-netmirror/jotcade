import {builtins,worldGame,type Game} from '../../src/catalog'
import {paintingFor} from '../../src/arena/paint/painting'
import {kitCover} from '../../src/artKits'
import {productionBuild} from '../deploymentTarget'

const agent=/Twitterbot|facebookexternalhit|WhatsApp|TelegramBot|LinkedInBot|Discordbot|Slackbot|SkypeUriPreview|Pinterest|JotcadeCardCheck/i
const escape=(value:string)=>value.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const frostveil={
  title:'Frostveil',
  description:'Play a 5v5 battle in 3D. Join online, invite friends to a private room or practice against bots.',
}
const backgroundId=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/

// Read the public release again on every preview. /api/play returns the
// rating summary only for public games, including those with zero ratings.
// Artwork is delivered by the same revocable URL used by the public player.
type Card={title:string;description:string;image:string;alt:string}
async function contestCard(slug:string,get:(path:string)=>Promise<Response>):Promise<Card|undefined>{
  const response=await get('/api/c/'+slug)
  if(!response.ok)return
  const {settings,game}=await response.json() as import('../../src/campaigns/spec').PublicContest
  const kit=/^\/\/ @jotcade-kit \{"kit":"([a-z]{1,12})"/.exec(game.project.scripts[0]?.source??'')?.[1]
  return {title:settings.name+' · '+settings.organiser,description:settings.intro||settings.prize||game.title,
    image:kit?'/art/kit-'+kit+'.webp':'/brand/orbit-sm.webp',alt:game.title}
}
async function productCard(id:string,get:(path:string)=>Promise<Response>):Promise<Card|undefined>{
  const response=await get('/api/market/'+id)
  if(!response.ok)return
  const {item}=await response.json() as import('../../src/market/catalog').MarketDetail
  return {title:item.title+' by @'+item.creator,description:item.description||'On sale in the Jotcade market.',image:item.cover??'/brand/orbit-sm.webp',alt:item.title}
}
async function cardFor(slug:string,read:(path:string)=>Promise<Response>):Promise<Card|undefined>{
  const get=(name:string)=>read('/api/play/'+name)
  const demo=!productionBuild&&slug==='frostveil'?frostveil:builtins.find(g=>g.slug===slug)
  if(demo)return {title:demo.title,description:demo.description,image:'/brand/'+slug+'-hd.webp',alt:demo.title+' cover'}
  const response=await get(slug)
  if(!response.ok)return
  const {game}=await response.json() as {game?:Game}
  if(!game||game.slug!==slug||game.preview||!game.creator||!game.rating||!game.release?.number)return
  const {title,description}=game
  const background=game.artwork?.background
  if(typeof background==='string'&&backgroundId.test(background))
    return {title,description,image:'/api/artwork/'+background,alt:title+' game background'}
  const arena=game.config&&worldGame(game.config)?game.config.arena:undefined,painted=arena&&paintingFor(arena,game.artwork)?.id
  if(painted&&backgroundId.test(painted))return {title,description,image:'/api/artwork/'+painted,alt:title+' hero'}
  const cover=kitCover(game)
  return {title,description,image:'/brand/'+(cover?cover+'-hd':'orbit-sm')+'.webp',
    alt:cover?title+' cover':'Jotcade astronaut'}
}

// Public links only. Ordinary plays keep the fast asset path. No cookies, IP,
// prompt, save data or unlisted slug should go into a social preview.
export async function shareCard(req:Request,page:Response,get:(path:string)=>Promise<Response>){
  const u=new URL(req.url)
  const [,kind,slug]=/^\/(play|c|market)\/([a-z0-9-]{1,64})\/?$/.exec(u.pathname)??[]
  if(!slug||!page.ok||req.method!=='GET'||!agent.test(req.headers.get('user-agent')??'')||!page.headers.get('content-type')?.includes('text/html'))return page
  try{
    const card=await (kind==='c'?contestCard:kind==='market'?productCard:cardFor)(slug,get)
    if(!card)return page
    const image=u.origin+card.image
    const title=escape(card.title+' · Jotcade')
    const description=escape(card.description||'Play in your browser without an account.')
    const alt=escape(card.alt)
    const tags=[
      '<meta name="description" content="'+description+'">',
      '<meta property="og:site_name" content="Jotcade">',
      '<meta property="og:type" content="website">',
      '<meta property="og:url" content="'+u.origin+'/'+kind+'/'+slug+'">',
      '<meta property="og:title" content="'+title+'">',
      '<meta property="og:description" content="'+description+'">',
      '<meta property="og:image" content="'+image+'">',
      '<meta property="og:image:type" content="image/webp">',
      '<meta property="og:image:alt" content="'+alt+'">',
      '<meta name="twitter:card" content="summary_large_image">',
      '<meta name="twitter:title" content="'+title+'">',
      '<meta name="twitter:description" content="'+description+'">',
      '<meta name="twitter:image" content="'+image+'">',
      '<meta name="twitter:image:alt" content="'+alt+'">',
    ].join('')
    const html=(await page.clone().text()).replace(/<meta (?:property="og:|name="(?:twitter:|description"))[^>]*>/g,'')
      .replace(/<title>[^<]*<\/title>/,()=>'<title>'+title+'</title>'+tags)
    return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Vary':'User-Agent','Cache-Control':'private, no-store'}})
  }catch{return page}
}
