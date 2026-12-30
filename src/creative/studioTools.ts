export const workspaceTools={map:'Edit map',balance:'Balance',figures:'3D models',canvas:'Edit scene',audio:'Audio',checkup:'Performance',improve:'Improve'}
export type WorkspaceTool=keyof typeof workspaceTools
// Only whole-command matches route to an editor. A request with game content
// stays in the normal chat and the creator can still choose Discuss.
export function workspaceCommand(input:string,live=false,maps=false,scaled=false,models=false):WorkspaceTool|undefined{
  const s=input.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()
    .replace(/^(?:\/|(?:open|deschide) (?:the )?)/,'').replace(/[.!]+$/,'').trim()
  if(maps&&/^(?:edit (?:the )?maps?|map editor|move things|(?:editeaza|modifica|schimba) hart(?:a|ile)|editorul? de h(?:arta|arti))$/.test(s))return 'map'
  if(scaled&&/^(?:balance(?: the game)?|auto ?balance|test difficulty|(?:auto)?echilibr(?:eaza(?: jocul)?|are|u)|regleaza dificultatea)$/.test(s))return 'balance'
  if(models&&/^(?:(?:make (?:a )?|create (?:a )?|fa (?:un )?|creeaza (?:un )?)?(?:3d models?|model(?:e|ul)? 3d)|models)$/.test(s))return 'figures'
  if(/^(?:edit scene|scene editor|canvas|edit map|editeaza (?:scena|harta)|editorul? (?:vizual|de harta))$/.test(s))return 'canvas'
  if(/^(?:audio|audio studio|sound editor|mix audio|editorul de sunet|studio audio)$/.test(s))return 'audio'
  if(/^(?:performance(?: check)?|fps test|check fps|test performance|performanta|testeaza performanta|verifica fps|test fps)$/.test(s))return 'checkup'
  if(live&&/^(?:improve|insights|release stats|statistici|rezultatele jocului)$/.test(s))return 'improve'
}
