import {scenery} from '../looks'
import {pick,quote,say,setup} from '../shared'
import type {Kit,Question} from '../types'

export const starterQuestions:Question[]=[
  {q:'Which planet is closest to the Sun?',a:['Mercury','Venus','Mars','Earth'],right:0},
  {q:'How many sides does a hexagon have?',a:['Five','Six','Seven','Eight'],right:1},
  {q:'Which ocean is the largest?',a:['Atlantic','Indian','Pacific','Arctic'],right:2},
  {q:'What do bees make?',a:['Honey','Silk','Milk','Pearls'],right:0},
  {q:'Which animal is the tallest?',a:['Elephant','Ostrich','Camel','Giraffe'],right:3},
  {q:'How many minutes are in two hours?',a:['100','120','140','160'],right:1},
]
// Estimate line breaks before the program is built. Scripts have no text measurement.
export function wrap(value:string,limit:number,lines:number){
  const out=['']
  for(const word of value.trim().split(/\s+/)){
    const line=out[out.length-1]
    if(line&&line.length+1+word.length>limit)out.push(word)
    else out[out.length-1]=line?line+' '+word:word
  }
  if(out.length<=lines)return out
  return [...out.slice(0,lines-1),out.slice(lines-1).join(' ')]
}
export const quizKit:Kit={
  id:'quiz',name:'Quiz',pitch:'Your own questions. Fast correct answers score double.',
  objective:say('Pick the right answer. The faster you are, the more points you get.',
    'Alege răspunsul corect. Cu cât ești mai rapid, cu atât primești mai mult.'),
  controls:'Tap, or arrows and Space',seconds:90,
  goal:(level,_,spec)=>Math.round(spec.questions.length*pick(level,80,100,120)/10)*10,
  roles:{},
  begin:'i.tap||i.pressA||i.pressLeft||i.pressRight||i.pressUp||i.pressDown',
  build(spec){
    const cards=spec.questions.map(({q,a,right})=>{
      const lines=wrap(q,46,3)
      return {q:lines,z:Math.max(...lines.map(l=>l.length))>50?24:lines.length>2?27:30,a:a.map(v=>wrap(v,28,2)),r:right}
    })
    return {init:`${setup(spec,spec.goal)}
s.quiz=${JSON.stringify(cards).replace(/[\u2028\u2029]/g,' ')};
s.deck=[]; s.order=[0,1,2,3]; s.n=0; s.at=0; s.keys=false; s.picked=-1; s.wait=0; s.shown=0; s.right=0;
for(let k=0;k<s.quiz.length;k++)s.deck.push(k);
s.order=s.quiz[0].a.map((v,k)=>k);`,
    update:`let run=kitRun();
if(run===2){shuffle(s.deck);ask();}
if(run){
  s.shown++;
  let q=s.quiz[s.deck[s.n]],count=q.a.length;
  if(s.wait>0){
    s.wait--;
    if(s.wait===0){
      if(s.n+1>=s.quiz.length)kitEnd();
      else{s.n++;ask();}
    }
  }else{
    if(i.pressLeft||i.pressRight||i.pressUp||i.pressDown)s.keys=true;
    if(i.tap)s.keys=false;
    let next=s.at+i.pressRight-i.pressLeft+(i.pressDown-i.pressUp)*2;
    if(next>=0&&next<count)s.at=next;
    let hit=-1;
    if(run===1&&i.tap){
      for(let k=0;k<count;k++)if(abs(i.x-boxX(k))<226&&abs(i.y-boxY(k))<54)hit=k;
    }else if(run===1&&i.pressA)hit=s.at;
    if(hit>=0){
      s.picked=hit; s.at=hit; s.wait=34;
      if(s.order[hit]===q.r){
        s.right++; s.streak++;
        // 100 points, plus up to 100 more within the first ten seconds.
        kitAward(100+max(0,100-floor(s.shown/3)),boxX(hit),boxY(hit),s.look.good);
        sound('coin');
      }else{s.streak=0;s.shake=10;sound('hit');}
    }
  }
}`,
    draw:`${scenery(spec)}
let c=s.look;
let q=s.quiz[s.deck[s.n]];
// Nothing is revealed before the clock starts.
if(s.on){
rect(24,88,912,166,c.panel,24);
text((s.n+1)+' / '+s.quiz.length,480,112,20,c.accent);
for(let k=0;k<q.q.length;k++)text(q.q[k],480,180+(k-(q.q.length-1)/2)*(q.z+7),q.z,c.ink);
for(let k=0;k<q.a.length;k++){
  let x=boxX(k),y=boxY(k),lines=q.a[s.order[k]];
  let ok=s.order[k]===q.r,done=s.picked>=0;
  let fill=done&&ok?c.good:done&&k===s.picked?c.bad:c.panel;
  if(s.keys&&k===s.at&&!done)rect(x-226,y-54,452,108,c.accent,24);
  rect(x-222,y-50,444,100,fill,20);
  circle(x-184,y,22,c.accent);
  text(k===0?'A':k===1?'B':k===2?'C':'D',x-184,y,22,c.onAccent);
  for(let n=0;n<lines.length;n++)text(lines[n],x-150,y+(n-(lines.length-1)/2)*30,lines[n].length>26?20:24,done&&(ok||k===s.picked)?'#101423':c.ink,'left');
}
if(s.picked<0)rect(60,240,max(2,840*(1-min(300,s.shown)/300)),5,c.good,2);
}
kitPops();
kitHud();
kitIntro(${quote(spec.title)},${quote(say('Answer fast. Right answers score up to 200.','Răspunde repede. Un răspuns corect aduce până la 200.'))});`,
    helpers:`function boxX(k){return k%2?714:246;}
function boxY(k){return k<2?324:440;}
function shuffle(list){
  for(let k=list.length-1;k>0;k--){
    let j=floor(kitRand()*(k+1)),old=list[k];
    list[k]=list[j]; list[j]=old;
  }
}
function ask(){
  s.order=s.quiz[s.deck[s.n]].a.map((v,k)=>k);
  shuffle(s.order);
  s.picked=-1; s.shown=0; s.at=0;
}`}
  },
}
