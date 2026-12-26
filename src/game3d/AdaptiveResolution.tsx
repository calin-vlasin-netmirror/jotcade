import {graphicsOptions,graphicsPreference,observeGraphics,setGraphicsLevel,type GraphicsPreference} from '../graphics/preferences'
import {useSyncExternalStore} from 'react'
import {adaptiveEnabled,observeResolution,setAdaptiveResolution} from './resolution'

const labels={
  en:'Adaptive resolution',ro:'Rezoluție adaptivă',es:'Resolución adaptativa',
  fr:'Résolution adaptative',de:'Adaptive Auflösung',
}
const titles={
  en:'Graphics quality',ro:'Calitate grafică',es:'Calidad gráfica',fr:'Qualité graphique',de:'Grafikqualität',
}
const settings={
  en:['Auto','Low','Medium','High','Ultra'],ro:['Auto','Scăzută','Medie','Ridicată','Ultra'],
  es:['Auto','Baja','Media','Alta','Ultra'],fr:['Auto','Basse','Moyenne','Haute','Ultra'],de:['Auto','Niedrig','Mittel','Hoch','Ultra'],
}
export function AdaptiveResolution({locale='en'}:{locale?:keyof typeof labels}){
  const enabled=useSyncExternalStore(observeResolution,adaptiveEnabled,()=>true)
  const mode=useSyncExternalStore(observeGraphics,graphicsPreference,()=> 'Auto' as const)
  return <>
  <label lang={locale} style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:8,minHeight:36,fontSize:15}}>
    {titles[locale]}
    <select value={mode} onChange={e=>setGraphicsLevel(e.target.value as GraphicsPreference)}
      style={{font:'inherit',color:'inherit',background:'#191d2a',border:'1px solid #555b72',borderRadius:8,minWidth:90,height:36,paddingInline:9}}>
      {graphicsOptions.map((k,i)=><option key={k} value={k}>{settings[locale][i]}</option>)}
    </select>
  </label>
  <label lang={locale} style={{display:'flex',alignItems:'center',gap:8,minHeight:36,cursor:'pointer',fontSize:15}}>
    <input type="checkbox" checked={enabled} style={{width:18,height:18,accentColor:'var(--lime)'}}
      onChange={e=>setAdaptiveResolution(e.target.checked)}/>{labels[locale]}
  </label>
  </>
}
