import type {Figure,Joint} from './build'
import type {Vec} from './recipe'

// How a figure moves. Nobody draws these moves by hand: they follow from the
// limbs that a figure has, so a fox trots, a bird flaps and a car rolls.
export type Turn={turn:Vec;slide:Vec;grow:Vec}
export type Move={name:string;seconds:number;loop:boolean;frames:number;
  /** The whole figure tips over, not only its body. */
  falls?:boolean;pose:(joint:Joint,t:number)=>Partial<Turn>|undefined}
const {PI,sin,cos,max,min,abs,atan2,hypot}=Math,round=2*PI,rad=PI/180
const ease=(t:number)=>{const k=max(0,min(1,t));return k*k*(3-2*k)}
/** A value along key points such as [0,0],[.3,1],[1,0]. */
function keys(t:number,...points:[number,number][]){
  for(let i=1;i<points.length;i++)if(t<=points[i][0]){const [a,v]=points[i-1],[b,w]=points[i];return v+(w-v)*ease((t-a)/(b-a||1))}
  return points[points.length-1][1]
}

export function movesOf(figure:Figure):Move[]{
  const {joints,box}=figure,tall=max(1,box.high[1]-box.low[1]),lengthy=box.high[2]-box.low[2]
  const has=(kind:Joint['kind'])=>joints.some(j=>j.kind===kind),pairs=new Set(joints.filter(j=>j.kind==='leg'&&!j.lower).map(j=>j.pair))
  if(!figure.living){
    if(has('wheel'))return [
      {name:'idle',seconds:.2,loop:true,frames:2,pose:()=>undefined},
      {name:'run',seconds:.8,loop:true,frames:17,pose:(j,t)=>j.kind==='wheel'?{turn:[t*round,0,0]}:j.kind==='spin'?{turn:spinning(j,t)}:{slide:[0,sin(t*round*2)*tall*.004,0]}},
    ]
    if(has('spin'))return [{name:'idle',seconds:1.2,loop:true,frames:17,pose:(j,t)=>j.kind==='spin'?{turn:spinning(j,t)}:undefined}]
    return []
  }
  // The hand with something in it strikes. Without hands the head does.
  const armed=joints.filter(j=>j.kind==='arm'&&!j.lower).sort((a,b)=>a.side-b.side)[0]?.side??0
  const upright=pairs.size<=1,legs=pairs.size>0,arms=has('arm'),wings=has('wing'),flying=wings&&!legs,wheels=has('wheel')
  /** How far an arm points away from straight down. */
  const spread=(j:Joint)=>{const x=j.end[0]-j.pivot[0],y=j.end[1]-j.pivot[1];return hypot(x,y)<tall*.05?0:atan2(abs(x),-y)}
  /** Turns arms that stretch out to the side down towards the body. */
  const lowered=(j:Joint,most:number)=>{
    const out=spread(j),want=min(out,max(most*rad,j.clear??0))
    return -(j.side||1)*(out-want)
  }
  /** Arms that were drawn up in the air stay up, as in the drawing. */
  const raised=(j:Joint)=>spread(j)>105*rad
  const aloft:Record<string,(j:Joint,t:number)=>Partial<Turn>|undefined>={
    walk:(j,t)=>({turn:[sin(t*round+(j.side>0?PI:0))*9*rad,0,(j.side||1)*sin(t*round*2)*4*rad]}),
    run:(j,t)=>({turn:[sin(t*round+(j.side>0?PI:0))*16*rad,0,(j.side||1)*sin(t*round*2)*7*rad]}),
    jump:(j,t)=>({turn:[0,0,(j.side||1)*(9+sin(t*round)*4)*rad]}),
    attack:(j,t)=>{const wind=keys(t,[0,0],[.34,1],[.52,-1],[.7,-.8],[1,0]);return {turn:[(wind>0?-26*wind:-92*wind)*(j.side===armed?1:.35)*rad,0,0]}},
    cast:(j,t)=>{const up=keys(t,[0,0],[.3,1],[.7,1],[1,0]);return {turn:[(34+sin(t*round*5)*5)*up*rad,0,0]}},
    block:(j,t)=>({turn:[(58+sin(t*round)*2)*rad,0,0]}),
    hit:(_,t)=>({turn:[-22*keys(t,[0,0],[.22,1],[1,0])*rad,0,0]}),
    cheer:(j,t)=>({turn:[0,0,(j.side||1)*sin(t*round*3)*17*keys(t,[0,0],[.16,1],[.84,1],[1,0])*rad]}),
  }
  const tail=(j:Joint,t:number,wide:number,speed=1)=>({turn:[0,sin(t*round*speed-.6)*wide*rad,0] as Vec})
  const flap=(j:Joint,t:number,wide:number,lift=0)=>({turn:[0,0,(j.side||1)*(sin(t*round-j.pair*.7)*wide+lift)*rad] as Vec})
  /** Which way a leg swings now, from -1 to 1. */
  const stride=(j:Joint,t:number,gallop=false)=>{
    const late=upright?(j.side>0?0:.5):gallop?(j.pair>=2?.5:0)+(j.side>0?.09:0):((j.side>0?0:.5)+(j.pair%2?0:.5))%1
    return (t+late)%1
  }
  const step=(j:Joint,t:number,wide:number,knee:number,gallop=false):Partial<Turn>=>{
    const at=stride(j,t,gallop),swing=sin(at*round)
    // The knee folds while the foot travels to the front.
    if(j.lower)return {turn:[max(0,cos(at*round))*knee*rad*(upright||j.pair>=2?1:-.8),0,0]}
    return {turn:[-swing*wide*rad,0,0]}
  }
  const walkArm=(j:Joint,t:number,wide:number,elbow:number,open:number):Partial<Turn>=>{
    const at=(t+(j.side>0?.5:0))%1
    return j.lower?{turn:[-(elbow+sin(at*round)*elbow*.4)*rad,0,0]}:{turn:[-sin(at*round)*wide*rad,0,lowered(j,open)]}
  }
  const body=(slide:number,pitch=0,roll=0,yaw=0,grow=0):Partial<Turn>=>({slide:[0,slide*tall,0],turn:[pitch*rad,yaw*rad,roll*rad],grow:[1-grow*.5,1+grow,1-grow*.5]})
  const crawl=!legs&&!wings&&!wheels,long=lengthy>tall*1.4
  const list:Move[]=[]
  const make=(name:string,seconds:number,loop:boolean,pose:Move['pose'],falls=false)=>list.push({name,seconds,loop,frames:max(9,Math.round(seconds*16)+1),falls,
    pose:(j,t)=>{const upper=j.kind==='arm'&&aloft[name]&&(j.lower?joints[j.parent]:j);return upper&&raised(upper)?j.lower?undefined:aloft[name](j,t):pose(j,t)}})
  make('idle',flying?.8:2.4,true,(j,t)=>{
    if(j.kind==='body')return flying?body(sin(t*round)*.03,2):body(0,0,0,0,sin(t*round)*(crawl&&!long?.035:.012))
    if(j.kind==='head')return {turn:[sin(t*round+.5)*1.6*rad,sin(t*round)*3*rad,0]}
    if(j.kind==='tail')return tail(j,t,upright?7:12)
    if(j.kind==='wing')return flap(j,t,flying?30:5)
    if(j.kind==='spin')return {turn:spinning(j,t)}
    if(j.kind==='arm')return j.lower?{turn:[(-4-2*sin(t*round))*rad,0,0]}:{turn:[0,0,(j.side||1)*sin(t*round)*1.6*rad]}
  })
  const travel=(name:'walk'|'run',seconds:number,fast:number)=>make(name,seconds,true,(j,t)=>{
    if(j.kind==='body'){
      if(flying)return body(sin(t*round)*.035,8+fast*10)
      if(wheels)return body(sin(t*round*2)*.004)
      if(crawl)return long?{...body(0),turn:[0,sin(t*round)*7*rad,0]}:body(max(0,sin(t*round))*(.06+.1*fast),0,0,0,sin(t*round-.5)*.09)
      if(upright)return body(abs(sin(t*round))*(.018+.026*fast)-.01,2+fast*8,sin(t*round)*2.2,sin(t*round)*(4+3*fast))
      return fast>.5?body(sin(t*round)*.035+.015,sin(t*round+.9)*6):body(abs(sin(t*round))*.014,0,sin(t*round)*1.4)
    }
    if(j.kind==='head')return {turn:[(upright?-fast*6:sin(t*round*2)*2)*rad,-sin(t*round)*(upright?3:1)*rad,0]}
    if(j.kind==='tail')return tail(j,t,crawl?26:14)
    if(j.kind==='wing')return flap(j,t,flying?38:10,legs?0:6)
    if(j.kind==='wheel')return {turn:[t*round,0,0]}
    if(j.kind==='spin')return {turn:spinning(j,t)}
    if(j.kind==='leg')return step(j,t,upright?26+20*fast:22+18*fast,upright?34+44*fast:30+26*fast,!upright&&fast>.5&&pairs.size===2)
    if(j.kind==='arm')return walkArm(j,t,20+26*fast,12+52*fast,34)
  })
  travel('walk',1,0);travel('run',upright?.62:.56,1)
  make('jump',.8,true,(j,t)=>{
    const soft=sin(t*round)*2
    if(j.kind==='body')return crawl?body(0,0,0,0,.12+sin(t*round)*.02):body(0,upright?4:-9)
    if(j.kind==='leg')return upright?j.lower?{turn:[(j.side>0?64:38)*rad,0,0]}:{turn:[(j.side>0?-46+soft:14-soft)*rad,0,0]}:
      j.lower?{turn:[(j.pair>=2?30:-34)*rad,0,0]}:{turn:[(j.pair>=2?36:-40)*rad,0,0]}
    if(j.kind==='arm')return j.lower?{turn:[-22*rad,0,0]}:{turn:[(-28+soft)*rad,0,(j.side||1)*(34+soft)*rad+lowered(j,60)]}
    if(j.kind==='wing')return flap(j,t*2,34,14)
    if(j.kind==='tail')return {turn:[14*rad,soft*2*rad,0]}
    if(j.kind==='wheel')return {turn:[t*round,0,0]}
  })
  make('attack',.62,false,(j,t)=>{
    const wind=keys(t,[0,0],[.34,1],[.52,-1],[.7,-.8],[1,0])
    if(j.kind==='body')return arms?body(0,wind<0?-wind*10:-wind*5,0,armed*wind*-24):
      {...body(wind>0?wind*.03:0,wind>0?-wind*14:-wind*20),slide:[0,(wind>0?wind*.03:0)*tall,max(0,-wind)*tall*.16-max(0,wind)*tall*.06]}
    if(j.kind==='arm')return j.side===armed?j.lower?{turn:[(wind>0?-70*wind:12*wind)*rad,0,0]}:{turn:[(wind>0?-150*wind:62*wind)*rad,0,lowered(j,24)*min(1,abs(wind)*1.6)]}:
      j.lower?{turn:[-34*abs(wind)*rad,0,0]}:{turn:[wind*24*rad,0,lowered(j,40)*abs(wind)]}
    if(j.kind==='head')return {turn:[(arms?0:wind*22)*rad,0,0]}
    if(j.kind==='leg'&&upright)return j.lower?{turn:[max(0,-wind)*22*rad,0,0]}:{turn:[(j.side===armed?1:-1)*-min(0,wind)*22*rad,0,0]}
    if(j.kind==='wing')return flap(j,t*2,26,12)
    if(j.kind==='tail')return tail(j,t,20,2)
    if(j.kind==='spin')return {turn:spinning(j,t)}
  })
  make('cast',.9,false,(j,t)=>{
    const up=keys(t,[0,0],[.3,1],[.7,1],[1,0]),shake=sin(t*round*5)*up
    if(j.kind==='body')return body(up*.02,-6*up,0,0,crawl?.1*up:0)
    if(j.kind==='arm')return j.lower?{turn:[(-26+shake*4)*up*rad,0,0]}:{turn:[(-112+shake*3)*up*rad,0,lowered(j,18)*up]}
    if(j.kind==='head')return {turn:[-12*up*rad,0,0]}
    if(j.kind==='wing')return flap(j,t*2,18,34*up)
    if(j.kind==='leg'&&!upright&&j.pair<2)return j.lower?{turn:[-50*up*rad,0,0]}:{turn:[-38*up*rad,0,0]}
    if(j.kind==='tail')return tail(j,t,16,2)
  })
  make('block',.8,true,(j,t)=>{
    const breath=sin(t*round)
    if(j.kind==='body')return body(-.02,5+breath,0,0,crawl?-.08:0)
    if(j.kind==='arm')return j.lower?{turn:[-86*rad,0,0]}:{turn:[(-48+breath*2)*rad,0,lowered(j,8)]}
    if(j.kind==='leg'&&upright)return j.lower?{turn:[20*rad,0,0]}:{turn:[(j.side>0?-18:8)*rad,0,0]}
    if(j.kind==='head')return {turn:[8*rad,0,0]}
    if(j.kind==='wing')return flap(j,t,4,-24)
  })
  make('hit',.42,false,(j,t)=>{
    const k=keys(t,[0,0],[.22,1],[1,0])
    if(j.kind==='body')return {...body(0,-15*k,0,0,-.06*k),slide:[0,0,-tall*.05*k]}
    if(j.kind==='head')return {turn:[-14*k*rad,0,0]}
    if(j.kind==='arm')return j.lower?undefined:{turn:[-26*k*rad,0,(j.side||1)*18*k*rad]}
    if(j.kind==='wing')return flap(j,0,0,24*k)
  })
  make('die',.9,false,(j,t)=>{
    const k=keys(t,[0,0],[.62,1],[.76,.96],[.88,1],[1,1])
    // Falls on the back, or on the side when it stands on four legs. A blob melts.
    if(j.kind==='body'){
      if(crawl&&!long)return {slide:[0,0,0],turn:[0,0,0],grow:[1+.35*k,1-.72*k,1+.35*k]}
      const deep=upright&&!long?max(0,-box.low[2]):max(0,box.high[0])
      return {slide:[0,deep*k,0],turn:upright&&!long?[-88*k*rad,0,0]:[0,0,-86*k*rad]}
    }
    if(j.kind==='arm')return j.lower?undefined:{turn:[-30*k*rad,0,(j.side||1)*34*k*rad]}
    if(j.kind==='leg')return j.lower?{turn:[24*k*rad,0,0]}:{turn:[(j.side>0?-16:-4)*k*rad,0,0]}
    if(j.kind==='wing')return flap(j,0,0,-30*k)
    if(j.kind==='head')return {turn:[-10*k*rad,0,0]}
  },true)
  make('cheer',1.2,false,(j,t)=>{
    const up=keys(t,[0,0],[.16,1],[.84,1],[1,0]),hop=abs(sin(t*round*1.5))*up
    if(j.kind==='body')return {...body(hop*.1,0,0,0,crawl?.1*sin(t*round*3)*up:0)}
    if(j.kind==='arm')return j.lower?{turn:[(-18-14*sin(t*round*3))*up*rad,0,0]}:{turn:[-158*up*rad,0,(lowered(j,12)-(j.side||1)*sin(t*round*3)*12*rad)*up]}
    if(j.kind==='leg'&&upright)return j.lower?{turn:[hop*36*rad,0,0]}:{turn:[-hop*18*rad,0,0]}
    if(j.kind==='head')return {turn:[-8*up*rad,sin(t*round*2)*8*up*rad,0]}
    if(j.kind==='tail')return tail(j,t,26,3)
    if(j.kind==='wing')return flap(j,t*3,32,14)
  })
  return list
}
/** A propeller on the roof turns flat, one at the nose turns like a clock. */
function spinning(j:Joint,t:number):Vec{return j.pair===2?[0,0,t*round]:j.pair===3?[t*round,0,0]:[0,t*round,0]}
