import { baseConfig, type RunnerConfig } from './game/engine'
import type { WorldSpec } from './game2d/rules'
import { campaignLives } from './game2d/stages'
import { spaceSample, puzzleSample } from './game2d/samples'
import {pearlbound} from './creative/free/pearlbound'
import {creativeWorld} from './creative/world'
import type { ReleaseIdentity } from './projects'

// Bump these when a physics or save-format change makes old progress incompatible.
export const engineVersion = 1
export const schemaVersion = 1
export type GameConfig = RunnerConfig | WorldSpec
export const worldGame = (config: GameConfig): config is WorldSpec => 'kind' in config && config.kind === 'world'
export const gameEngine = (config: GameConfig) => worldGame(config) ? 2 : engineVersion

function ordered(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ordered)
  if (typeof value !== 'object' || value === null) return value
  return Object.keys(value).sort().map(key => [key, ordered((value as Record<string,unknown>)[key])])
}

// Metadata, selected art and the private prompt do not affect the playable course.
// Sorting makes reordered JSON equivalent in Web Crypto and in the Worker.
export function compatibilitySource(config: GameConfig) {
  // Keep the original runner bytes unchanged. World cosmetics and copy never
  // affect deterministic input replay. Keep the rule and object order intact.
  if (worldGame(config)) {
    if(config.arena){
      // Nor do the texts about the heroes and the 3D models that they wear.
      const {theme,studio,cast,modelSlots,...mechanics}=config.arena
      return JSON.stringify(['arena',1,ordered(mechanics)])
    }
    if(config.creative){
      if(config.creative.format)return JSON.stringify(['program',config.creative.version,config.creative.format,
        config.creative.scripts.filter(f=>f.id!=='draw').map(f=>f.source)])
      const logic=config.creative.scripts.flatMap(file=>file.source.split('\n').map(line=>line.trim()))
        .filter(line=>line&&!line.startsWith('//'))
      return JSON.stringify(['creative',config.creative.version,ordered(config.creative.scenes),logic])
    }
    if(config.scene3d?.maze)return JSON.stringify(['maze-fps',1,config.scene3d.seed,ordered(config.scene3d.maze)])
    if(config.stages)return JSON.stringify(['platform-stages',1,campaignLives(config),
      ordered(config.stages.map(({name,theme,environment,...mechanics})=>mechanics)),...(config.shop?['shop-v1']:[]),
      ...(config.quests?['quests-v1']:[]),...(config.npcChat?['npc-chat-v1']:[]),
      ...(config.scene3d?['platform-3d-v1',config.scene3d.route,config.scene3d.seed]:[])])
    const { objects, rules, variables } = config
    return JSON.stringify(['world', gameEngine(config), config.schema, ordered({
        ...(config.mapWidth?{mapWidth:config.mapWidth,mapHeight:config.mapHeight}:{}),
        ...(config.npcChat?{npcChat:true}:{}),
      objects: objects.map(({ color, shape, ...mechanics }) => mechanics), rules, variables,
    })])
  }
  const entries = Object.entries(config).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
  return JSON.stringify([engineVersion, schemaVersion, entries])
}

export type Game<C extends GameConfig = GameConfig> = {
  // Local preview only. The draft and public release intentionally omit usage.
  generation?: { personalRemaining:number; costMicros?:number; unlimited?:boolean; coins?:{used:number;left:number} }
  rating?: import('./reviewTypes').RatingSummary
  title: string
  slug: string
  description: string
  config: C
  art?: number
  kit?: import('./artKits').ArtKit
  artwork?: import('./artwork').Artwork
  preview?: boolean
  premiumEdition?: number
  creator?: string
  support?: import('./supportPage').SupportPage
  shopEnabled?: boolean
  origin?:{owner:string;slug:string;release:number}
  release?: ReleaseIdentity
}

export const demo: Game<RunnerConfig> = {
  title: 'Rooftop Rush', slug: 'rooftop-rush',
  description: 'Jump across rooftops and collect coins.',
  config: baseConfig,
}

export const levels: Game<RunnerConfig>[] = [
  {
    title: 'Coast Dash', slug: 'coast-dash', art: 0,
    description: 'Take a breezy 30-second run above the bay. Fewer gaps, more time to jump.',
    config: { ...baseConfig, speed: 'slow', durationSeconds: 30, obstacles: 'sparse', seed: 7 },
  },
  {
    title: 'Blossom Leap', slug: 'blossom-leap', art: 1,
    description: 'Double jump over the cherry blossoms. Every coin is worth 15 points.',
    config: { ...baseConfig, jumpCount: 2, pointsPerItem: 15, durationSeconds: 45, seed: 23 },
  },
  {
    title: 'Moonlit Run', slug: 'moonlit-run', art: 2,
    description: 'Race past moonlit towers for 90 seconds. Look for the arc of coins at every gap.',
    config: { ...baseConfig, durationSeconds: 90, jumpCount: 2, seed: 83 },
  },
  {
    title: 'Ember Sprint', slug: 'ember-sprint', art: 3,
    description: 'Sprint above the lanterns at top speed. Collect 20 points per coin.',
    config: { ...baseConfig, speed: 'fast', durationSeconds: 45, pointsPerItem: 20, seed: 101 },
  },
]

export const examples: { prompt: string; settings: Partial<RunnerConfig> }[] = [
  { prompt: 'A fox racing across rooftops at sunset', settings: {} },
  { prompt: 'A slow 30-second fox run with fewer gaps', settings: { speed: 'slow', durationSeconds: 30, obstacles: 'sparse' } },
  { prompt: 'A rooftop fox with double jump and 20-point coins', settings: { jumpCount: 2, pointsPerItem: 20 } },
  { prompt: 'A fast 45-second dash across the rooftops', settings: { speed: 'fast', durationSeconds: 45 } },
]

export const worlds:Game<WorldSpec>[] = [
  {slug:'pulse-patrol',config:spaceSample,title:spaceSample.title,description:spaceSample.description},
  {slug:'petal-post',config:puzzleSample,title:puzzleSample.title,description:puzzleSample.description},
]
const reefDive:Game<WorldSpec>={
  slug:'pearlbound',title:pearlbound.title,config:creativeWorld(pearlbound),
  description:'Dive for five pearls, dodge jellyfish and return to the boat before your air runs out.',
}
export const builtins:Game[]=[demo,...worlds,...levels,reefDive]

// Keep the full registry for shared links, saved progress and existing remixes.
// Only the public showcase and recommendations use this shorter playlist.
const unlistedDemos=new Set(['coast-dash','blossom-leap','moonlit-run','ember-sprint'])
export const galleryGames=builtins.filter(game=>!unlistedDemos.has(game.slug))
