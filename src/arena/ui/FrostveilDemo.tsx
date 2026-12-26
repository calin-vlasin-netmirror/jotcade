import {hosted} from '../../deploymentTarget'
import Frostveil from '../frostveil/Frostveil'
import {frostSpec} from '../frostveil/spec'
import ArenaPlayer from './ArenaPlayer'

export default function FrostveilDemo({exit}:{exit:()=>void}){
  return hosted?<ArenaPlayer demo spec={frostSpec} title="Frostveil" release="frostveil" onExit={exit}/>:<Frostveil exit={exit}/>
}
