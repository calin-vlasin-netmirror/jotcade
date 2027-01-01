import type { SqlStorage } from '@cloudflare/workers-types'
import {initExchange,exchange,refundWindow} from './exchange'
import {endedLicense} from './marketTeams'
import {usesLicensedObjects} from './studioMarket'
import {initMembership,openClubProjects} from './billing'
import { createHash } from 'node:crypto'
import type { Draft, Project, ReleaseIdentity, Revision, GameCollection } from '../../src/projects'
import { dedicatedEngine } from '../../src/director/engines'
import { isRunnerConfig } from '../../src/game/engine'
import { isWorldSpec, checkWorld } from '../../src/game2d/rules'
import { checkCourse } from '../../src/game/validator'
import { askForReview, creatorReview, dropRequest, initReleases, liveCondition, nextAddress, openRelease, recordRelease, releaseHistory, wasDeclined } from './releases'
import type { Gate, ReleasePolicy } from './moderation'
import { initReviews, summaryFor } from './reviews'
import { checkChatSave, initChat, moveChat, prepareChat, recordDraftTurn, validChat } from './chat'
import {initDirector,directorStore} from './directorStore'
import {initDevelopment,developmentStore,checkpointPlan} from './developmentStore'
import {draftWindow,initVerifiedBuilds,requireReview,trimDraftHistory,verifiedVersion} from './verifiedBuild'
import { galleryGames, worldGame, type GameConfig } from '../../src/catalog'
import type { RatingSummary } from '../../src/reviewTypes'
import {supportURL,type SupportPage} from '../../src/supportPage'
import {initArtwork,ownsArtwork,validArtwork} from './artwork'
import {validKit} from '../../src/artKits'
import {collectionOwner} from '../../src/creatorBrowse'
import {initProjectDirection,rememberAcceptedTurn} from './projectDirection'
import {checkQuickChat,linkQuickChat} from './buildThreads'

// The caller authenticates the owner and runs one request in storage.transactionSync.
// A release points to an immutable revision. Draft edits never move this pointer.
import {initDiscovery} from './discovery'
export function initGames(sql: SqlStorage) {
  sql.exec(`CREATE TABLE IF NOT EXISTS creator_support (
    owner TEXT PRIMARY KEY REFERENCES accounts(username) ON DELETE CASCADE,
    provider TEXT NOT NULL, handle TEXT NOT NULL
  )`)
  sql.exec(`CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, version INTEGER NOT NULL, updated INTEGER NOT NULL,
    public_slug TEXT UNIQUE, slug TEXT UNIQUE, visibility TEXT, live_version INTEGER,
    published INTEGER, plays INTEGER NOT NULL DEFAULT 0
  )`)
  sql.exec('CREATE INDEX IF NOT EXISTS by_creator ON projects(owner, updated DESC)')
  sql.exec('CREATE INDEX IF NOT EXISTS by_visibility ON projects(visibility, published DESC)')
  // Existing projects have no lifecycle row and remain active. Keep a serial
  // across restore and unarchive so an older confirmation cannot be replayed.
  sql.exec(`CREATE TABLE IF NOT EXISTS project_lifecycle (
    project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    archived_at INTEGER, trashed_at INTEGER, serial INTEGER NOT NULL,
    CHECK(archived_at IS NULL OR trashed_at IS NULL)
  )`)
  sql.exec('CREATE INDEX IF NOT EXISTS trash_expiry ON project_lifecycle(trashed_at) WHERE trashed_at IS NOT NULL')
  initChat(sql)
  initProjectDirection(sql)
  initDirector(sql)
  initDevelopment(sql)
  initExchange(sql)
  sql.exec(`CREATE TABLE IF NOT EXISTS blocked_games (
    project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    visibility TEXT NOT NULL, version INTEGER NOT NULL)`)
  sql.exec(`CREATE TABLE IF NOT EXISTS revisions (
    project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    version INTEGER NOT NULL, contents TEXT NOT NULL, PRIMARY KEY (project, version)
  )`)
  initVerifiedBuilds(sql)
  sql.exec(`CREATE TABLE IF NOT EXISTS play_starts (
    project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    round_id TEXT NOT NULL, release_number INTEGER, PRIMARY KEY (project, round_id)
  )`)
  // The original schema counted starts by game only. Keep these unattributed
  // since the release actually played cannot be inferred after an update.
  if (!sql.exec<{ name: string }>('PRAGMA table_info(play_starts)').toArray().some(c => c.name === 'release_number')) {
    sql.exec('ALTER TABLE play_starts ADD COLUMN release_number INTEGER')
  }
  sql.exec('CREATE INDEX IF NOT EXISTS plays_by_release ON play_starts(project,release_number)')
  initReleases(sql)
  initMembership(sql)
  initReviews(sql)
  initArtwork(sql)
  initDiscovery(sql)
}

