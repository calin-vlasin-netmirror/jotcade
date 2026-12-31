import {createContext} from 'react'
import type {Artwork} from '../artwork'

/** Pictures that the creator chose for heroes. Everyone else is drawn from the 3D costume. */
export const HeroPictures=createContext<Artwork|undefined>(undefined)
/** The way each hero of the roster stands, so that two with the same weapon differ. */
export const HeroWays=createContext<Map<string,number>|undefined>(undefined)
