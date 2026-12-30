import type {CreativeProject} from '../creative/types'
import {changeSpec} from './common'
import {mostPlayers} from './crew'
import {buildAction,readAction} from './action'
import {twistModule as actionTwist} from './action/twist'
import {buildPlatform,readPlatform} from './platform'
import {twistModule as platformTwist} from './platform/twist'
import {buildRace,readRace} from './race'
import {twistModule as raceTwist} from './race/twist'
import {buildStory,readStory} from './story'
import {twistModule as storyTwist} from './story/twist'

/**
 * The same game for the players of a room, or nothing when the program was changed by hand and only knows one
 * player. Its own mechanic, colours, keys and light stay. Rooms build it when a round starts, it is never saved.
 */
export function buildParty(project:CreativeProject,crew:number):CreativeProject|undefined{
  if(!project.format||crew<2||crew>mostPlayers)return
  const action=readAction(project)
  if(action)return changeSpec(project,action,readAction,buildAction,actionTwist,crew)
  const platform=readPlatform(project)
  if(platform)return changeSpec(project,platform,readPlatform,buildPlatform,platformTwist,crew)
  const race=readRace(project)
  if(race)return changeSpec(project,race,readRace,buildRace,raceTwist,crew)
  const story=readStory(project)
  if(story)return changeSpec(project,story,readStory,buildStory,storyTwist,crew)
}
/** What a party of this game is: friends against each other, or all for the same goal. */
export function partyKind(project:CreativeProject):'team'|'race'|undefined{
  if(!project.format)return
  const race=readRace(project)
  if(race)return race.goal==='race'||race.goal==='trial'?'race':'team'
  return readAction(project)||readPlatform(project)||readStory(project)?'team':undefined
}