export function removeUserGames(sql: SqlStorage, username: string) {
  sql.exec('DELETE FROM projects WHERE owner = ?', username)
}

type Row = {
  id: string
  version:number
  archived_at:number|null
  trashed_at:number|null
  serial:number|null
  verified_version:number|null
  review_pending:number
  rating_game: string | null
  public_slug: string | null
  slug: string | null
  visibility: 'public' | 'unlisted' | null
  live_version: number | null
  number: number | null
  compatibility: string | null
  contents: string
  plays: number
}
const ownerQuery = `SELECT p.id, p.version, p.public_slug, p.slug, p.visibility, p.live_version, p.plays, r.contents,
  l.archived_at, l.trashed_at, l.serial,
  (SELECT version FROM verified_builds WHERE project=p.id) AS verified_version,
  EXISTS(SELECT 1 FROM pending_reviews WHERE project=p.id AND version=p.version) AS review_pending,
  g.number, g.compatibility,
  (SELECT game_id FROM game_identities WHERE project=p.id AND p.visibility='public'
    AND NOT EXISTS(SELECT 1 FROM blocked_games b WHERE b.project=p.id)) AS rating_game
  FROM projects p JOIN revisions r ON p.id=r.project AND p.version=r.version
  LEFT JOIN project_lifecycle l ON l.project=p.id
  LEFT JOIN game_releases g ON ${liveCondition} WHERE p.owner=?`

function privateProject(sql: SqlStorage, row: Row): Project {
  const live = row.visibility && row.slug && row.live_version && row.number && row.compatibility
    ? { visibility: row.visibility, path: '/play/' + row.slug, version: row.live_version,
      number: row.number, compatibility: row.compatibility }
    : null
  return { ...JSON.parse(row.contents) as Revision, id: row.id, plays: row.plays, live,
    verifiedVersion:row.verified_version??undefined, reviewPending:row.review_pending?true:undefined, review:creatorReview(sql,row.id),
    ...(live && row.rating_game ? {rating: summaryFor(sql, row.rating_game)} : {}) }
}

const releaseQuery = `SELECT p.id AS source, p.owner, p.slug, p.visibility, r.contents, i.game_id, g.number, g.compatibility,
  g.engine, g.schema_version FROM projects p
  JOIN game_identities i ON i.project=p.id JOIN game_releases g ON ${liveCondition}
  JOIN revisions r ON p.id=r.project AND p.live_version=r.version
    AND NOT EXISTS (SELECT 1 FROM blocked_games b WHERE b.project=p.id)`
type Playable = {
  source:string
  visibility: 'public' | 'unlisted'
  owner: string; slug: string; contents: string; game_id: string
  number: number; compatibility: string; engine: number; schema_version: number
}
function playerGame(sql: SqlStorage, row: Playable, ratings: boolean) {
  // Explicit public projection. A revision also contains the private prompt and timestamps.
  const { title, description, config, art, artwork, kit } = JSON.parse(row.contents) as Revision
  // Only playable files cross the public boundary. Developer memory is private.
  if(worldGame(config)&&config.creative)config.creative.memory=''
  const release: ReleaseIdentity = {
    gameId: row.game_id, number: row.number, compatibility: row.compatibility,
    engine: row.engine, schema: row.schema_version,
  }
  const origin=sql.exec<{owner:string;slug:string;release:number}>(`SELECT p.owner,p.slug,o.release
    FROM discover_origins o JOIN projects p ON p.id=o.source WHERE o.project=? AND p.visibility='public'
    AND NOT EXISTS(SELECT 1 FROM blocked_games WHERE project=p.id)`,row.source).toArray()[0]
  const support=sql.exec<SupportPage>('SELECT provider,handle FROM creator_support WHERE owner=?',row.owner).toArray()[0]
  return { title, description, config, art, artwork, kit, slug: row.slug, creator: row.owner, release,...(support?{support}:{}),
    ...(origin?{origin}:{}),
    // Existing buyers still need premium snapshots and the membership portal after delisting.
    // A paid frame or pass keeps the shop open until its refund window closes.
    ...(row.visibility==='public'&&sql.exec(`SELECT 1 FROM lab_offer o JOIN projects p ON p.id=o.project
      WHERE p.slug=? AND (o.kind='premium' OR (o.kind IN ('frame','pass') AND (p.live_version=o.version AND o.active=1
        OR EXISTS(SELECT 1 FROM lab_order t WHERE t.offer=o.id AND t.gross>0 AND t.created>=?))))
      UNION ALL SELECT 1 FROM lab_member WHERE game=? AND customer IS NOT NULL AND subscription IS NOT NULL
      AND state NOT IN ('deleted','expired') LIMIT 1`,row.slug,Date.now()-refundWindow,row.game_id).toArray().length?{shopEnabled:true}:{}),
    ...(ratings && row.visibility==='public' ? {rating:summaryFor(sql,row.game_id)} : {}) }
}

