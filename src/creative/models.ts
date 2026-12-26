import { Sculpt } from '../game3d/sculpt'
import type { EntityKind } from './types'

const iron=0x293648,black=0x11182a,silver=0xb0bfce,white=0xe4ffff
// Each prop occupies a unit box with the origin at the bottom. Positive Z
// is the front. All pieces of a prop share one geometry and shader.
export function prop(kind:EntityKind,tint:number){
  const m=new Sculpt()
  if(kind==='guard'||kind==='npc'){
    const hostile=kind==='guard'
    const light=hostile?0xff4136:0x78ffee
    for(const side of [-1,1]){
      const x=side*.2
      m.cone(x,.025,0,.118,.103,.44,black,7)
      m.box(x,.09,.015,.25,.16,.37,tint)
      m.box(x,.207,.08,.23,.104,.25,iron)
      m.box(x,.05,.12,.28,.08,.36,black)
      m.box(side*.38,.565,0,.17,.265,.26,black)
      m.ball(side*.375,.704,.04,.132,.077,.196,tint)
      m.box(side*.38,.526,.134,.176,.13,.26,iron)
      m.box(side*.38,.52,.268,.153,.026,.028,light,1)
    }
    m.rings(0,0,0,8,[[.36,.227,.21,iron],[.42,.308,.227,black],[.66,.344,.246,tint],[.742,.22,.17,silver],[.8,.19,.14,black]])
    m.ball(0,.866,0,.264,.131,.236,hostile?iron:tint,9)
    m.box(0,.855,.192,.464,.088,.14,black)
    m.box(0,.851,.266,.384,.036,.012,light,1)
    m.box(0,.63,.231,.26,.056,.045,iron)
    m.box(0,.63,.259,.157,.021,.024,white,1)
    if(hostile)m.beam([-.365,.553,.202],[-.365,.553,.52],.085,.067,black)
  }else if(kind==='door'){
    m.box(0,.5,0,1,1,.9,black)
    for(const side of [-1,1]){
      m.box(side*.243,.5,0,.451,.975,.963,iron)
      m.box(side*.347,.5,0,.066,.867,.985,tint,1)
      m.box(side*.427,.5,0,.05,.944,.99,silver)
      for(let k=0;k<5;k++)m.box(side*.165,.1+k*.2,0,.255,.177,.986,0x526880)
    }
    for(const sx of [-1,1])for(const z of [-.498,.498]){
      const x=sx*.163
      for(let k=0;k<5;k++){
        m.box(x,.066+.2*k,z,.191,.035,.021,black)
        for(let n=0;n<7;n++)m.box(x-.074+n*.025,.066+.2*k,z,.009,.031,.025,0x647485)
        m.box(x,.124+.2*k,z,.144,.013,.021,0x657a92,.33)
      }
    }
    m.box(0,.356,0,.448,.178,1.015,silver)
    m.box(0,.356,0,.42,.166,1.017,black)
    for(let k=0;k<3;k++)m.box(.085*(k-1),.356,0,.052,.082,1.021,tint,1)
  }else if(kind==='switch'){
    m.box(0,.37,0,.55,.74,.52,iron)
    m.box(0,.028,0,.78,.056,.62,black)
    for(const x of [-.23,.23])m.box(x,.271,.275,.04,.37,.054,silver)
    for(let k=0;k<7;k++)m.box(0,.275+k*.024,.269,.31,.017,.022,black)
    m.box(0,.765,0,.972,.462,.846,iron)
    m.box(0,.776,.391,.942,.422,.092,silver)
    m.box(0,.776,.402,.912,.408,.105,black)
    m.box(0,.776,.425,.794,.327,.068,tint,.94)
    m.box(0,.776,.453,.763,.312,.02,0x162838,.52)
    for(let i=0;i<6;i++){
      m.box(-.289,.68+i*.037,.475,.048,.018,.024,i<4?tint:0x516480,.9)
      m.box(.217,.904-i*.02,.475,.17-i%3*.037,.009,.024,0x698a9e,1)
    }
    for(let i=0;i<17;i++){
      const a=(i+1)*Math.PI/10,b=(i+2)*Math.PI/10
      m.beam([.14*Math.sin(a),.765+.094*Math.cos(a),.476],
        [.14*Math.sin(b),.765+.094*Math.cos(b),.476],.015,.015,tint,5,1)
    }
    m.box(0,.853,.478,.039,.123,.04,white,1)
    m.box(0,.526,.247,.815,.079,.563,black)
    for(let k=0;k<7;k++)m.box(-.30+.1*k,.571,.433,.077,.023,.104,k===6?tint:silver,.71)
  }else if(kind==='item'){
    m.box(0,.5,0,1,.621,.126,black)
    m.box(0,.5,0,.932,.543,.151,tint,.91)
    m.box(0,.619,0,.94,.088,.169,black)
    m.box(-.244,.41,0,.22,.151,.173,white,.87)
    m.box(-.244,.41,0,.178,.109,.178,0xffbf44,.76)
    for(const z of [-.095,.095]){
      m.box(-.244,.41,z,.012,.109,.019,0x895935)
      m.box(-.244,.41,z,.184,.009,.019,0x895935)
      m.box(0,.724,z,.91,.038,.021,white,.91)
      m.box(-.244,.274,z,.384,.014,.021,black)
    }
    for(let i=0;i<6;i++)m.box(.061+i*.06,.402,0,.032,i%2?.129:.15,.185,iron)
  }else if(kind==='light'||kind==='orb'){
    m.ball(0,.5,0,.42,.42,.42,tint,8,1)
    for(let i=0;i<4;i++){
      const a=Math.PI*i/2,x=.46*Math.cos(a),z=.46*Math.sin(a)
      m.cone(x,.283,z,.037,.048,.436,silver,5)
    }
    for(const y of [0,.843])m.cone(0,y,0,.356,.419,.134,iron,9)
  }else if(kind==='exit'){
    for(const x of [-.457,.457]){
      m.box(x,.5,0,.084,1,.48,iron)
      m.box(x,.5,0,.049,.94,.49,tint,1)
    }
    m.box(0,.952,0,.96,.081,.5,tint,.95)
    m.cone(0,.001,0,.5,.483,.045,tint,12,1)
    for(let i=0;i<3;i++)for(const side of [-1,1])
      m.beam([0,.41+i*.103,0],[side*.284,.336+i*.103,0],.037,.034,tint,5,1)
  }else if(kind==='hazard'){
    m.box(0,.05,0,1,.1,1,black)
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)
      m.cone(i*.333,.1,j*.333,.151,.01,.9,tint,5,.85)
  }else if(kind==='pillar'){
    m.cone(0,0,0,.45,.45,1,tint,10)
    for(const y of [0,.12,.82,.94])m.cone(0,y,0,.5,.5,.061,iron,10)
  }else if(kind==='glass'){
    m.box(0,.5,0,1,1,.91,tint,.64)
    for(let i=0;i<4;i++)m.beam([.04+i*.057,.331,.471],[.19+i*.057,.82,.471],.009,.009,white,3,1)
  }else{
    m.box(0,.5,0,.991,.941,.991,tint)
    for(const side of [-1,1]){
      m.box(0,.5+side*.445,0,1,.097,1,iron)
      if(kind==='crate')for(const x of [-.454,.454])m.box(x,.5,.452*side,.094,.88,.094,silver)
    }
    if(kind==='platform')m.box(0,.79,0,1,.114,1,tint,1)
    else for(const side of [-.495,.495]){
      m.box(0,.50,side,.796,.693,.012,iron)
      m.box(side,.5,0,.012,.693,.796,iron)
      for(const dx of [-.345,.345]){
        m.beam([dx,.19,side],[-dx,.81,side],.052,.052,tint,6,.3)
        m.beam([side,.19,dx],[side,.81,-dx],.052,.052,tint,6,.3)
      }
      m.box(0,.5,side,.22,.159,.12,black)
      m.box(side,.5,0,.12,.159,.22,black)
    }
  }
  return m
}

