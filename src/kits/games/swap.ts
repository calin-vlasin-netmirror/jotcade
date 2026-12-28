import {scenery} from '../looks'
import {pick,quote,say,setup} from '../shared'
import type {Kit} from '../types'

const cols=8,rows=6,size=70,left=200,top=92
export const swapKit:Kit={
  id:'swap',name:'Match three',pitch:'Swap neighbours, line up three, chase long chains.',
  objective:say('Swap two neighbours to line up three or more. Chains multiply the points.',
    'Schimbă două piese vecine ca să aliniezi trei. Lanțurile înmulțesc punctele.'),
  controls:'Drag or tap, or arrows and Space',seconds:75,
  goal:(level,seconds)=>Math.round(seconds*pick(level,9,9,8)/10)*10,
  roles:{},
  begin:'i.tap||i.pressA||i.pressLeft||i.pressRight||i.pressUp||i.pressDown',
  build(spec){
    const kinds=pick(spec.level,5,6,6)
    return {init:`${setup(spec,spec.goal)}
s.g=[]; s.fall=[]; s.gone=[]; s.mode=0; s.wait=0; s.chain=0; s.pick=-1; s.at=27; s.keys=false; s.a=-1; s.b=-1; s.back=false; s.hint=0; s.move=-1;
for(let k=0;k<${cols*rows};k++){s.g.push(0);s.fall.push(0);s.gone.push(false);}
fill_board();`,
    update:`let run=kitRun();
if(run===2)fill_board();
if(run){
  let moving=false;
  for(let k=0;k<${cols*rows};k++)if(s.fall[k]>0){s.fall[k]=max(0,s.fall[k]-26);moving=true;}
  if(s.mode===0){
    // Look for a legal move once the board rests. Deal again if none is left.
    if(s.move===-1){s.move=find_move();if(s.move<0)fill_board();}
    s.hint++;
    let col=s.at%${cols},row=floor(s.at/${cols}),old=s.at;
    let dx=i.pressRight-i.pressLeft,dy=i.pressDown-i.pressUp;
    if(dx!==0||dy!==0){
      s.keys=true;
      if(dx!==0)dy=0;
      if(col+dx>=0&&col+dx<${cols}&&row+dy>=0&&row+dy<${rows})s.at+=dx+dy*${cols};
      if(s.pick===old&&s.at!==old)try_swap(old,s.at);
    }
    if(run===1&&i.pressA){s.keys=true;s.pick=s.pick===s.at?-1:s.at;sound('step');}
    if(run===1&&i.click){
      let cx=floor((i.x-${left})/${size}),cy=floor((i.y-${top})/${size});
      let k=cx>=0&&cy>=0&&cx<${cols}&&cy<${rows}?cy*${cols}+cx:-1;
      if(i.tap){
        s.keys=false;
        if(k<0)s.pick=-1;
        else if(s.pick>=0&&near(s.pick,k))try_swap(s.pick,k);
        else{s.pick=k;s.at=k;sound('step');}
      }else if(k>=0&&s.pick>=0&&near(s.pick,k))try_swap(s.pick,k);
    }
  }else if(s.mode===1){
    s.wait--;
    if(s.wait<=0){
      if(s.back){s.mode=0;s.back=false;s.a=-1;s.b=-1;}
      else if(mark(s.b)){s.a=-1;s.b=-1;}
      else{
        let v=s.g[s.a];s.g[s.a]=s.g[s.b];s.g[s.b]=v;
        s.back=true;s.wait=5;sound('jump');
      }
    }
  }else if(s.mode===2){
    s.wait--;
    if(s.wait<=0){collapse();s.mode=3;}
  }else if(!moving){
    if(!mark(-1)){s.mode=0;s.chain=0;s.move=-1;s.hint=0;}
  }
}`,
    draw:`${scenery(spec)}
let c=s.look;
let kinds=['gem','star','heart','coin','flower','ball'];
rect(${left-12},${top-10},${cols*size+24},${rows*size+22},c.panel,22);
for(let k=0;k<${cols*rows};k++){
  let x=${left+size/2}+k%${cols}*${size},y=${top+size/2}+floor(k/${cols})*${size};
  rect(x-32,y-32,64,64,(k+floor(k/${cols}))%2?'rgba(255,255,255,0.07)':'rgba(255,255,255,0.12)',12);
  if(k===s.pick)rect(x-34,y-34,68,68,c.accent,14);
  else if(s.keys&&k===s.at)rect(x-34,y-34,68,68,c.ink,14);
}
for(let k=0;k<${cols*rows};k++){
  let x=${left+size/2}+k%${cols}*${size},y=${top+size/2}+floor(k/${cols})*${size}-s.fall[k];
  if(y<${top+8})continue;
  let part=s.wait/5;
  if(s.mode===1&&(k===s.a||k===s.b)){
    let o=k===s.a?s.b:s.a;
    x+=(o%${cols}-k%${cols})*${size}*part;
    y+=(floor(o/${cols})-floor(k/${cols}))*${size}*part;
  }
  let z=s.gone[k]?52*s.wait/8:52;
  if(!s.gone[k]&&s.on&&s.mode===0&&s.hint>150&&k===s.move)z+=sin(time*9)*6;
  if(z>4)sprite(kinds[s.g[k]],x,y,z,c.mix[s.g[k]]);
}
if(s.chain>1)text('x'+s.chain,100,300,64,c.accent);
kitPops();
kitHud();
kitIntro(${quote(spec.title)},${quote(say('Line up three. Chains multiply the points.','Aliniază trei. Lanțurile înmulțesc punctele.'))});`,
    helpers:`function near(a,b){
  return abs(a%${cols}-b%${cols})+abs(floor(a/${cols})-floor(b/${cols}))===1;
}
// Length of the longest straight run through one cell.
function run_at(k){
  let v=s.g[k],x=k%${cols},n=1,m=1;
  for(let j=k-1;j>=k-x&&s.g[j]===v;j--)n++;
  for(let j=k+1;j<k-x+${cols}&&s.g[j]===v;j++)n++;
  for(let j=k-${cols};j>=0&&s.g[j]===v;j-=${cols})m++;
  for(let j=k+${cols};j<${cols*rows}&&s.g[j]===v;j+=${cols})m++;
  return max(n,m);
}
function fill_board(){
  for(let k=0;k<${cols*rows};k++){
    let v=floor(kitRand()*${kinds});
    while(k%${cols}>1&&s.g[k-1]===v&&s.g[k-2]===v||k>${cols*2-1}&&s.g[k-${cols}]===v&&s.g[k-${cols*2}]===v)v=(v+1)%${kinds};
    s.g[k]=v; s.fall[k]=s.on?200:0; s.gone[k]=false;
  }
  s.move=-1; s.pick=-1; s.mode=s.on?3:0;
}
function find_move(){
  for(let k=0;k<${cols*rows};k++){
    if(k%${cols}<${cols-1}&&works(k,k+1))return k;
    if(k<${cols*(rows-1)}&&works(k,k+${cols}))return k;
  }
  return -2;
}
function works(a,b){
  let v=s.g[a];
  if(v===s.g[b])return false;
  s.g[a]=s.g[b]; s.g[b]=v;
  let ok=run_at(a)>2||run_at(b)>2;
  s.g[b]=s.g[a]; s.g[a]=v;
  return ok;
}
function try_swap(a,b){
  let v=s.g[a];
  s.g[a]=s.g[b]; s.g[b]=v;
  s.a=a; s.b=b; s.back=false; s.mode=1; s.wait=5; s.pick=-1; s.at=b; s.hint=0;
}
function mark(at){
  let n=0,x=0,y=0;
  for(let k=0;k<${cols*rows};k++){
    let hit=run_at(k)>2;
    s.gone[k]=hit;
    if(hit){n++;x+=k%${cols};y+=floor(k/${cols});}
  }
  if(!n)return false;
  s.chain++; s.streak=s.chain;
  kitAward((n*10+max(0,n-3)*10)*min(5,s.chain),${left+size/2}+x/n*${size},${top+size/2}+y/n*${size},s.chain>1?'#ffd54a':s.look.good);
  sound(s.chain>1?'spark':'coin');
  s.mode=2; s.wait=8;
  return true;
}
function collapse(){
  for(let x=0;x<${cols};x++){
    let to=${rows-1};
    for(let y=${rows-1};y>=0;y--){
      let k=y*${cols}+x;
      if(s.gone[k])continue;
      s.g[to*${cols}+x]=s.g[k];
      s.fall[to*${cols}+x]=(to-y)*${size};
      to--;
    }
    let added=to+1;
    for(let y=to;y>=0;y--){
      s.g[y*${cols}+x]=floor(kitRand()*${kinds});
      s.fall[y*${cols}+x]=added*${size};
    }
  }
  for(let k=0;k<${cols*rows};k++)s.gone[k]=false;
}`}
  },
}