function playable(sql: SqlStorage, slug: string, ratings = false) {
  const row = sql.exec<Playable>(releaseQuery + ' WHERE p.slug=?', slug).toArray()[0] ??
    // A link shared before the game joined Explore.
    (slug.startsWith('u/') ? sql.exec<Playable>(releaseQuery + ` JOIN moved_links m ON m.project=p.id
      WHERE m.old=? AND p.visibility='public'`, slug).toArray()[0] : undefined)
  return row ? playerGame(sql,row,ratings) : null
}

export function resolveRelease(sql: SqlStorage, slug: string): { release: ReleaseIdentity; config: GameConfig } | null {
  const game = playable(sql, slug)
  return game ? { release: game.release, config: game.config } : null
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseDraft(value: unknown): Draft | null {
  if (!object(value)) return null
  const { title, description, prompt, config, art, artwork, kit } = value
  if (typeof title !== 'string' || !title.trim() || title.length > 60 ||
      typeof description !== 'string' || description.length > 180 ||
      /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>]/.test(title + description.replace(/[\r\n\t]/g, '')) ||
      typeof prompt !== 'string' || (!isRunnerConfig(config) && !isWorldSpec(config)) ||
      prompt.length > (dedicatedEngine(config)||worldGame(config)&&config.creative?.format?MAX_CLOUD_BRIEF:
        worldGame(config)&&(config.creative||config.arena)?2400:500) ||
      (worldGame(config) && art !== undefined) ||
      (art !== undefined && (typeof art !== 'number' || !Number.isInteger(art) || art < 0 || art > 3))) return null
  if (!validArtwork(artwork,config) || !validKit(kit,config)) return null
  return { title: title.trim(), description: description.trim(), prompt, config, art, artwork, kit }
}

function failure(status: number, error: string) {
  return Response.json({ error }, { status })
}
import {MAX_CLOUD_BRIEF} from '../../src/director/types'
import {releaseRisk} from './safety'
function playableDraft(config:GameConfig) {
  return worldGame(config) ? checkWorld(config).ok : checkCourse(config).ok
}

// Load and check the exact saved revision in the same transaction as the
// generation reservation. Never send titles, private prompts or links to AI.
export function editSnapshot(sql: SqlStorage, owner: string, projectId: string, version: number) {
  const row = sql.exec<{ version: number; contents: string }>(`SELECT p.version, r.contents
    FROM projects p JOIN revisions r ON r.project=p.id AND r.version=p.version
    WHERE p.owner=? AND p.id=? AND NOT EXISTS (
      SELECT 1 FROM project_lifecycle WHERE project=p.id AND trashed_at IS NOT NULL
    )`, owner, projectId).toArray()[0]
  if (!row) return failure(404, 'Game not found.')
  if (row.version !== version) return failure(409, 'Your draft changed. Reload the latest version before asking for an edit.')
  const draft = parseDraft(JSON.parse(row.contents))
  if (!draft) return failure(422, 'This draft cannot be edited with AI. Try restoring an earlier version.')
  return { config: draft.config, art: draft.art ?? null }
}

function saveRevision(sql: SqlStorage, id: string, revision: Revision) {
  sql.exec('INSERT INTO revisions(project,version,contents) VALUES(?,?,?)', id, revision.version, JSON.stringify(revision))
  for (const asset of Object.values(revision.artwork??{}))
    // Two heroes can share one picture.
    sql.exec('INSERT OR IGNORE INTO art_refs VALUES(?,?,?)',asset,id,revision.version)
  trimDraftHistory(sql,id,revision.version)
}

function play(sql: SqlStorage, slug: string, method: string, body: unknown) {
  const game = playable(sql, slug, method==='GET')
  if (!game) return failure(404, 'This game is unavailable.')
  if (method === 'GET') return Response.json({ game })
  if (!object(body) || typeof body.round !== 'string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.round)) {
    return failure(400, 'Invalid round.')
  }
  const round = body.round.toLowerCase()
  // A retry or resumed round may reference the previous release after a
  // compatible update. Never move an existing round to a new release.
  if (body.release !== undefined && body.release !== game.release.number) {
    const counted = sql.exec(`SELECT 1 FROM play_starts s JOIN projects p ON p.id=s.project
      WHERE p.slug=? AND s.round_id=?`, slug, round).toArray().length
    if (counted) return Response.json({ ok: true })
    if (typeof body.release !== 'number' || !Number.isSafeInteger(body.release) || body.release < 1) {
      return failure(400, 'Invalid release.')
    }
    return failure(409, 'The game changed. Reload to play its latest release.')
  }
  const start = sql.exec(`INSERT OR IGNORE INTO play_starts(project,round_id,release_number)
    SELECT id, ?, ? FROM projects WHERE slug=?`, round, game.release.number, slug)
  if (start.rowsWritten) sql.exec('UPDATE projects SET plays=plays+1 WHERE slug=?', slug)
  return Response.json({ ok: true })
}