export const muzzleZ={pistol:-.66,automatic:-1.08,blaster:-.814}

// First-person props use the same local origin and single lit material as the
// original blaster. Keeping the muzzle on the local Z axis anchors the flash.
export function firearm(weapon:'pistol'|'automatic'){
  const m=new Sculpt(),wood=0x9a502a,brass=0xe7ae5b,steel=0x566176,cloth=0x52523c
  const automatic=weapon==='automatic',tip=muzzleZ[weapon]
  // Slide, inset breech and finned rear grip.
  m.box(0,-.033,-.397,.147,.106,.405,black)
  m.box(0,.018,-.4,.136,.103,.427,steel)
  m.box(0,.073,-.4,.092,.011,.418,iron)
  m.box(.018,.075,-.39,.064,.013,.102,black)
  m.box(.024,.078,-.38,.052,.01,.074,silver)
  m.box(0,.012,-.183,.105,.084,.023,iron)
  for(let i=0;i<6;i++)m.box(-.071,.021,-.216-i*.016,.009,.086,.008,iron)
  for(const side of [-1,1]){
    m.box(.038*side,.096,-.254,.021,.051,.042,black)
    m.box(.038*side,.109,-.231,.012,.012,.005,brass,.6)
  }
  m.beam([0,0,tip],[0,0,-.565],.047,.058,iron,10)
  m.beam([0,0,tip],[0,0,tip+.047],.059,.059,black,10)
  const sight=automatic?-.969:-.572
  m.box(0,.084,sight,.018,.068,.032,black)
  m.box(0,.109,sight+.017,.012,.019,.006,brass,.65)
  m.beam([0,-.057,-.264],[.015,-.256,-.193],.069,.079,wood)
  m.ball(0,-.135,-.25,.09,.088,.086,black)
  m.beam([.025,-.142,-.23],[.101,-.28,-.114],.078,.113,cloth)
  if(automatic){
    // Long vented barrel jacket, wooden fore-end, mag and gloved support arm.
    m.box(0,-.04,-.414,.18,.128,.394,wood)
    m.beam([0,0,-.992],[0,0,-.57],.066,.074,steel,10)
    for(let i=0;i<7;i++){
      const z=-.938+.043*i
      m.box(0,.068,z,.04,.009,.022,black)
      m.box(-.063,.021,z,.012,.039,.022,black)
    }
    m.box(0,-.057,-.708,.154,.114,.277,wood)
    m.box(0,-.203,-.448,.118,.28,.153,iron)
    m.box(-.063,-.212,-.465,.009,.252,.045,black)
    m.ball(-.048,-.087,-.719,.087,.08,.106,black)
    for(let i=0;i<4;i++)m.box(-.096,-.046,-.789+i*.044,.053,.101,.039,iron)
    m.beam([-.065,-.104,-.708],[-.273,-.292,-.322],.072,.115,cloth)
    m.beam([-.073,-.112,-.69],[-.096,-.134,-.649],.086,.09,wood)
  }
  return m
}

