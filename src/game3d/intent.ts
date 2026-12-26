// One detector for Studio, the home-page game picker and generation.
// Do not interpret frame-rate requests or negated examples as game types.
export function isMazePrompt(text:string){
  const clean=text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\b\d+\s*fps\b/g,'')
    .replace(/\b(?:no|not|without|instead of|don't make|do not make|fara|nu(?: mai)?(?: vreau)?)\s+(?:(?:an?|the|un|joc|de tip|3d)\s+)*(?:mazes?|labyrinths?|labirint\w*|fps|first[ -]person shooter|shooter)\b/g,'')
  return /\b(?:mazes?|labyrinths?|labirint\w*|fps|first[ -]person shooter|bunker shooter|shooter (?:la |din )?persoana (?:intai|i|1))\b/.test(clean) ||
    (/\b(?:doors?|usa|usi|porti)\b/.test(clean) && /\b(?:keys?|key[ -]?cards?|chei\w*|cartele|carduri)\b/.test(clean))
}

export function suggestsMaze3D(text:string){
  return !/\b(?:2[ -]?d|(?:no|not|without|f[ăa]r[ăa]) 3[ -]?d)\b/i.test(text) && isMazePrompt(text)
}