const retentionMs=30*24*60*60*1000
export const projectLimit=50
const actions=['rename','duplicate','archive','unarchive','trash','restore','delete']
const clubHold=()=>failure(409,'This game has a pending Club checkout or subscription. Keep its public link available until checkouts expire and subscriptions end.')
function hasClub(db:SqlStorage,id:string,now:number){
  return !!db.exec(openClubProjects+' AND i.project=? LIMIT 1',now-3600000,id).toArray().length
}

export function projectCount(db:SqlStorage,owner:string) {
  return db.exec<{n:number}>(`SELECT count(*) AS n FROM projects p
    LEFT JOIN project_lifecycle l ON l.project=p.id
    WHERE p.owner=? AND l.trashed_at IS NULL`,owner).one().n
}

// A project chat starts before a project exists, so its thread ID cannot
// reference projects through a foreign key. All other game records cascade
// from projects or its stable game identity, including old cloud save slots.
function eraseProject(db:SqlStorage,id:string) {
  db.exec('DELETE FROM studio_chats WHERE id=?',id)
  db.exec('DELETE FROM projects WHERE id=?',id)
}

export function nextGameExpiry(db:SqlStorage) {
  // A late subscription event may protect an already-trashed project. Do
  // not repeatedly fire the alarm for a project that cannot yet be purged.
  const at=db.exec<{at:number|null}>(`SELECT min(trashed_at) AS at FROM project_lifecycle WHERE trashed_at IS NOT NULL
    AND project NOT IN (${openClubProjects})`,Date.now()-3600000).one().at
  return at===null ? null : at+retentionMs
}

export function purgeExpiredGames(db:SqlStorage,now:number) {
  const expired=db.exec<{project:string}>(`SELECT project FROM project_lifecycle WHERE trashed_at<=?
    AND project NOT IN (${openClubProjects}) ORDER BY trashed_at LIMIT 50`,now-retentionMs,now-3600000).toArray()
  for(const {project} of expired)eraseProject(db,project)
  return expired.length
}

// A confirmation binds to the exact draft, publication and management state.
// Changes in play count alone should not interrupt the creator.
type State=Pick<Row,'id'|'version'|'number'|'slug'|'serial'>
function manageToken(row:State) {
  return createHash('sha256').update(JSON.stringify([row.id,row.version,row.number,row.slug,row.serial])).digest('hex')
}

function collection(db:SqlStorage,owner:string,now:number) {
  const rows=db.exec<Row>(ownerQuery+' AND l.trashed_at IS NULL ORDER BY p.updated DESC',owner).toArray()
  const games=rows.map(row=>({...privateProject(db,row),token:manageToken(row),archivedAt:row.archived_at}))
  // Avoid loading full revision snapshots for the trash list.
  const trash=db.exec<{id:string;version:number;title:string;trashed_at:number;plays:number;serial:number}>(
    `SELECT p.id,p.version,p.plays,l.trashed_at,l.serial,json_extract(r.contents,'$.title') title
    FROM projects p JOIN project_lifecycle l ON l.project=p.id
    JOIN revisions r ON r.project=p.id AND r.version=p.version
    WHERE p.owner=? AND l.trashed_at>? ORDER BY l.trashed_at DESC,p.id`,owner,now-retentionMs)
    .toArray().map(({id,title,version,plays,serial,trashed_at:trashedAt})=>({
      id,title,version,plays,trashedAt,expiresAt:trashedAt+retentionMs,
      token:manageToken({id,version,serial,number:null,slug:null}),
    }))
  return Response.json({games,trash} satisfies GameCollection)
}

