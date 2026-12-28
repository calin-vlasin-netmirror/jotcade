import type {Mechanic} from '../../src/director/mechanics'

const aliases:Record<string,Mechanic['control']>={
  space:'a',spacebar:'a',spatiu:'a',spatiul:'a',e:'b',q:'c',
  up:'up',sus:'up','↑':'up',down:'down',jos:'down','↓':'down',
  left:'left',stanga:'left','←':'left',right:'right',dreapta:'right','→':'right',
}
const plain=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').replace(/\s+/g,' ').trim()
const prefix=/^(?:(?:press(?:ing)?|tap(?:ping)?|hold(?:ing)?|use|apasa|apesi|apasarea|tine apasat|foloseste) (?:pe |the )?)?(?:key |tasta |sageata )?/i
const key=/^(?:(?:arrow ?)?(left|right|up|down|stanga|dreapta|sus|jos)\b|(spacebar|space|spatiul?|e|q)\b|([←→↑↓]))/i
const mentioned=/\b(?:Arrow)?(?:Up|Down|Left|Right|Stanga|Dreapta|Sus|Jos|Spacebar|Space|Spatiul?|E|Q)\b|[←→↑↓]/g
const ambiguous=/\b(?:either|or|instead|simultaneously|together|chord|combo|remap|rebind|sau|simultan|impreuna|in locul|in loc de|combinatia|remapeaza)\b|[\/|]|\+\s*[a-z]/i
const outcome=/\b(?:wins?|victory|castig(?:a|i)?|victorie)\b/i
const namedPress=/^[Aa]pasarea (?:lui )?(?=[EQ]\b)/
// The key must be a command or the subject of a positive action. For
// example, "E frig", "space station", "right hand" and "pick up" are not
// instructions. A direction in the description of an object is not a key.
const action=/^(?:opens?|closes?|toggle[sd]?|switch(?:es)?|moves?|starts?|advances?|jump[s]?|fire[s]?|shoot[s]?|activates?|loads?|takes?|picks?|collects?|delivers?|docks?|charges?|buys?|sells?|adds?|reduces?|increases?|consumes?|wins?|pregateste|comuta|deschide|inchide|activeaza|porneste|muta|deplaseaza|avanseaza|decoleaza|aterizeaza|sare|trage|ridica|colecteaza|livreaza|incarca|cumpara|vinde|adauga|creste|reduce|consuma|castiga)\b/i

function binding(clause:string){
  const start=clause.match(namedPress)?.[0]??clause.match(prefix)![0]
  const token=clause.slice(start.length).match(key)
  if(!token)return
  const name=token[1]??token[2]??token[3]
  if(!start&&/^[eq]$/.test(name))return
  const phrase=clause.slice(start.length+token[0].length).trim().replace(/^(?:key |arrow )/i,'')
  const imperative=start&&/^(?:to |pentru a )(?!not |avoid |nu |evita )\w+/i.test(phrase)
  if(!imperative&&!action.test(phrase))return
  return aliases[name.toLowerCase()]
}

// Only align a named press when the quoted action agrees. For a denial
// require a matching prerequisite and an explicit negative case as well.
function agreesWithPress(rule:string,clauses:string[],blocked:boolean){
  if(!namedPress.test(rule))return !blocked
  const [positive,...negative]=rule.split(/[.;!?]/)
  const action=positive.replace(namedPress,'').trim()
  const quoted=clauses.map(c=>c.replace(namedPress,''))
  if(!blocked)return quoted.includes(action)
  if(!negative.some(c=>/(?:^|, )(?:comanda|actiunea|apasarea) este blocata$/.test(c.trim())))return false
  if(!/\b(?:numai|doar) /.test(action))return false
  const compact=action.replace(/\b(numai|doar) cand (?!nu )[a-z]+ este /,'$1 ')
  return quoted.includes(action)||quoted.includes(compact)
}

// Reconcile a *proposed* probe only after contract validation, using the
// creator's own source passage and the independent rule label. Never infer
// a binding from variable names, generated code or a passing replay.
export function explicitControl(row:Mechanic):Mechanic{
  if(row.control==='any'||row.control==='idle'||['lost','cycle'].includes(row.effect))return row
  const source=plain(row.quote),rule=plain(row.rule)
  if(ambiguous.test(source)||ambiguous.test(rule))return row
  if(row.effect==='won'&&(!outcome.test(source)||!outcome.test(rule)))return row
  const control=binding(rule)
  if(!control||control===row.control)return row
  const controls=(s:string)=>[...s.matchAll(mentioned)].map(m=>aliases[m[0].replace(/^Arrow/,'').toLowerCase()])
  if(controls(rule).some(key=>key!==control))return row
  // "Q starts the engine, Up takes off, E opens the parachute" contains
  // independent actions. A chord, sequence or an alternative does not.
  const clauses=source.split(/[.,;!?]/).map(c=>c.trim()).filter(Boolean)
  if(!agreesWithPress(rule,clauses,row.effect==='blocked'))return row
  if(clauses.some(c=>controls(c).some(key=>key!==binding(c))))return row
  if(!clauses.some(c=>binding(c)===control&&(row.effect!=='won'||outcome.test(c))))return row
  return {...row,control}
}
