import {Fragment} from 'react'

/** Facts joined with a dot, each in its own element so that each finds its translation. */
export const Facts=({text}:{text:string})=><>{text.split(' · ').map((fact,i)=><Fragment key={i}>{i>0&&' · '}<span className="rf-fact">{fact}</span></Fragment>)}</>