export function blaster(){
  const m=new Sculpt(),paint=0xff8b27,light=0x61f4ff
  m.beam([0,0,-.79],[0,0,-.35],.047,.084,iron,9)
  for(const z of [-.771,-.716,-.662,-.623])m.beam([0,0,z],[0,0,z+.023],.064,.064,z===-.716?light:black,9,1)
  m.box(0,0,-.431,.168,.186,.413,black)
  m.box(0,.021,-.42,.182,.107,.368,paint,.57)
  m.box(0,.067,-.421,.14,.048,.351,iron)
  m.box(0,.018,-.29,.175,.159,.13,iron)
  for(let k=0;k<6;k++){
    m.box(0,.095,-.482+k*.029,.149,.022,.013,black)
    m.box(-.096,.003,-.49+k*.026,.01,.068,.011,black,.37)
  }
  m.box(0,.007,-.215,.141,.107,.021,silver)
  m.box(-.092,.032,-.277,.024,.061,.072,black)
  m.box(-.104,.031,-.276,.009,.032,.056,paint,.55)
  m.box(0,0,-.205,.116,.075,.021,black)
  for(const x of [-.046,.046]){
    m.box(x,.127,-.36,.014,.085,.023,black)
    m.box(x,.125,-.342,.009,.036,.013,light,1)
    m.box(x*2.07,.027,-.433,.021,.023,.303,light,1)
  }
  for(let i=-1;i<=1;i++)m.box(.028*i,.009,-.195,.016,.036,.012,light,1)
  m.box(0,.099,-.551,.021,.062,.025,black)
  m.box(0,.122,-.534,.014,.018,.013,light,1)
  m.beam([0,-.033,-.281],[.115,-.321,-.115],.084,.116,black)
  m.beam([-.067,-.043,-.516],[-.235,-.247,-.221],.068,.08,iron)
  m.ball(-.071,-.053,-.504,.076,.077,.091,black)
  m.beam([-.137,-.13,-.391],[-.25,-.26,-.198],.079,.093,paint,7,.6)
  return m
}
