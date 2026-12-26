import {Compass, FolderOpen, LayoutDashboard, Library, UserRound} from 'lucide-react'
import {Brand} from './ui'
import {Avatar} from './Avatar'
import './personal-bar.css'

type Page='/dashboard'|'/profile'|'/library'|'/my-games'
const destinations=[
  {path:'/dashboard',title:'Dashboard',icon:LayoutDashboard},
  {path:'/library',title:'My Library',icon:Library},
  {path:'/my-games',title:'My Games',icon:FolderOpen},
] as const

export function PersonalBar({path,creator,name,avatar}:{
  path:Page;creator?:boolean;name?:string;avatar?:number
}){
  return <header className="personal-bar">
    <div className="personal-wrap">
      <Brand href={creator?'/':'/explore'}/>
      {name!==undefined&&<nav aria-label="Personal">
        {destinations.map(({path:url,title,icon:Icon})=>
          (creator||url!=='/my-games')&&<a key={url} href={url} aria-current={url===path?'page':undefined}>
            <Icon aria-hidden="true"/>{title}
          </a>)}
      </nav>}
      <a className="personal-explore" href="/explore"><Compass aria-hidden="true"/>Explore</a>
      {name!==undefined&&<a className="personal-account" title="My profile" aria-label="My profile"
        href="/profile" aria-current={path==='/profile'?'page':undefined}>
        {avatar===undefined?<UserRound aria-hidden="true"/>:<Avatar avatar={avatar} size={32}/>}
        <span>{name}</span>
      </a>}
    </div>
  </header>
}
