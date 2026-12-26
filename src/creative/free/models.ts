import {expeditionModels} from './expeditionModels'
import {faunaModels} from './faunaModels'

// All parts live in a centered, unit-sized local frame. Vehicles face -Z.
// "paint" parts follow the requested color, trim keeps a readable silhouette.
export type Shape='box'|'sphere'|'cylinder'|'cone'|'stone'|'facet'
type Paint='paint'|'shade'|'light'|number
export type Part={
  shape:Shape
  paint:Paint
  x:number;y:number;z:number
  w:number;h:number;d:number
  yaw:number;pitch:number;roll:number
}
const ink=0x19213b,glass=0x426183,ice=0x83edff,cream=0xfff3d6,gold=0xffbe3a
const half=Math.PI/2
const parts:Record<string,Part[]>={}
export type ModelBuilder=(add:(shape:Shape,paint:Paint,x:number,y:number,z:number,w:number,h?:number,d?:number,yaw?:number,pitch?:number,roll?:number)=>void)=>void
function build(name:string,fn:ModelBuilder){
  const model:Part[]=[]
  fn((shape,paint,x,y,z,w,h=w,d=w,yaw=0,pitch=0,roll=0)=>model.push({shape,paint,x,y,z,w,h,d,yaw,pitch,roll}))
  parts[name]=model
}
build('tree',add=>{
  add('cylinder',0x774435,0,-.31,0,.14,.38)
  add('cone','shade',0,-.07,0,.68,.45)
  add('cone','paint',0,.105,0,.55,.43)
  add('cone','light',0,.302,0,.39,.396)
})
build('car',add=>{
  add('box',ink,0,-.08,0,.48,.13,.92)
  add('box','paint',0,-.018,0,.51,.145,.98)
  add('box',ink,0,.083,.035,.414,.132,.51)
  add('box',glass,0,.094,-.197,.405,.132,.094,0,.43)
  add('box','light',0,.158,.04,.422,.045,.39)
  add('box',cream,0,.057,-.383,.074,.012,.228)
  add('box',cream,0,.184,.04,.074,.011,.39)
  add('box','shade',0,.115,.45,.564,.036,.1)
  add('box',ink,0,-.086,.473,.49,.067,.041)
  add('box',ink,0,.006,.492,.462,.064,.014)
  add('box',cream,0,-.026,.499,.109,.044,.011)
  add('box',glass,0,.098,.289,.375,.082,.031,0,-.4)
  add('box',ink,0,-.039,-.487,.206,.08,.02)
  for(const side of [-1,1]){
    add('box',cream,side*.16,.007,-.493,.13,.059,.014)
    add('box',0xff3954,side*.156,.009,.501,.131,.033,.009)
    add('box',0xffc375,side*.191,.011,.506,.045,.019,.008)
    add('box','light',side*.27,.13,.45,.022,.054,.1)
    add('box','light',side*.213,.093,.239,.036,.108,.051,0,-.49)
    add('box',cream,side*.257,-.017,.013,.012,.025,.31)
    add('box',0x8294bc,side*.154,-.087,.495,.088,.044,.017)
    add('box',ink,side*.154,-.087,.503,.074,.028,.01)
    add('box',ink,side*.179,.072,.45,.025,.085,.04)
    for(const axle of [-.315,.315]){
      add('cylinder',ink,side*.257,-.09,axle,.211,.078,.211,0,0,half)
      add('cylinder',0x9fb2c3,side*.297,-.09,axle,.114,.014,.114,0,0,half)
    }
  }
})
build('ship',add=>{
  add('cone','paint',0,0,-.09,.32,.82,.32,0,-half)
  add('sphere',ink,0,.068,-.02,.204,.15,.31)
  add('sphere',ice,0,.104,-.04,.155,.12,.236)
  for(const side of [-1,1]){
    add('box','shade',side*.22,0,.124,.52,.068,.18,-side*.47)
    add('box','light',side*.436,.04,.208,.054,.134,.28)
    add('box',cream,side*.299,.036,.161,.043,.015,.195,-side*.47)
    add('box',ice,side*.436,.109,.205,.035,.011,.218)
    add('box',ink,side*.112,.079,.18,.044,.177,.157,0,-.35)
    add('cylinder',ink,side*.114,-.022,.286,.16,.226,.16,0,half)
    add('cylinder',ice,side*.114,-.022,.404,.126,.028,.126,0,half)
    add('cone',0x53c9ff,side*.114,-.022,.458,.109,.084,.109,0,half)
  }
})
build('hero',add=>{
  add('sphere','paint',0,.232,0,.55,.532,.508)
  add('sphere',ink,0,.217,-.145,.507,.35,.312)
  add('cylinder',gold,0,.016,0,.383,.093)
  add('box','shade',0,-.108,0,.343,.266,.25)
  add('box',ink,0,-.211,0,.354,.062,.268)
  add('box',gold,0,-.211,-.139,.079,.068,.018)
  add('box',cream,0,-.101,-.132,.075,.087,.024,0,0,.78)
  add('box',glass,-.108,.317,-.236,.084,.023,.038,.24,0,.18)
  add('box',0x823648,0,-.098,.15,.39,.386,.065,0,-.34)
  for(const side of [-1,1]){
    add('sphere',ice,side*.084,.219,-.285,.049,.089,.04)
    add('box',gold,side*.225,-.202,0,.117,.047,.162)
    add('sphere','paint',side*.227,-.098,0,.135,.26,.184)
    add('box',ink,side*.094,-.34,0,.121,.216,.139)
    add('box','paint',side*.096,-.438,-.027,.165,.121,.219)
  }
})
build('robot',add=>{
  add('box','paint',0,.179,0,.596,.358,.425)
  add('box',ink,0,.169,-.214,.479,.194,.037)
  add('cylinder',glass,0,.406,0,.034,.102)
  add('sphere',gold,0,.45,0,.1)
  add('box','shade',0,-.188,0,.409,.322,.309)
  add('box',ink,0,-.17,-.163,.29,.13,.022)
  add('box',ice,0,-.17,-.18,.085,.08,.022,0,0,.785)
  add('box',glass,0,-.014,0,.355,.072,.304)
  add('box',0x7faecc,0,.282,-.213,.48,.022,.014)
  for(const side of [-1,1]){
    add('box',ice,side*.101,.172,-.235,.085,.086,.027)
    add('box',glass,side*.312,.153,0,.077,.148,.12)
    add('box','paint',side*.305,-.197,0,.146,.202,.171)
    add('box',glass,side*.305,-.32,0,.126,.056,.149)
    add('box',gold,side*.305,-.134,-.086,.147,.036,.007)
    add('box',ink,side*.131,-.42,-.007,.157,.16,.247)
  }
})
build('enemy',add=>{
  add('stone','paint',0,0,0,.802,.74,.77)
  add('sphere',ink,0,.04,-.27,.703,.351,.324)
  for(const side of [-1,1]){
    add('cone',cream,side*.305,.272,0,.223,.403,.224,0,0,-side*.6)
    add('box',0xff5d43,side*.121,.061,-.417,.165,.076,.056,0,0,side*.36)
    add('box',cream,side*.116,.076,-.447,.105,.027,.009,0,0,side*.36)
    add('box','light',side*.122,.223,-.273,.24,.063,.044,0,0,side*.29)
    add('cone',cream,side*.12,-.156,-.264,.067,.112,.073,0,Math.PI)
    add('sphere','shade',side*.172,-.358,-.023,.246,.188,.326)
  }
})
build('gem',add=>{
  add('facet','light',0,.263,0,.94,.312,.94)
  add('cylinder','light',0,.12,0,.96,.042,.96)
  add('cone','paint',0,-.192,0,.94,.602,.94,0,Math.PI)
})
build('coin',add=>{
  add('cylinder','shade',0,0,0,1,.174,1,0,half)
  add('cylinder','paint',0,0,0,.824,.188,.824,0,half)
  add('box','light',0,0,0,.338,.338,.207,0,0,Math.PI/4)
})
build('rock',add=>{
  add('stone','paint',-.083,-.048,0,.824,.75,.72,.54,.123,.426)
  add('stone','shade',.265,-.219,.029,.465,.408,.565,.128)
})
build('crate',add=>{
  add('box','shade',0,0,0,.928,.936,.928)
  for(const side of [-1,1]){
    add('box','light',0,side*.438,0,1,.122,1)
    add('box','paint',0,0,side*.451,.125,1.22,.075,0,0,.766)
    add('box','paint',side*.451,0,0,.077,1.22,.125,0,.766)
    add('box','shade',side*.411,.497,0,.074,.006,.81)
    for(const edge of [-1,1])add('box','paint',side*.432,0,edge*.432,.125,.945,.125)
  }
})
build('tower',add=>{
  add('cylinder','shade',0,-.41,0,.586,.18)
  add('cylinder','paint',0,-.061,0,.426,.594)
  add('cylinder','shade',0,.226,0,.532,.112)
  add('cylinder',0xffdd77,0,.298,0,.341,.09)
  add('cone','light',0,.421,0,.57,.158)
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3
    add('box',ink,Math.sin(a)*.197,.01,Math.cos(a)*.197,.077,.143,.053,a)
  }
})
build('cloud',add=>{
  add('sphere','paint',0,.069,0,.531,.447,.487)
  add('sphere','light',-.29,-.015,0,.414,.309,.35)
  add('sphere','paint',.265,-.042,0,.466,.367,.32)
  add('sphere','shade',0,-.09,0,.828,.282,.441)
})
build('flower',add=>{
  add('cylinder',0x388c55,0,-.18,0,.061,.64)
  add('stone',0x64b559,.12,-.234,0,.34,.153,.151,0,0,.49)
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3
    add('sphere','paint',.21*Math.cos(a),.185+.21*Math.sin(a),0,.243,.243,.176)
  }
  add('sphere',gold,0,.185,0,.283)
})
build('ball',add=>add('sphere','paint',0,0,0,1))

for(const [name,fn] of Object.entries(expeditionModels))build(name,fn)
for(const [name,fn] of Object.entries(faunaModels))build(name,fn)

export function modelParts(name:string):readonly Part[]{
  return Object.hasOwn(parts,name)?parts[name]:parts.ball
}
