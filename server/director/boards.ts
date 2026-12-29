import type {Assembly,GameDesign} from '../../src/director/types'
import {aimContract,aimRequest,aimResponse} from './aimBoard'
import {buildContract,buildRequest,buildResponse} from './buildBoard'
import {platformContract,platformRequest,platformResponse} from './platformBoard'
import {compilePursuit,pursuitContract,pursuitRequest} from './pursuit'
import {puzzleContract,puzzleRequest,puzzleResponse} from './puzzleBoard'
import {raceContract,raceRequest,raceResponse} from './raceBoard'
import {storyContract,storyRequest,storyResponse} from './storyBoard'
import {actionContract,actionRequest,actionResponse} from './waveAction'

type Data=Record<string,unknown>
/** What a foundation asks the model for, and how its answer becomes a game. */
export type Board={contract:string;request:(prompt:string,design:GameDesign,repair?:object)=>string;response:(data:Data,title:string,view:'2d'|'3d')=>Data}
export const boards:Record<Assembly,Board>={
  lanePursuit:{contract:pursuitContract,request:pursuitRequest,response:compilePursuit},
  waveAction:{contract:actionContract,request:actionRequest,response:actionResponse},
  puzzleBoard:{contract:puzzleContract,request:puzzleRequest,response:puzzleResponse},
  buildDefend:{contract:buildContract,request:buildRequest,response:buildResponse},
  raceTrack:{contract:raceContract,request:raceRequest,response:raceResponse},
  platformWorld:{contract:platformContract,request:platformRequest,response:platformResponse},
  aimShot:{contract:aimContract,request:aimRequest,response:aimResponse},
  storyWorld:{contract:storyContract,request:storyRequest,response:storyResponse},
}
