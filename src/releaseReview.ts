/** Shared by the publishing panel, My Games and the console. */
export type ReviewTopic='minors'|'sexual'|'hate'|'harassment'|'selfHarm'|'illegal'|'gore'|'size'
export type Finding={topic:ReviewTopic;score:number;sample?:string;picture?:boolean}
export const topicNames:Record<ReviewTopic,string>={
  minors:'sexual content about minors',sexual:'sexual content',hate:'hate',harassment:'harassment',
  selfHarm:'self-harm',illegal:'illegal activity',gore:'graphic violence',size:'more content than the check can read',
}
/**
 * listing: anyone with the link can play. Explore waits for a person.
 * held: the check noticed something, so this version is not live yet.
 * declined: a person said no and gave a reason.
 */
export type ReleaseReview={state:'listing'|'held'|'declined';version:number;visibility:'public'|'unlisted';topics:ReviewTopic[];reason?:string}
/** One line for the console. */
export type ReviewRequest={id:string;title:string;creator:string;path:string|null;version:number;visibility:'public'|'unlisted'
  held:boolean;findings:Finding[];created:number}

export function reviewMessage(r:ReleaseReview){
  if(r.state==='listing')return 'Your game is live for anyone with the link. It joins Explore after a short review, and the link keeps working.'
  const noticed=r.topics.length?' The safety check noticed: '+r.topics.map(t=>topicNames[t]).join(', ')+'.':''
  if(r.state==='held')return 'Version '+r.version+' waits for a review before anyone can play it.'+noticed
  return 'Version '+r.version+' was not approved for '+(r.visibility==='public'?'Explore':'sharing')+'. '+(r.reason?'Reason: '+r.reason.trim().replace(/[.\s]*$/,'')+'. ':'')+'Change the game and publish it again.'
}
