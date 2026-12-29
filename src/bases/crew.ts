// The games of the bases for the two to four players of a room. A saved game
// is always the one for a single player: the room builds this version from the
// same description when a round starts, so every change of the creator is in it.
// Each player has a body in s.team and the fields of s.perHero for themselves.
// seat(k) gives player k the turn: s.p, those fields and i are theirs then.
/** What sets the players apart. The first one keeps the colours of the game. */
export const hues=['#4fc3ff','#ffb14a','#7be07b','#e58bff'] as const
export const mostPlayers=hues.length
/** Every player in turn. `continue` in the body goes on with the next one. */
export const everyone=(body:string)=>`for(let k9=0;k9<s.team.length;k9++){\n  seat(k9);\n  ${body}\n}`
/**
 * One body for each player, and the values that every player has alone. `body` is the code of s.p for one
 * player, `ink` its two colours, and `own` maps the name of a value to the code of its first value.
 */
export const teamState=(crew:number,body:string,ink:[string,string],own:Record<string,string>)=>`s.perHero=${JSON.stringify(Object.keys(own))};s.hues=${JSON.stringify(hues.slice(0,crew))};s.team=[];
for(let k9=0;k9<${crew};k9++)s.team.push(${body.slice(0,-1)},id:k9,out:0,gone:0,a9:k9?s.hues[k9]:${ink[0]},b9:${ink[1]},mine:{${Object.entries(own).map(([name,value])=>name+':'+value).join(',')}}});
seat(0);`
/**
 * The tools of a room. `resting` counts the time of a hero who is out: a friend
 * within `reach` brings the hero back sooner, and one whose player left sleeps.
 * `back` is what happens on the return, `away` tells whether hero q is out, and
 * `idle` whether the hero with the turn only looks on. `lost` is what happens
 * when nobody stands any more.
 */
export const crewSource=({reach,back,away='q.out',idle='s.p.out',lost='finish(0)'}:{reach:number;back:string;away?:string;idle?:string;lost?:string})=>`function seat(k){emitEvent('seat',k);}
// The standing hero nearest to a place has the turn now.
function nearest(x,y){
  let far=1000000000,best=s.team[0];
  for(let q of s.team)if(!(${away})){let d=(q.x-x)*(q.x-x)+(q.y-y)*(q.y-y);if(d<far){far=d;best=q;}}
  seat(best.id);
  return best;
}
function standing(){let n=0;for(let q of s.team)if(!q.out)n++;return n;}
// A hero who is out looks on over the shoulder of a friend.
function eyes9(){
  if(${idle})for(let q of s.team)if(!(${away}))return q;
  return s.p;
}
// Something that the whole team did.
function together(key){for(let k=0;k<s.team.length;k++){seat(k);s.did[key]++;}}
function knocked(){
  let p=s.p;
  if(p.out)return;
  p.out=300;
  if(!standing())${lost};else note('P'+(p.id+1)+'  ♥ 0',s.look.danger);
}
function resting(){
  let p=s.p,quick=1;
  if(i.here)p.gone=0;else if(p.gone<90)p.gone++;
  if(p.gone>=90){p.out=max(p.out,30);return true;}
  if(!p.out)return false;
  for(let q of s.team)if(!q.out&&hypot(q.x-p.x,q.y-p.y)<${reach})quick=3;
  p.out=max(0,p.out-quick);
  if(p.out)return true;
  ${back}
  return false;
}`
/** Who else is in the game and how they are. `hearts` is code that reads the hearts of q. */
export const matesSource=(hearts:string,x=14,y=498,away='q.out')=>`function mates(){
  let l=s.look;
  for(let k=0;k<s.team.length;k++){
    let q=s.team[k],x=${x}+k*76;
    rect(x,${y},70,30,k===s.p.id?l.accent:l.panel,14);rect(x+3,${y+3},64,24,l.deep,11);
    circle(x+16,${y+15},9,s.hues[k]);text((k+1)+'',x+16,${y+16},14,'#10121c');
    text(q.gone>=90?'zz':q.out?ceil(q.out/30)+'':${hearts},x+30,${y+16},15,${away}?l.danger:l.ink,'left');
  }
}`
