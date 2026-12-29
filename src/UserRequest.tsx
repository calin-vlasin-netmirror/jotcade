import {MousePointerClick} from 'lucide-react'
import {pinIn,saidIn} from './pin'

/** What a creator asked for. A request made by pointing shows the thing, not the measurements. */
export function UserRequest({text}:{text:string}){
  const thing=pinIn(text)
  return <>
    <p dir="auto">{saidIn(text)}</p>
    {thing&&<small className="pin-note"><MousePointerClick aria-hidden="true"/><bdi>{thing}</bdi></small>}
  </>
}
