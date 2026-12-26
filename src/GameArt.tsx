import { worldGame, type GameConfig } from './catalog'
import { SceneArt } from './ui'
import { WorldArt } from './game2d/WorldArt'
import type { Artwork } from './artwork'
import { useArtwork } from './loadArtwork'
import { spriteCrop } from './game2d/custom-art'
import {grades,kitCover,type ArtKit} from './artKits'

type RunnerProps={art?:number;artwork?:Artwork;kit?:ArtKit}

function RunnerArt({art,artwork}:RunnerProps){
  const images=useArtwork(artwork)
  if(!images || !Object.keys(images).length)return <SceneArt art={art}/>
  const {background,hero,platform,decoration,pickup}=images
  const frame=hero && spriteCrop(hero,1)
  const sky=background?{backgroundImage:'url('+background.src+')'}:art===undefined?undefined:{
    backgroundImage:'url(/art/worlds.webp)',backgroundSize:'202% 202%',
    backgroundPosition:(art%2?'right':'left')+' '+(art>1?'bottom':'top'),
  }
  return <div className="sunset" aria-hidden="true" style={sky}>
    {decoration && <img src={decoration.src} alt="" style={{position:'absolute',right:0,bottom:0,width:'24%'}}/>}
    {platform && <img src={platform.src} alt="" style={{position:'absolute',left:'33%',top:'63%',width:'41%',height:'20%'}}/>}
    {hero && frame?<div style={{position:'absolute',left:'50%',bottom:'37%',height:'31%',aspectRatio:frame.w+'/'+frame.h,
      transform:'translateX(-50%)',overflow:'hidden'}}>
      <img src={hero.src} alt="" style={{position:'absolute',maxWidth:'none',width:100*hero.naturalWidth/frame.w+'%',
        left:-100*frame.x/frame.w+'%',top:-100*frame.y/frame.h+'%'}}/>
    </div>:<span className="fox"/>}
    {[0,1,2].map(i=><span key={i} className="coin" style={{left:(67+i*6)+'%',top:(48-i*5)+'%',
      ...(pickup && {backgroundImage:'url('+pickup.src+')',width:'4.5%'})}}/>)}
  </div>
}

export function GameArt({ game }: { game?: { config:GameConfig } & RunnerProps }) {
  const cover=game&&kitCover(game)
  if(cover && game?.kit)return <div className="cover kit-cover" data-kit={game.kit.family} aria-hidden="true"
    style={{background:'center / cover no-repeat url(/brand/'+cover+'-hd.webp)',filter:grades[game.kit.grade]}}/>
  return game && worldGame(game.config)
    ? <WorldArt spec={game.config} artwork={game.artwork}/> : <RunnerArt art={game?.art} artwork={game?.artwork}/>
}
