import type {CreativeState} from '../physics'
import type {FreeFrame} from '../free/api'
export type DuoMode='coop'|'versus'|'duel'|'skirmish'|'custom'
export const DUEL_SECONDS=120
export type DuoResult='won'|'lost'|'draw'|0|1
export type RoomStatus={type:'room';seat:0|1;mode:DuoMode;code:string;online:boolean[];phase:'lobby'|'playing'|'paused'|'finished';paired:boolean;series:[number,number,number];teamSeries?:[number,number];cup?:boolean;worldExpires?:number}
export type DuoFrame={type:'frame';frame:CreativeState|FreeFrame|import('./skirmish').Battle;cue:string;stage?:number;source?:number[];spoken?:string;scores:number[];result?:DuoResult}
export const cheers=['Ready!','Follow me','Help!','Nice play','One more?']
export type VoiceRoute='auto'|'relay'|'direct'
export type IceServer={urls:string[];username?:string;credential?:string}
export type VoiceSession={type:'voice';consent:[boolean,boolean];session:string;route?:VoiceRoute;iceServers?:IceServer[];ttl?:number;reason?:string}
export type VoiceNotice=VoiceSession|{type:'signal';kind:'offer'|'answer';session:string;sdp:string}
export type DuoMessage=RoomStatus|DuoFrame|VoiceNotice|{type:'replay';tape:string}|{type:'ping';seat:number;index:number}|{type:'chat';seat:number;text:string}|{type:'error';error:string}
export const DUO_ENGINE=1
