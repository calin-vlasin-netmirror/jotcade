export const workspaceTools={heroes:'Paint heroes',map:'Edit map',balance:'Balance',figures:'3D models',canvas:'Edit scene',audio:'Audio',checkup:'Performance',improve:'Improve'}
export type WorkspaceTool=keyof typeof workspaceTools
// Only whole-command matches route to an editor. A request with game content
// stays in the normal chat and the creator can still choose Discuss.
const plain=(input:string)=>input.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()
    .replace(/^(?:\/|(?:open|deschide) (?:the )?)/,'').replace(/[.!]+$/,'').trim()
export function workspaceCommand(input:string,live=false,maps=false,scaled=false,models=false):WorkspaceTool|undefined{
  const s=plain(input)
  if(maps&&/^(?:edit (?:the )?maps?|map editor|move things|(?:editeaza|modifica|schimba) hart(?:a|ile)|editorul? de h(?:arta|arti))$/.test(s))return 'map'
  if(scaled&&/^(?:balance(?: the game)?|auto ?balance|test difficulty|(?:auto)?echilibr(?:eaza(?: jocul)?|are|u)|regleaza dificultatea)$/.test(s))return 'balance'
  if(models&&/^(?:(?:make (?:a )?|create (?:a )?|fa (?:un )?|creeaza (?:un )?)?(?:3d models?|model(?:e|ul)? 3d)|models)$/.test(s))return 'figures'
  if(/^(?:edit scene|scene editor|canvas|edit map|editeaza (?:scena|harta)|editorul? (?:vizual|de harta))$/.test(s))return 'canvas'
  if(/^(?:audio|audio studio|sound editor|mix audio|editorul de sunet|studio audio)$/.test(s))return 'audio'
  if(/^(?:performance(?: check)?|fps test|check fps|test performance|performanta|testeaza performanta|verifica fps|test fps)$/.test(s))return 'checkup'
  if(live&&/^(?:improve|insights|release stats|statistici|rezultatele jocului)$/.test(s))return 'improve'
}
/** The tools that a lane battle has. */
export function arenaCommand(input:string,painter=false):WorkspaceTool|undefined{
  const s=plain(input),known=workspaceCommand(input,false,false,true,true)
  if(known==='balance'||known==='figures')return known
  if(!painter)return
  // "Make heroes like in Frostveil" means its painted ones.
  const wish=s.replace(/ (?:(?:like|as)(?: (?:in|from))?|ca(?: cei)?(?: (?:in|la|din))?) frost ?veil+$/,''),alike=wish!==s
  if(alike&&/^(?:(?:(?:make|create|generate|i want|give me) (?:me )?(?:all )?(?:the |my )?)?heroes|(?:(?:vreau|fa|creeaza|genereaza)(?:-mi)? (?:toti )?)?eroii?)$/.test(wish))return 'heroes'
  if(/^(?:(?:please |can you |i want to )?(?:paint|repaint|draw|illustrate) (?:all )?(?:my |the |our )?hero(?:es)?|(?:make|create|generate|i want|give me) (?:me )?(?:the |my )?painted heroes|make (?:the |my )?heroes painted|(?:hero|character) (?:paintings?|splash(?: art)?|art(?:work)?|portraits?|pictures?)|painted heroes)$/.test(wish))return 'heroes'
  if(/^(?:(?:te rog )?(?:sa )?(?:picteaza|deseneaza|repicteaza)(?:-mi)? (?:toti )?eroii(?: (?:mei|jocului))?|vreau sa (?:pictez|repictez|desenez) (?:toti )?eroii?(?: (?:mei|jocului))?|(?:vreau|fa|creeaza|genereaza)(?:-mi)? (?:toti )?eroii? pictati|(?:picturi|portrete|imagini) (?:pentru|cu|la) eroi|eroii? pictati)$/.test(wish))return 'heroes'
}
