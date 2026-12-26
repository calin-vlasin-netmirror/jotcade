// Route on the structure of the brief as well as legacy capability signals.
// The program model designs systems itself, without a catalog of genres.
export function suggestEngine(prompt:string) {
  const plain=prompt.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/\b\d+\s*fps\b/g,'')
    .replace(/\b(?:no|without|not|fara|nu(?: mai)?(?: vreau)?)\s+(?:(?:a|un|joc|de tip)\s+)*[\w-]+/g,'')
  const two=/\b2[ -]?d\b/.test(plain)
  const spatial=/\b(3[ -]?d|fps|first[ -]person|persoana intai|3d shooter|iron bunker)\b/.test(plain)
  const race=/\b(racer|racing|hover[ -]?cars?|race ?track|car race|time trial|curse (?:auto|cu masini|de masini)|cursa (?:auto|cu masini|de masini)|masin[ai] de curse)\b/.test(plain)
  if(race)return {format:two?'2d':spatial||/\b(hover[ -]?cars?|neon rift)\b/.test(plain)?'3d':'auto',reason:'Racing needs programmable driving controls.',racing:true} as const
  // Look for independent verbs too. A creator need not say “hybrid” or
  // name a genre when describing several systems in ordinary language.
  const domains=[
    /\b(drive|pilot|board|dismount|steer|conduc\w*|cobor\w*|urc\w* in|vehicul\w*|rover|masina)\b/,
    /\b(mine|harvest|craft\w*|gather|gathering|recolt\w*|resurs\w*|resources|fabric\w*|adun\w* lemn)\b/,
    /\b(construct|fortify|fortific\w*|construi\w* (?:o |un )?(?:baz\w*|zid\w*|adapost\w*)|build (?:a |the )?(?:base|wall|shelter))\b/,
    /\b(surviv\w*|defend|combat|fight|lupt\w*|apar (?:o |un |baza)|atac\w*|monstri\w*|dusmani\w*|raiders)\b/,
    /\b(dialog\w*|npc|quest\w*|negotiate|negocia\w*|trade|cumpar\w*|vand|barter)\b/,
    /\b(turn based|cards|deck|carti|ture|tactical|tactic\w*)\b/
  ].filter(test=>test.test(plain)).length
  if(domains>=2)return {format:two?'2d':spatial?'3d':'auto',combination:true,reason:'Connect the actions in a shared game world.'} as const
  const mix=/\b(?:mix(?:ed|ing)?|blend(?:ing)?|combin\w*|imbin\w*|cross[ -]genre|mash[ -]?up|hybrid|hibrid\w*)\b/.test(plain)
  if(mix)return {format:two?'2d':spatial?'3d':'auto',combination:true,reason:'Build linked mechanics in Creative.'} as const
  const hybrid=/\b(hybrid|hibrid\w*|craft\w*|manufactur\w*|harvest\w*|recolt\w*|farming|ferma|tower defen[cs]e|constructi\w* de baze|base building|deck[ -]?build\w*|rogue[ -]?li[kt]e|carduri|carti de joc|factory|fabrici|automation|inventar partajat|custom (?:rules|duo)|reguli (?:proprii|personalizate)|ecs|rts|turn[ -]?based|pe ture|masini|vehicul\w*|vehicles|driving|simulator\w*|transport|trading|comert|portals|portaluri)\b/.test(plain)
  const script=/\b(script\w*|module\w*|programabil\w*|programmable)\b/.test(plain)
  // "3D" often occurs in a style reference. Length alone cannot turn an
  // explicit first-person shooter into a general 3D program.
  const fps=/\b(?:fps|first[ -]person shooter|shooter (?:la |din )?persoana (?:intai|i|1))\b/.test(plain)
  if(fps&&!two&&!hybrid&&!script&&(prompt.length>500||/\b(?:command room|camera de comanda)\b/.test(plain)))
    return {format:'fps',reason:'Use first-person controls, guard patrols and scripted objectives.'} as const
  const linked=/(?:\b(?:then|after|when|whenever|until|unless|while|if|each time|turns? into|to unlock|apoi|dupa|cand|daca|pana|transform\w*|pentru a|debloc\w*|consum\w*|folos\w*)\b|[;→\n]|->|\s\+\s)/u.test(plain)
  const sequence=plain.split(/[,;.!?\n]|\b(?:and|si|iar|plus)\b/).filter(x=>x.trim()).length>=3
  const detailed=plain.trim().length>=110||linked||sequence
  if(!hybrid&&!script&&prompt.length<=500&&(!detailed||fps||/\biron bunker\b/.test(plain)))return
  const format=two?'2d':spatial?'3d':'auto'
  return {format,reason:hybrid?'Combined mechanics need programmable rules.':script?'Custom scripts need editable files.':'Keep the full design brief in Creative.'} as const
}