function manage(db:SqlStorage,owner:string,method:string,body:unknown) {
  const now=Date.now()
  if(method==='GET')return collection(db,owner,now)
  const invalid=()=>failure(400,'Choose a valid action and up to 50 games.')
  if(!object(body))return invalid()
  const {action,targets,title,confirm}=body
  if(typeof action!=='string'||!actions.includes(action)||!Array.isArray(targets)||
     !targets.length||targets.length>50)return invalid()
  const single=action==='rename'||action==='duplicate'
  if((single && targets.length!==1) || (action==='delete' && confirm!=='DELETE') ||
     Object.keys(body).some(k=>k!=='action' && k!=='targets' && !(single && k==='title') && !(action==='delete' && k==='confirm')))return invalid()
  if((action==='rename'||title!==undefined) &&
    (typeof title!=='string'||!title.trim()||title.length>60||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>]/.test(title)))
    return failure(400,'Enter a game title of 1 to 60 characters.')
  const selected:Row[]=[]
  const seen=new Set<string>()
  // Returning a 4xx response does not roll back transactionSync. Validate
  // the complete selection before modifying even the first item.
  for(const target of targets) {
    if(!object(target)||Object.keys(target).length!==2||typeof target.id!=='string'||
       !/^[a-f0-9-]{36}$/.test(target.id)||typeof target.token!=='string'||seen.has(target.id))return invalid()
    seen.add(target.id)
    const row=db.exec<Row>(ownerQuery+' AND p.id=?',owner,target.id).toArray()[0]
    if(!row || (row.trashed_at!==null && row.trashed_at<=now-retentionMs))return failure(404,'Game not found.')
    if(target.token!==manageToken(row) || (row.trashed_at!==null)!==(action==='restore'||action==='delete') ||
       (action==='archive' && row.archived_at!==null) || (action==='unarchive' && row.archived_at===null))
      return failure(409,'The selection changed. Refresh My Games and try again.')
    if((action==='trash'||action==='delete')&&hasClub(db,row.id,now))return clubHold()
    selected.push(row)
  }
  if((action==='restore'||action==='duplicate') && projectCount(db,owner)+selected.length>projectLimit)
    return failure(409,'Move a game to Trash first. You can keep up to 50 active and archived games combined.')
  for(const row of selected){
    const {id}=row
    if(action==='delete'){
      eraseProject(db,id)
      continue
    }
    if(single){
      const current=JSON.parse(row.contents) as Revision
        const name=typeof title==='string'?title.trim():current.title.slice(0,53).replace(/[\uD800-\uDBFF]$/,'').trimEnd()+' (copy)'
      const draft=parseDraft({...current,title:name})
      if(!draft)return failure(400,'Check the game title and settings.')
      if(action==='duplicate'){
        const copy=crypto.randomUUID()
        db.exec('INSERT INTO projects(id,owner,version,updated) VALUES(?,?,1,?)',copy,owner,now)
        saveRevision(db,copy,{...draft,version:1,updated:now})
        if(row.review_pending)requireReview(db,copy,1)
        db.exec('INSERT INTO discover_origins SELECT ?,source,release FROM discover_origins WHERE project=?',copy,row.id)
        db.exec('INSERT INTO lab_copy_license SELECT ?,offer,ended FROM lab_copy_license WHERE project=?',copy,row.id)
      }else if(draft.title!==current.title){
        db.exec('UPDATE projects SET version=version+1,updated=? WHERE id=?',now,id)
        saveRevision(db,id,{...draft,version:row.version+1,updated:now})
        if(row.review_pending)requireReview(db,id,row.version+1)
      }
      continue
    }
    if(action==='trash'){
      // Withdraw in the same transaction. A restore never exposes a former
      // public or unlisted release without an explicit publish.
      db.exec('UPDATE projects SET live_version=NULL,visibility=NULL,slug=NULL,published=NULL WHERE id=?',id)
      dropRequest(db,id)
    }
    db.exec(`INSERT INTO project_lifecycle(project,archived_at,trashed_at,serial) VALUES(?,?,?,1)
      ON CONFLICT(project) DO UPDATE SET archived_at=excluded.archived_at,
        trashed_at=excluded.trashed_at,serial=project_lifecycle.serial+1`,
      id,action==='archive'?now:null,action==='trash'?now:null)
  }
  return collection(db,owner,now)
}

