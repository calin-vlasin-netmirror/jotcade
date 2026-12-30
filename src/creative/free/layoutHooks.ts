// What the visual layout editor adds around the files of a game. Kept apart from
// layout.ts, so that the bases can look behind it without loading the editor.
export const layoutId='placed_props'
export const hook='\n// Jotcade placement layer\npaintPlacedProps()'
export const initHook='\n// Jotcade placement events\ninitPlacedProps()'
export const updateStart='// Jotcade placement events\nbeginPlacedProps()\n'
export const updateEnd='\n// Jotcade placement events\nstepPlacedProps()'
