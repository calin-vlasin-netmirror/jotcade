import { createHash } from 'node:crypto'
import { lstatSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import { preProcessFile } from 'typescript'

// This vocabulary is the only user-facing part of the manifest. Never
// derive release notes from filenames, source text, or environment values.
const areas = [
  ['Studio editor', /\/(?:game-?director\w*|directorStore)\./i],
  ['Game testing', /\/(?:experiments|optimization|CreatorInsights)\./i],
  ['Library and publishing', /\/(?:portable|ExportGame|exportBundle|marketTeams|MarketTools)\./i],
  ['Game player', /\/(?:FamilyArcade|Challenge|playController|Discovery)\./i],
  ['Administration', /\/safety\./i],
  ['Library and publishing', /\/(?:exchange)\./i],
  ['Multiplayer', /\/(?:duo|social)\w*\./i],
  ['Studio editor', /\/(?:production|TeamReview)\./i],
  ['Multiplayer', /^(?:src\/arena\/|server\/(?:staging\/)?arena\w*\.)/i],
  ['Artwork', /\/(?:environment\w*|environment-studio|spatial\w*)\./i],
  ['App updates', /^src\/releases\.|\/(?:app-?version|release-history|app-?releases|deployment)\./i],
  ['Studio chat', /\/(?:chat|chat-?studio|studio(?:Chat|Ideas|Reply|Research)|openaiChat)\./i],
  ['Game testing', /\/(?:playtest|creative(?:Review|Probe|Scenarios)|stage-playtest)/i],
  ['Creative projects', /^(?:src|server)\/creative/],
  ['3D games', /^(?:src\/game3d\/|server\/(?:maze|openai3D)\.)/],
  ['2D games', /^(?:src\/game2d\/|server\/(?:campaign\w*|platformer|openaiWorld|openaiStages|worldMechanics)\.)/],
  ['2D games', /^src\/game\//],
  ['Accounts', /\/(?:account|auth|email|identity|avatar|player-?account|providers|mail-art)/i],
  ['Administration', /\/(?:admin|usage|owner)/i],
  ['Reviews and feedback', /\/(?:reviews?|useReviews|rating|support|gameIssues?)/i],
  ['Library and publishing', /\/(?:games|my-?games|projects|dashboard|library|releases)\./i],
  ['Game player', /\/(?:player|progress|useProgress|save-storage|rooms)\./i],
  ['Studio editor', /\/(?:studio|create)/i],
  ['Game generation', /^server\/(?!staging\/)|\/(?:ai|npc|staging-limits)\./i],
  ['Artwork', /^public\/|\/(?:GameArt|artwork|loadArtwork|ArtStudio|art-studio|artGeneration|heroArt|heroOrders|modelSpec|modelGeneration|ModelPreview)\./i],
]
const aiEntry = 'server/staging/ai.ts'
// Workers loaded by URL and static assets are not TypeScript imports.
const siteEntries = [
  'src/portable.tsx',
  'src/main.tsx', 'server/staging/site.ts', 'src/game2d/simulation.worker.ts',
  'src/creative/creative.worker.ts', 'src/creative/free/free.worker.ts',
  'public/jotcade.svg', 'public/art/coin.svg', 'public/art/covers.webp',
  'public/art/fox.webp', 'public/art/sunset.webp', 'public/art/worlds.webp',
  'public/brand/orbit.webp', 'public/brand/orbit-sm.webp',
  'public/brand/pulse-patrol.webp', 'public/brand/petal-post.webp', 'public/brand/coast-dash.webp',
  'public/brand/pearlbound-hd.webp','src/featured/pearlbound.webp',
  'public/brand/blossom-leap.webp', 'public/brand/moonlit-run.webp', 'public/brand/ember-sprint.webp',
  ...['rooftop-rush','pulse-patrol','petal-post','coast-dash','blossom-leap','moonlit-run','ember-sprint']
    .flatMap(slug=>['public/art/showcase-'+slug+'.webp','public/brand/'+slug+'-hd.webp']),
]
const source = /^(?:src\/(?:game(?:2d(?:\/showcase)?|3d)?\/|creative\/(?:free\/)?|(?:director|graphics|development)\/)?|server\/(?:(?:staging|vision|director)\/)?)[\w-]+(?:\.worker)?\.(?:tsx?|css)$/
const data = new Set(['src/staging-limits.json', 'server/staging/mail-art.json'])

export function releaseAreas(target, root = process.cwd()) {
  if (target !== 'site' && target !== 'ai') throw new Error('Unknown staging target')
  const files = new Map()
  function visit(file) {
    if (files.has(file)) return
    if (!source.test(file) && !data.has(file) && !siteEntries.includes(file)) return
    let path = root
    for (const part of file.split('/')) {
      path = join(path, part)
      const stat = lstatSync(path, { throwIfNoEntry: false })
      if (!stat || (part === posix.basename(file) ? !stat.isFile() : !stat.isDirectory())) return
    }
    const content = file.endsWith('.webp') ? readFileSync(path) : readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
    files.set(file, createHash('sha256').update(content).digest('hex'))
    // The site imports only the request decoder from the AI Worker.
    if (!/\.tsx?$/.test(file) || (target === 'site' && file === aiEntry)) return
    const runtime = content.replace(/^import\s+type\b[^\n]*/gm, '')
    for (const { fileName } of preProcessFile(runtime).importedFiles) {
      if (!fileName.startsWith('.')) continue
      const dependency = posix.join(posix.dirname(file), fileName)
      for (const ext of ['', '.ts', '.tsx']) visit(dependency + ext)
    }
  }
  for (const file of target === 'site' ? siteEntries : [aiEntry]) visit(file)
  const groups = new Map()
  for (const file of [...files.keys()].sort()) {
    const area = areas.find(([, re]) => re.test(file))?.[0] ?? (target === 'ai' ? 'Game generation' : 'Jotcade interface')
    if (!groups.has(area)) groups.set(area, createHash('sha256'))
    groups.get(area).update(file).update('\0').update(files.get(file))
  }
  return Object.fromEntries(Array.from(groups, ([area, hash]) => [area, hash.digest('hex')]))
}
