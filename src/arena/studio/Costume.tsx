import {armorStyles,weapons,type Hero,type HeroDesign} from '../types'
import {outfit} from '../direction'

/** The 3D look of a hero. It never changes a combat number. */
export function Costume({hero,change}:{hero:Hero;change:(h:Hero)=>void}){
  const costume=outfit(hero)
  const fit=(patch:Partial<HeroDesign>)=>change({...hero,design:{...costume,...patch}})
  return <>
    <label>Armor<select value={costume.armor} onChange={e=>fit({armor:e.target.value as HeroDesign['armor']})}>{armorStyles.map(v=><option key={v}>{v}</option>)}</select></label>
    <label>Weapon<select value={costume.weapon} onChange={e=>fit({weapon:e.target.value as HeroDesign['weapon']})}>{weapons.map(v=><option key={v}>{v}</option>)}</select></label>
    <label>Trim<input type="color" value={costume.accent} onChange={e=>fit({accent:e.target.value})}/></label>
    <label>Cape<button aria-pressed={costume.cape} onClick={()=>fit({cape:!costume.cape})}>{costume.cape?'On':'Off'}</button></label>
    <label>Size · {Math.round(costume.scale*100)}%<input type="range" step="5" min="85" max="120" value={Math.round(costume.scale*100)} onChange={e=>fit({scale:+e.target.value/100})}/></label>
  </>
}