export function marketFork(sql:SqlStorage,username:string){
  return (value:Draft)=>{
    const draft=parseDraft(value)
    if(!draft)return failure(409,'This template is incompatible with the current version.')
    if(projectCount(sql,username)>=projectLimit)return failure(409,'Make space in My Games first.')
    const id=crypto.randomUUID(),updated=Date.now()
    sql.exec('INSERT INTO projects(id,owner,version,updated) VALUES(?,?,1,?)',id,username,updated)
    saveRevision(sql,id,{...draft,version:1,updated})
    return id
  }
}
export function games(sql: SqlStorage, method: string, path: string, body: unknown, username: string | null,marketEnabled=false,newId?:string,
  policy:ReleasePolicy={active:false,approval:'all'},gate?:Gate): Response {
  if (method !== 'GET' && method !== 'POST') return failure(405, 'Method not allowed.')
  const player = /^\/api\/play\/([a-z0-9-]{1,64}|u\/[a-f0-9]{32})$/.exec(path)
  if (player) return play(sql, player[1], method, body)
  const creator=collectionOwner(path)
  if ((path === '/api/explore'||creator) && method === 'GET') {
    // Scope before applying the shared feed limit. The gallery and its
    // activity controls must reference the same currently public releases.
    const rows = sql.exec<Playable>(releaseQuery + ` WHERE p.visibility='public'
      AND NOT EXISTS(SELECT 1 FROM user_limits WHERE username=p.owner AND suspended=1)
      AND NOT EXISTS(SELECT 1 FROM project_lifecycle WHERE project=p.id AND trashed_at IS NOT NULL)`+
      (creator?' AND p.owner=?':'')+' ORDER BY p.published DESC,p.id LIMIT 100',...(creator?[creator]:[]))
    if(creator)return Response.json({games:rows.toArray().map(row=>playerGame(sql,row,true))})
    const builtinRatings: Record<string,RatingSummary> = {}
    for (const {slug} of galleryGames) {
      const summary = summaryFor(sql, 'builtin-' + slug)
      if (summary.count) builtinRatings[slug] = summary
    }
    return Response.json({ games: rows.toArray().map(row=>playerGame(sql,row,true)),
      ...(Object.keys(builtinRatings).length ? {builtinRatings} : {}) })
  }
  if (!username) return failure(401, 'Log in to access your games.')
  if(path==='/api/games/remix'&&method==='POST'&&object(body)){
    if(typeof body.slug!=='string'||typeof body.release!=='number')return failure(400,'Choose a public release.')
    const source=sql.exec<Playable>(releaseQuery+
      ` JOIN discover_settings d ON d.project=p.id AND d.remix=1 AND d.release=g.number
       WHERE p.slug=? AND p.visibility='public' AND g.number=? AND p.owner<>?
       AND NOT EXISTS(SELECT 1 FROM user_limits WHERE suspended=1 AND username IN (p.owner,?))`,
      body.slug,body.release,username,username).toArray()[0]
    if(!source)return failure(409,'This release is no longer available for remix.')
    if(projectCount(sql,username)>=projectLimit)return failure(409,'Make space in My Games first.')
    const game=playerGame(sql,source,false)
    if(usesLicensedObjects(game))return failure(409,'This game uses licensed 3D items, so it cannot be remixed.')
    // Use the same public projection as play, with no owned artwork, prompt, memory or chat.
    const draft=parseDraft({...game,artwork:undefined,prompt:'',title:game.title.slice(0,52).replace(/[\uD800-\uDBFF]$/,'')+' · Remix'})
    if(!draft)return failure(409,'This template is incompatible.')
    const id=crypto.randomUUID(),updated=Date.now()
    sql.exec('INSERT INTO projects(id,owner,version,updated) VALUES(?,?,1,?)',id,username,updated)
    sql.exec('INSERT INTO discover_origins VALUES(?,?,?)',id,source.source,source.number)
    saveRevision(sql,id,{...draft,version:1,updated})
    return Response.json({id})
  }
  if(path==='/api/games/exchange' && method==='POST' && object(body)){
    return exchange(sql,username,body,Date.now(),marketFork(sql,username),{enabled:marketEnabled})
  }
  if (path==='/api/games/support') {
    if(method==='POST'){
      if(!object(body))return failure(400,'Invalid support page.')
      if(body.remove===true)sql.exec('DELETE FROM creator_support WHERE owner=?',username)
      else if(supportURL(body))sql.exec('INSERT OR REPLACE INTO creator_support(owner,provider,handle) VALUES(?,?,?)',username,body.provider,body.handle)
      else return failure(400,'Enter your creator handle without a URL.')
    }
    return Response.json({support:sql.exec<SupportPage>('SELECT provider,handle FROM creator_support WHERE owner=?',username).toArray()[0]??null})
  }
  if (path==='/api/games/manage') return manage(sql,username,method,body)
  const read = (id: string) => sql.exec<Row>(ownerQuery + ' AND p.id=? AND l.trashed_at IS NULL', username, id).toArray()[0]
  const own = (row: Row): Project => ({ ...privateProject(sql, row),
    ...(policy.active && policy.approval === 'all' && row.visibility !== 'public' ? { joinsAfterReview: true } : {}) })
  const result = (id: string) => Response.json({ game: own(read(id)) })
  const invalid = () => failure(400, 'Check the title, description and game settings.')
  if (path === '/api/games') {
    if (method === 'GET') {
      const rows = sql.exec<Row>(ownerQuery + ' AND l.trashed_at IS NULL AND l.archived_at IS NULL ORDER BY p.updated DESC LIMIT 50', username)
      return Response.json({ games: rows.toArray().map(row=>privateProject(sql,row)) })
    }
    if (!object(body)) return invalid()
    const draft = parseDraft(body.draft)
    if (!draft || !ownsArtwork(sql,username,draft.artwork)) return invalid()
    const count = projectCount(sql,username)
    if (count >= projectLimit) return failure(409, 'You have reached the staging limit of 50 games.')
    if(body.chatCursor!==undefined && body.chatThread===undefined)return invalid()
    const id = newId ?? crypto.randomUUID()
    const error=checkpointPlan(sql,id,1,body.development)
    if(error)return error
    if (body.chatThread!==undefined) {
      if(typeof body.chatThread==='string'){
        const conflict=checkQuickChat(sql,username,body.chatThread)
        if(conflict)return conflict
      }
      const error=moveChat(sql,username,body.chatThread,id,body.chatCursor)
      if (error) return error
      linkQuickChat(sql,body.chatThread as string,id)
    }
    const updated = Date.now()
    sql.exec('INSERT INTO projects(id,owner,version,updated) VALUES(?,?,1,?)', id, username, updated)
    saveRevision(sql, id, { ...draft, version: 1, updated })
    if(body.chatThread!==undefined)rememberAcceptedTurn(sql,id,1)
    if(body.development)developmentStore(sql,id,1,body.development)
    return result(id)
  }

  const match = /^\/api\/games\/([a-f0-9-]{36})(?:\/(history|releases|publish|unpublish|rollback|director|development))?$/.exec(path)
  const row = match && read(match[1])
  if (!row) return failure(404, 'Game not found.')
  const { id } = row
  const action = match[2]
  const project = privateProject(sql,row)
  if(action==='director')return directorStore(sql,id,project.version,method==='POST'?body:undefined)
  if(action==='development')return developmentStore(sql,id,project.version,method==='POST'?body:undefined)
  if (method === 'GET' && !action) return Response.json({ game: own(row) })
  if (method === 'GET' && action === 'releases') return Response.json({ releases: releaseHistory(sql, id) })
  if (method === 'GET' && action === 'history') {
    const verified = verifiedVersion(sql,id)
    const versions = sql.exec<{ contents: string }>(
      `SELECT contents FROM revisions WHERE project=? AND (version>? OR version IN (?,?))
        ORDER BY version DESC LIMIT ?`, id, project.version - draftWindow, row.live_version, verified??null, draftWindow+2)
    return Response.json({ verifiedVersion:verified, versions: versions.toArray().map(v => JSON.parse(v.contents)) })
  }
  if (method !== 'POST' || action === 'history' || action === 'releases') return failure(405, 'Method not allowed.')
  if (!object(body) || body.version !== project.version) {
    return failure(409, 'This draft changed. Reload it before trying again.')
  }
  if ((action === 'rollback' || body.expectedRelease !== undefined) && body.expectedRelease !== row.number) {
    return failure(409, 'The live release changed. Reload before trying again.')
  }
  if (!action) {
    const change=body.localChange
    if((change!==undefined||body.chatCursor!==undefined)){
      const conflict=checkQuickChat(sql,username,id)
      if(conflict)return conflict
    }
    if(change!==undefined){
      if(!object(change)||typeof change.prompt!=='string'||!change.prompt.trim()||change.prompt.length>2400||
        body.chatCursor!==undefined)return invalid()
      const chat={thread:id,action:'build',after:change.after}
      if(!validChat(chat))return invalid()
      const result=prepareChat(sql,username,chat,id,true,true)
      if(result instanceof Response)return result
      const conflict=checkChatSave(sql,username,id)
      if(conflict)return conflict
    }
    if(body.chatCursor!==undefined){
      const conflict=checkChatSave(sql,username,id,body.chatCursor,project.version)
      if(conflict)return conflict
    }
    const draft = parseDraft(body.draft)
    if (!draft || !ownsArtwork(sql,username,draft.artwork)) return invalid()
    const version = project.version + 1
    const error=checkpointPlan(sql,id,version,body.development)
    if(error)return error
    const updated = Date.now()
    sql.exec('UPDATE projects SET version=?, updated=? WHERE id=?', version, updated, id)
    saveRevision(sql, id, { ...draft, version, updated })
    if(change!==undefined){
      sql.exec("INSERT OR IGNORE INTO studio_chats(id,owner,request) VALUES(?,?,'')",id,username)
      recordDraftTurn(sql,id,(change as {prompt:string}).prompt.trim(),version)
    }
    if((change!==undefined||body.chatCursor!==undefined))rememberAcceptedTurn(sql,id,version)
    // A local keyboard or presentation edit cannot clear an unfinished review.
    if(project.reviewPending && (change!==undefined||JSON.stringify(project.config)===JSON.stringify(draft.config)))
      requireReview(sql,id,version)
    if(body.development)developmentStore(sql,id,version,body.development)
  } else if (action === 'unpublish') {
    if(hasClub(sql,id,Date.now()))return clubHold()
    dropRequest(sql,id)
    sql.exec('UPDATE projects SET live_version=NULL,visibility=NULL,slug=NULL,published=NULL WHERE id=?', id)
  } else {
    if (sql.exec('SELECT 1 FROM blocked_games WHERE project=?',id).toArray().length) {
      return failure(403,'Publishing is disabled for this game pending moderation.')
    }
    const { changelog = '' } = body
    if (typeof changelog !== 'string' || changelog.length > 280 ||
        /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>]/.test(changelog.replace(/[\r\n\t]/g, ''))) {
      return failure(400, 'Use up to 280 characters of plain text for release notes.')
    }
    if (action === 'rollback') {
      if (!project.live) return failure(409, 'Publish the game before rolling back a release.')
      if (typeof body.number !== 'number' || !Number.isSafeInteger(body.number) || body.number < 1) {
        return failure(400, 'Choose an earlier release.')
      }
      if (body.number === project.live.number) return Response.json({ game: project })
      const target = releaseHistory(sql, id, body.number)[0]
      if (!target) return failure(404, 'Release not found.')
      const unsafe=releaseRisk(target.snapshot,changelog)
      if(unsafe)return failure(422,unsafe)
      if(endedLicense(sql,id,target.version))return failure(409,'This release uses a refunded marketplace purchase.')
      if(wasDeclined(sql,id,target.version,project.live.visibility))return failure(409,'This version was not approved. Choose another release.')
      if (!parseDraft(target.snapshot) || !playableDraft(target.snapshot.config)) {
        return failure(422, 'This release could not be validated. Your current game is still live.')
      }
      const published = Date.now()
      recordRelease(sql, {
        project: id, snapshot: target.snapshot, published, visibility: project.live.visibility,
        changelog: changelog.trim() || 'Restored release ' + target.number + '.', restoredFrom: target.number,
      })
      // Keep the current visibility, link and working draft, even if the target
      // was originally published under different sharing settings.
      sql.exec('UPDATE projects SET live_version=?, published=? WHERE id=?', target.version, published, id)
      return result(id)
    }
    const { visibility, rotate } = body
    if(!rotate&&project.reviewPending)
      return failure(409,'This draft is playable privately. Finish the browser review in AI Game Developer before publishing.')
    const warning=releaseRisk(project,changelog)
    if(warning)return failure(422,warning)
    if(endedLicense(sql,id,project.version))return failure(409,'A marketplace license is missing or refunded. Keep this copy private or remove the affected assets.')
    if ((visibility !== 'public' && visibility !== 'unlisted') ||
        (rotate !== undefined && typeof rotate !== 'boolean')) return failure(400, 'Choose a visibility.')
    if (rotate) {
      if (visibility !== 'unlisted' || row.visibility !== 'unlisted' ||
          (body.previousPath !== undefined && body.previousPath !== project.live?.path)) {
        return failure(409, 'This link is no longer active. Reload your game.')
      }
    } else if (row.visibility === visibility && row.live_version === project.version) {
      if (project.review && project.review.state !== 'declined') dropRequest(sql,id)
      return result(id)
    } else if (!playableDraft(project.config)) {
      if(worldGame(project.config))return failure(422, 'This game failed its simulation check. Adjust the rules and try again.')
      return failure(422, 'The test player could not finish this level. Change the settings and try again.')
    }
    const now = Date.now()
    let shown: 'public' | 'unlisted' = visibility
    if (policy.active && !rotate) {
      // No path may publish a version that was not checked.
      if (gate?.version !== project.version) return failure(503, 'The safety check did not run. Nothing was published. Try again.')
      if (wasDeclined(sql, id, project.version, visibility))
        return failure(409, 'This version was not approved. Change the game before you publish it again.')
      const noticed = gate.findings.length > 0 && !gate.approved
      const joins = visibility === 'public' && row.visibility !== 'public' && policy.approval === 'all' && !gate.approved && !gate.trusted
      if (noticed || joins)
        askForReview(sql, id, { version: project.version, visibility, changelog, live: !noticed, hash: gate.hash, findings: gate.findings }, now)
      else dropRequest(sql, id)
      if (noticed) return result(id)
      if (joins) shown = 'unlisted'
    }
    const address = nextAddress(sql, id, project.title, shown, rotate === true)
    if(address.moved&&hasClub(sql,id,now))return clubHold()
    openRelease(sql, id, project, shown, address, changelog, now, rotate === true)
  }
  return result(id)
}
