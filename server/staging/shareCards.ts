import {builtins,type Game} from '../../src/catalog'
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
async function cardFor(slug:string,get:(slug:string)=>Promise<Response>){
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
  const cover=kitCover(game)
  return {title,description,image:'/brand/'+(cover?cover+'-hd':'orbit-sm')+'.webp',
    alt:cover?title+' cover':'Jotcade astronaut'}
}

// Public links only. Ordinary plays keep the fast asset path. No cookies, IP,
// prompt, save data or unlisted slug should go into a social preview.
export async function shareCard(req:Request,page:Response,get:(slug:string)=>Promise<Response>){
  const u=new URL(req.url)
  const slug=/^\/play\/([a-z0-9-]{1,64})\/?$/.exec(u.pathname)?.[1]
  if(!slug||!page.ok||req.method!=='GET'||!agent.test(req.headers.get('user-agent')??'')||!page.headers.get('content-type')?.includes('text/html'))return page
  try{
    const card=await cardFor(slug,get)
    if(!card)return page
    const image=u.origin+card.image
    const title=escape(card.title+' · Jotcade')
    const description=escape(card.description||'Play in your browser without an account.')
    const alt=escape(card.alt)
    const tags=[
      '<meta name="description" content="'+description+'">',
      '<meta property="og:site_name" content="Jotcade">',
      '<meta property="og:type" content="website">',
      '<meta property="og:url" content="'+u.origin+'/play/'+slug+'">',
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
