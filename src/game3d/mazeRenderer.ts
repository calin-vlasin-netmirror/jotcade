import {fixtures,reflectedLamps} from './fixtures'
import {detailed,paletteOutput,panelSheen} from './detail'
import {
  BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Group, Mesh, Scene, ShaderMaterial, Vector3,
  type PerspectiveCamera,
} from 'three'
import type { WorldFrame } from '../game2d/rules'
import type { LoadedArtwork } from '../loadArtwork'
import { modelCopies } from './artwork'
import { poseModel } from './generatedModel'
import {actorPool} from './actorRig'
import { magic } from './magic'
import { MAZE_RELOAD, type MazeState } from './maze'
import { Sculpt, random, rgb, surfaceShader, turn, mix as blend, type Point } from './sculpt'
import type { Scene3D } from './spec'
import type {SpatialEnvironment} from './spatialEnvironment'
import {spatialDetails,spatialPalette,spatialWeather} from './spatialScenery'

// Shared with the key indicators on the HUD. Each lock also has an embossed
// index, so matching a card never depends on colour alone.
const badges = ['#48E7FF','#FFB545','#FF68BC']
const hex = (color:string) => parseInt(color.slice(1),16)
const clamp = (x:number) => Math.min(Math.max(x,0),1)
const mix = (a:number,b:number,t:number) => a+(b-a)*t
const guardLights={patrol:0xc49bff,search:0xffb340,chase:0xff324d}
const angleDelta=(a:number,b:number)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))

// Sixteen atlas tiles are painted once per level. All labels are local,
// including the door numbers. There are no asset fetches or canvas updates
// in the render loop.
function bunkerAtlas(accent:string,compact:boolean,iron:boolean,wall?:HTMLImageElement,env?:SpatialEnvironment){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=compact ? 1024 : 1536
  const c=canvas.getContext('2d',{alpha:false})!
  const randomFloat=random(2291)
  function tile(n:number){
    const d=canvas.width/4
    c.setTransform(d/256,0,0,d/256,n%4*d,Math.floor(n/4)*d)
    c.save()
    c.beginPath(); c.rect(0,0,256,256); c.clip()
    rect(0,0,256,256,'#081220')
  }
  function rect(x:number,y:number,w:number,h:number,color:string|CanvasGradient){
    c.fillStyle=color
    c.fillRect(x,y,w,h)
  }
  function panel(x:number,y:number,w:number,h:number,r:number,top:string,bottom:string){
    const paint=c.createLinearGradient(x,y,x,y+h)
    paint.addColorStop(0,top); paint.addColorStop(1,bottom)
    c.beginPath()
    c.moveTo(x+r,y); c.lineTo(x+w-r,y); c.lineTo(x+w,y+r); c.lineTo(x+w,y+h-r)
    c.lineTo(x+w-r,y+h); c.lineTo(x+r,y+h); c.lineTo(x,y+h-r); c.lineTo(x,y+r); c.closePath()
    c.fillStyle=paint; c.fill()
  }
  function label(text:string,x:number,y:number,size:number,color:string){
    c.fillStyle=color; c.textAlign='center'; c.font='900 '+size+'px Arial, sans-serif'
    c.fillText(text,x,y)
  }
  function bolt(x:number,y:number){
    rect(x-2,y-1,4,4,'#8b9faf'); rect(x-2,y-2,4,4,'#0a1523')
  }
  function bars(x:number,y:number,w:number,h:number,color:string){
    c.save()
    c.beginPath(); c.rect(x,y,w,h); c.clip()
    rect(x,y,w,h,'#121828')
    for(let i=x-h;i<x+w;i+=h*1.6){
      c.beginPath(); c.moveTo(i,y+h); c.lineTo(i+h,y); c.lineTo(i+1.77*h,y)
      c.lineTo(i+.77*h,y+h); c.fillStyle=color; c.fill()
    }
    c.restore()
  }
  function halo(x:number,y:number,r:number,color:string){
    const bloom=c.createRadialGradient(x,y,0,x,y,r)
    bloom.addColorStop(0,color+'96'); bloom.addColorStop(1,color+'00')
    rect(x-r,y-r,r*2,r*2,bloom)
  }
  function plate(n:number){
    tile(n)
    panel(4,2,248,252,5,'#526b86','#1b2b42')
    panel(9,6,238,244,4,'#24364b','#768392')
    panel(14,12,228,230,5,'#101b2c','#050b16')
    panel(20,18,216,212,8,'#829bb0','#304761')
    panel(22,21,212,207,8,'#425b74','#22334c')
    if(wall)c.drawImage(wall,15,13,226,228)
    if(!wall||n===2||n===11){
      rect(23,132,210,35,'#ef7037'); rect(23,170,210,4,'#feb768')
    }
    for(const x of [30,226])for(const y of [32,215])bolt(x,y)
    bars(37,233,182,9,'#ffac3b')
    rect(0,38,12,173,'#0e1727'); rect(244,38,12,173,'#0e1727')
    rect(16,35,4,51,accent); rect(236,35,4,51,accent)
    if(!wall && (n===0 || n===1)){
      for(const x of [68,144]){
        panel(x,39,45,60,5,'#152638','#536d87')
        for(let i=0;i<6;i++)rect(x+5,46+8*i,35,4,'#0d1726')
      }
      if(n===1){
        panel(51,83,154,104,8,'#7291a9','#213049')
        for(let i=0;i<8;i++)rect(57,91+i*12,142,7,'#0d1726')
      }else{
        rect(128,21,2,208,'#162337')
        label('CAUTION',80,155,12,'#582f25')
      }
    }else if(n===2||n===11){
      label(n===11?'B–01':'///',128,118,n===11?67:88,'#dae6ea')
      label(n===11?(iron?'IRON   /   BUNKER':'SECTOR    01'):'ACCESS   CONTROL',128,155,15,'#311f27')
      for(let i=0;i<4;i++)rect(96+i*17,190,12,4,i===0?accent:'#111d2e')
    }
    if(n===1 || n===11)halo(128,15,118,accent)
    for(let i=0;i<640;i++){
      rect(randomFloat()*256,randomFloat()*256,randomFloat()*5,.9,
        randomFloat()>.55?'#00000027':'#ffffff12')
    }
    c.restore()
  }
  for(const i of [0,1,2,11])plate(i)

  tile(3)
  panel(3,3,250,250,6,'#5b7184','#233044')
  panel(5,5,246,246,6,'#24374c','#394d64')
  panel(40,10,176,236,12,'#132039','#97b4c0')
  panel(43,14,170,228,12,'#476077','#2c4056')
  rect(44,127,168,2,'#0c192b')
  for(const x of [16,240]){
    rect(x-6,4,12,248,'#0a1424')
    for(let y=8;y<248;y+=7)rect(x-6,y,12,2,'#4a6176')
    for(const y of [18,94,162,231])bolt(x===16?55:201,y)
  }
  for(const x of [31,222]){
    rect(x,0,3,256,'#ffa13f'); rect(x,52,3,4,'#112033')
    rect(x,197,3,4,'#112033')
  }
  for(let i=0;i<900;i++)rect(randomFloat()*256,randomFloat()*256,randomFloat()*15,1,'#9dbad61b')
  c.restore()

  for(const i of [4,5]){
    tile(i)
    for(const x of [9,128])panel(x,8,117,240,4,'#33475c','#132338')
    for(const x of [23,214]){
      rect(x,0,19,256,'#080f1c')
      for(let y=2;y<256;y+=10)rect(x,y,19,3,'#455869')
    }
    if(i===5){
      panel(49,75,158,106,12,'#68889a','#234259')
      panel(55,81,146,94,9,'#041224','#0f1a24')
      halo(128,128,145,accent)
      for(const y of [96,136]){
        rect(65,y,126,25,accent); rect(66,y+2,124,21,'#f2ffff')
      }
    }else{
      for(const x of [52,192]){
        rect(x,0,12,256,'#1a2233'); rect(x+2,0,6,256,'#784936')
        rect(x+4,0,3,256,'#f78b3f')
      }
    }
    c.restore()
  }

  // Replace construction surfaces only. All interactive labels, key and
  // door numbers retain the original atlas slots and contrast.
  if(env){
    const p=spatialPalette(env)
    const css=(v:number)=>'#'+v.toString(16).padStart(6,'0')
    const dark=css(p.dark),trim=css(p.trim),bright=css(blend(p.light,0xffffff,.65))
    const rng=random(247)
    const stroke=(points:number[][],color:string,width:number)=>{
      c.beginPath()
      for(const [x,y] of points)c.lineTo(x,y)
      c.lineWidth=width;c.strokeStyle=color;c.stroke()
    }
    const stone=env.material==='stone'||env.material==='brick'
    const lava=env.theme==='volcanic'||env.decor.includes('lava')
    const iced=env.material==='ice'
    const grid=env.material==='grid'
    function cladding(base:number){
      const wood=env!.material==='wood'
      rect(0,0,256,256,dark)
      if(stone||wood){
        const rows=wood?6:env!.material==='brick'?5:3,h=256/rows
        const w=wood?256:env!.material==='brick'?76:136
        for(let j=0;j<rows;j++)for(let i=0;i*w<256+w;i++){
          const x=i*w-(wood?0:j%2*w/2)
          const shade=blend(base,p.dark,rng()*.23)
          panel(x+1,j*h+1,w-2,h-2,wood?1:4,css(blend(shade,0xffffff,.35)),css(shade))
          panel(x+2,j*h+3,w-4,h-5,wood?0:4,css(shade),css(blend(shade,p.dark,.27)))
          if(wood)for(let k=0;k<16;k++){
            const yy=j*h+4+rng()*(h-6)
            stroke([[0,yy],[rng()*180,yy+2],[256,yy-1]],'#40261635',1+rng())
          }
        }
      }else if(grid){
        rect(0,0,256,256,css(blend(base,p.accent,.29)))
        for(let x=0;x<256;x+=32)for(let y=0;y<256;y+=32)
          panel(x+1,y+1,30,30,4,css(base),css(blend(base,p.dark,.48)))
      }else{
        panel(2,2,252,252,8,css(blend(base,0xffffff,.28)),dark)
        panel(6,6,244,244,5,css(base),css(blend(base,p.dark,.43)))
      }
      // Mineral fissures, irregular crystal facets and warm lava veins.
      if(iced||lava)for(let i=0;i<9;i++){
        const x=rng()*256,y=rng()*256
        const points=[[x-62,y-76],[x,y-14],[x-8,y],[x+38,y+63]]
        if(iced){
          c.beginPath()
          for(const [u,v] of points)c.lineTo(u,v)
          c.fillStyle=i%2?'#73ddff3d':'#ebffff2e';c.fill()
        }
        stroke(points,lava?'#ff42155c':'#bbf3ff2f',5)
        stroke(points,lava?'#ffb52ef2':'#cefeffe3',1.2)
      }
      for(let i=0;i<370;i++)rect(rng()*256,rng()*256,rng()*7,.9,rng()>.55?'#00000027':'#ffffff1c')
    }
    for(const n of [0,1,2,11]){
      tile(n)
      cladding(p.wall)
      if(!stone && !iced && env.material!=='wood'){
        panel(12,22,232,203,18,dark,css(blend(p.wall,p.light,.25)))
        panel(16,26,224,193,16,css(p.wall),css(blend(p.wall,p.dark,.44)))
        if(grid){
          for(let i=0;i<7;i++)rect(32+i*32,33,1,170,accent+'66')
          for(let i=0;i<5;i++)rect(23,46+i*32,210,1,accent+'66')
        }
        for(const x of [28,228])for(const y of [48,204])bolt(x,y)
      }
      for(const [y,x] of [[18,22],[232,40]]){
        rect(x-2,y-2,260-x*2,8,dark)
        rect(x,y,256-x*2,4,accent)
        halo(128,y,105,accent)
      }
      if(n===2||n===11){
        panel(36,53,184,135,14,trim,dark)
        panel(39,56,178,129,12,dark,css(blend(p.wall,p.dark,.72)))
        label(n===11?'B–01':'///',128,125,n===11?68:78,bright)
        rect(47,139,162,29,accent)
        label(n===11?(iron?'IRON   /   BUNKER':'SECTOR    01'):'ACCESS   CONTROL',128,159,14,
          ((p.accent>>16)+((p.accent>>8)&255)*2+(p.accent&255))<480?'#ffffff':'#030718')
      }else if(n===1&&!stone&&!iced){
        panel(58,76,140,102,12,css(blend(p.wall,0xffffff,.42)),dark)
        for(let j=0;j<7;j++)rect(64,84+j*13,128,8,dark)
      }else if(n===0&&!stone&&!iced){
        for(let j=0;j<4;j++)rect(99+16*j,160,11,5,j===0?accent:dark)
        // A recessed service hatch sits below the lighting strips.
        panel(96,97,64,54,9,dark,css(p.wall))
        for(let j=0;j<3;j++)stroke([[111+j*12,112],[120+j*12,137]],j===0?trim:bright,5)
      }
      c.restore()
    }
    tile(3)
    cladding(p.floor)
    for(const x of [16,235]){
      rect(x-4,0,12,256,dark)
      rect(x,0,3,256,trim)
      for(let y=0;y<256;y+=64)rect(x-4,y,12,7,accent)
    }
    if(!stone&&!iced){
      for(const y of [35,211])for(let i=0;i<6;i++)rect(87+i*15,y,9,4,dark)
    }
    c.restore()
    for(const n of [4,5]){
      tile(n)
      cladding(p.ceiling)
      for(const x of [28,220]){
        rect(x-7,0,22,256,dark)
        rect(x,0,6,256,accent)
        for(let y=0;y<256;y+=34)rect(x-5,y,18,5,css(p.wall))
      }
      if(n===5){
        panel(43,57,170,142,18,trim,dark)
        panel(48,62,160,132,16,dark,dark)
        halo(128,128,174,accent)
        for(const y of [88,118,148]){
          rect(59,y,138,21,accent);rect(64,y+3,128,15,bright)
        }
      }
      c.restore()
    }
  }

  tile(6)
  rect(0,0,256,256,'#28384e')
  rect(12,0,232,256,'#112034')
  rect(85,0,86,256,'#617b89'); rect(112,0,32,256,accent)
  c.restore()
  tile(7)
  rect(4,8,248,240,'#42ffc4'); rect(11,15,234,226,'#103644')
  label('EXIT',128,174,90,'#7dffca')
  c.restore()
  for(let i=0;i<3;i++){
    const color=badges[i]
    tile(8+i)
    panel(11,6,234,246,8,'#80969d','#364459')
    panel(18,15,220,229,15,'#354659','#181d30')
    for(const y of [25,219])bars(39,y,178,13,color)
    for(const x of [11,234]){
      rect(x,49,11,152,color); rect(x+3,51,5,148,'#ffffff')
      halo(x,128,62,color)
    }
    rect(123,38,10,180,'#081524')
    for(const x of [32,161])for(const y of [58,175]){
      panel(x,y,63,23,6,'#607287','#15212e')
    }
    panel(62,59,132,138,16,color,color)
    panel(66,63,124,130,14,'#0d1625','#243143')
    label('0'+(i+1),128,151,82,color)
    label('LOCKED',128,178,19,'#eef7ff')
    c.restore()
    tile(12+i)
    rect(0,0,256,256,color)
    rect(7,12,242,232,'#112238')
    rect(7,12,242,45,color)
    label('ACCESS   /   KEY',128,44,25,'#152433')
    label('0'+(i+1),168,179,104,color)
    for(let k=0;k<3;k++)rect(24,84+k*28,47,23,'#ffd75e')
    for(let k=0;k<28;k++)rect(28+k*7,203,2+(k%3),21,'#bde2fe')
    c.restore()
  }
  tile(15)
  rect(0,0,256,256,'#ffaf37'); rect(5,10,246,236,'#283143')
  label('AMMO',128,193,62,'#ffc950')
  for(const x of [76,111,146]){
    rect(x,42,26,54,'#ffc950')
    rect(x,100,26,9,'#ffc950')
  }
  c.restore()
  const texture=new CanvasTexture(canvas)
  texture.anisotropy=2
  return texture
}

// Merge walkable floor cells and only the exposed wall faces into one draw.
// Directions use +X east, +Z south. Atlas UVs have a gutter for mip levels.
class Hull {
  private positions:number[]=[]
  private uv:number[]=[]
  private lights:number[]=[]
  private ids:number[]=[]
  panel(center:Point,right:Point,up:Point,tile:number,light=1){
    const base=this.lights.length
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      for(let k=0;k<3;k++)this.positions.push(center[k]+(u-.5)*right[k]+(v-.5)*up[k])
      this.uv.push((tile%4+.008+.984*u)/4,(3-Math.floor(tile/4)+.008+.984*v)/4)
      this.lights.push(light)
    }
    this.ids.push(base,base+1,base+2,base,base+2,base+3)
  }
  mesh(shader:ShaderMaterial){
    const geometry=new BufferGeometry()
    geometry.setAttribute('position',new Float32BufferAttribute(this.positions,3))
    geometry.setAttribute('uv',new Float32BufferAttribute(this.uv,2))
    geometry.setAttribute('light',new Float32BufferAttribute(this.lights,1))
    geometry.setIndex(this.ids)
    return new Mesh(geometry,shader)
  }
}

function bunker(state:MazeState,shader:ShaderMaterial,cells:ReturnType<typeof fixtures>,details?:ReturnType<typeof spatialDetails>){
  const hull=new Hull()
  const {size,walls}=state
  const spawnX=Math.floor(size/4)*2+1
  for(let z=1;z<size-1;z++)for(let x=1;x<size-1;x++){
    if(walls[z*size+x])continue
    const cx=x+.5,cz=z+.5
    const entrance=z>=size-4 && Math.abs(x-spawnX)<=1
    const lit=entrance ? x===spawnX || z===size-3 : (x+z)%2===0
    cells.open(x,z,lit)
    hull.panel([cx,0,cz],[1,0,0],[0,0,-1],3,lit?1.12:.88)
    hull.panel([cx,1,cz],[1,0,0],[0,0,1],lit?5:4)
    for(const [a,b] of [[0,-1],[1,0],[0,1],[-1,0]]){
      if(!walls[(z+b)*size+x+a])continue
      const sign=entrance && b===-1
      const tile=sign ? x<spawnX?11:2 : (x*13+z*7+a+4*b)%3===1?1:0
      const brightness=sign?1.28:lit?1:.84
      const px=cx+a*.5,pz=cz+b*.5
      hull.panel([px,.5,pz],[-b,0,a],[0,.88,0],tile,brightness)
      if(!sign)details?.wall(px,0,pz,Math.atan2(-a,-b),1,1)
      // Outward-angled cable trenches above and below the metal cladding.
      for(const side of [-1,1]){
        hull.panel([px-a*.024,.5+side*.47,pz-b*.024],[-b,0,a],[-a*.048*side,.06,-b*.048*side],6,.77)
      }
    }
  }
  return hull.mesh(shader)
}

function surface(atlas:CanvasTexture,scene:Scene3D,grid:ReturnType<typeof fixtures>,env?:SpatialEnvironment){
  const colors=env&&spatialPalette(env)
  const tone=colors?.light??(scene.sky==='sunset'?0xffad7a:scene.sky==='day'?0xfffafa:0xb2dcff)
  return new ShaderMaterial({
    defines:env?{CUSTOM_BUNKER:1}:{},
    uniforms:{
      atlas:{value:atlas},lightTint:{value:rgb(tone)},accent:{value:rgb(colors?.accent??hex(scene.heroColor))},
      ...(env&&colors&&{fogTone:{value:rgb(colors.mist)},haze:{value:.038+.049*env.mist+
        (env.weather==='fog'?.072*env.intensity:0)},clock:{value:0},
        alarm:{value:Number(env.lighting==='emergency')},wet:{value:Number(env.weather==='rain'||env.material==='ice')}}),
      pulse:{value:0},damage:{value:0},detail:{value:0},
      jcCells:{value:grid.map},
      contact:{value:Array.from({length:8},()=>new Vector3())},
    },
    vertexShader:`
      attribute float light;
      varying float intensity;
      varying vec2 tex;
      varying vec3 world;
      void main(){
        tex=uv;
        intensity=light;
        world=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying float intensity;
      varying vec2 tex;
      varying vec3 world;
      uniform sampler2D atlas;
      uniform vec3 lightTint,accent;
      uniform float pulse,damage,detail;
      uniform vec3 contact[8];
      ${panelSheen}
      ${reflectedLamps}
      #ifdef CUSTOM_BUNKER
        uniform vec3 fogTone;
        uniform float haze,clock,alarm,wet;
      #endif
      void main(){
        vec3 albedo=texture2D(atlas,tex).rgb;
        float emission=smoothstep(.66,.99,max(albedo.r,max(albedo.g,albedo.b)));
        vec3 view=cameraPosition-world;
        float d=length(view);
        vec3 light=mix(.52+.76*lightTint,vec3(1.25),emission);
        vec2 uv=fract(world.xz)-.5;
        float sheen=1./(1.+15.*dot(uv,uv));
        if(world.y<.001){
          // Reflected light pools, brighter under the fluorescent fixtures.
          albedo+=accent*.24*sheen*intensity;
        }else if(world.y<.99){
          light*=.79+.28*sin(3.14*world.y);
        }
        vec3 tint=albedo*light*intensity;
        if(detail>.5){
          tint+=panelLight(world,albedo,view,lightTint,.98)*(1.-.88*emission);
          if(world.y<.001){
            // Soft light occlusion underneath hovering drones. Use the
            // interpolated positions from this frame, including replay.
            tint+=lightTint*stripLight(world,view,1.,${!env||env.material==='metal'||env.material==='ice'||env.weather==='rain'?'.17':'.035'});
            float shade=0.;
            for(int j=0;j<8;j++){
              vec2 distanceXZ=world.xz-contact[j].xy;
              shade+=contact[j].z*max(0.,1.-dot(distanceXZ,distanceXZ)*9.);
            }
            tint*=1.-.38*min(1.,shade*shade);
          }
        }
        #ifdef CUSTOM_BUNKER
          // Light reflected in the centre of each floor panel. Limit fog by
          // distance and preserve nearby face and signage contrast.
          float blink=.5+.5*sin(clock*3.1);
          if(world.y<.001){
            float streak=1./(1.+110.*uv.x*uv.x+4.*uv.y*uv.y);
            tint+=wet*streak*accent*.29*intensity;
          }
          tint+=alarm*vec3(.19,.018,.008)*blink/(1.+d*.41);
          tint+=accent*.115*pow(abs(2.*world.y-1.),6.)/(1.+d);
          tint=mix(tint,fogTone,min(.72,1.-exp(-haze*max(d-.62,0.)))*(1.-emission*.68));
        #endif
        tint+=vec3(1.,.54,.21)*pulse/(1.+d*d*2.);
        tint+=vec3(.36,.018,.03)*damage;
        #ifdef CUSTOM_BUNKER
          gl_FragColor=vec4(tint,1.);
        #else
          gl_FragColor=vec4(mix(tint,vec3(.05,.10,.18),min(.82,d*.064)*(1.-emission*.6)),1.);
        #endif
        ${paletteOutput}
      }`,
  })
}

function slidingDoor(index:number,shader:ShaderMaterial){
  const door=new Hull()
  for(const side of [-1,1])door.panel([0,.5,side*.48],[side,0,0],[0,1,0],8+index,1.18)
  door.panel([0,0,0],[1,0,0],[0,0,1],4)
  return door.mesh(shader)
}

function sign(tile:number,w:number,h:number,shader:ShaderMaterial){
  const geom=new Hull()
  geom.panel([0,0,0],[w,0,0],[0,h,0],tile,1.3)
  return geom.mesh(shader)
}

function drone(mode?:keyof typeof guardLights){
  const m=new Sculpt()
  const black=0x171c30,lamp=mode?guardLights[mode]:0xff334e
  m.ball(0,0,0,.19,.16,.155,black)
  m.ball(0,.048,0,.196,.136,.143,mode?0x7788a4:0xd25935)
  m.beam([0,0,.093],[0,0,.157],.117,.102,black,8)
  m.beam([0,0,.156],[0,0,.17],.071,.058,lamp,9,1)
  m.ball(0,0,.168,.04,.04,.013,0xffedf2,7,1)
  if(mode){
    // A beacon on the crown and two rear thrusters stay visible as a
    // patrol turns its back. The body and scanner are one shared mesh.
    m.cone(0,.145,0,.086,.072,.042,black,8)
    m.cone(0,.187,0,.065,.046,.035,lamp,8,1)
    for(const side of [-1,1]){
      const x=side*.077
      m.beam([x,0,-.095],[x,0,-.15],.055,.041,black)
      m.beam([x,0,-.15],[x,0,-.157],.033,.023,lamp,6,1)
    }
  }
  for(const side of [1,-1]){
    const x=side*.187
    m.box(x,0,0,.105,.2,.195,0x30384e)
    m.box(x,.044,0,.111,.03,.2,lamp,1)
    m.cone(x,-.143,0,.03,.043,.05,mode?lamp:0xff6376,7,1)
    m.beam([x,-.045,.08],[x,-.045,.187],.039,.029,0x392033)
    m.ball(x,-.045,.184,.026,.026,.013,lamp,5,1)
  }
  return m
}

// A compact, camera-space view model. Its furthest vertex stays inside the
// player's collision radius, even with recoil and the reload tilt.
function carbine(accent:number){
  const m=new Sculpt()
  const dark=0x162335,steel=0x526278,shell=0xffa135
  m.beam([0,0,-63],[0,0,-33],4.2,5.8,dark,8)
  for(const z of [-62,-59,-57,-53])m.beam([0,0,z],[0,0,z+1.3],5,5,z===-59?accent:steel,8,.66)
  m.beam([0,0,-50],[0,0,-18],7.1,8.5,steel,8,.2)
  m.beam([0,0,-46],[0,0,-22],8,9.2,shell,8,.5)
  m.box(0,-2,-33,16,7,24,dark,.14)
  for(const direction of [-1,1]){
    m.box(direction*6.3,1,-35,3.4,5,21,steel)
    m.box(direction*6.8,1,-34,3.7,1.3,16,accent,1)
    for(let i=0;i<4;i++)m.box(direction*4.7,6,-41+3*i,2,1.7,1.6,dark)
    m.beam([direction*4.8,4,-24],[direction*4,12,-25],1.1,1.5,dark,5)
    m.box(direction*4,10,-23.7,.6,3,.66,accent,1)
  }
  m.box(0,8,-35,5,1,26,dark)
  m.box(0,10,-47,1.8,4,2,steel)
  m.box(0,11,-46,1.3,1.8,1,accent,1)
  m.beam([0,0,-22],[0,0,-16],9.3,8,dark,8,.33)
  m.beam([0,0,-16],[0,0,-15],6.7,6.3,steel,8,.55)
  m.beam([0,0,-15],[0,0,-13.5],5.4,5.1,dark,8)
  m.box(0,1,-13,6,1.4,1,accent,1)
  m.box(0,-1,-13,6,.65,1,accent,1)
  m.ball(-5,-7,-35,6,5.8,7.4,dark,8)
  for(let i=0;i<4;i++){
    const z=-42+i*3.5
    m.beam([-8.5,-7,z],[-9.1,-1,z],1.9,1.46,0x516681,6,.12)
    m.beam([-9.1,-1,z],[-7.9,.38,z],1.48,1.22,dark,6)
  }
  m.beam([-6,-8,-35],[-21,-18,-20],5,6.2,0x253045,8)
  m.beam([-10,-11,-31],[-14,-14,-27],6.05,6.5,steel,8,.4)
  m.beam([-11,-11.7,-30],[-12,-12.6,-29],6.3,6.4,accent,8,.94)
  m.beam([-14,-14,-27],[-24,-21,-17],6.4,6.5,shell,8,.3)
  m.beam([0,-4,-18],[6,-18,-14],6,8,0x223044)
  return m
}

function beacon(color:number,exit=false){
  const m=new Sculpt()
  m.cone(0,.003,0,.23,.21,.025,0x172439,12)
  m.cone(0,.029,0,.2,.2,.01,color,12,1)
  m.cone(0,.04,0,.175,.162,.02,0x223046,12)
  for(let i=0;i<8;i++){
    const a=i*turn/8,x=Math.sin(a)*.142,z=Math.cos(a)*.142
    m.cone(x,.061,z,.009,.008,exit ? .395:.027,color,5,1)
  }
  return m
}

export function mazeLevel(config:Scene3D,initial:MazeState,camera:PerspectiveCamera,compact:boolean,title:string,artwork?:LoadedArtwork,env?:SpatialEnvironment,poster=false){
  const scene=new Scene()
  scene.background=new Color(0x0b1728)
  const atlas=bunkerAtlas(env?.accent??config.heroColor,compact,/iron bunker/i.test(title),env?undefined:artwork?.texture,env)
  const grid=fixtures(initial.size,initial.size)
  const metal=surface(atlas,config,grid,env)
  const material=surfaceShader(0x182841,false)
  const keyModel=modelCopies(artwork?.modelProp,material),enemyModel=modelCopies(artwork?.modelEnemy,material)
  const fx=magic()
  const accent=hex(config.heroColor)
  const gun=carbine(accent).mesh(material)
  const muzzle=new Vector3()
  camera.add(gun)
  camera.near=.008
  camera.far=initial.size*1.6
  camera.fov=69
  camera.updateProjectionMatrix()
  const weather=env&&spatialWeather(env,compact,config.seed)
  const details=env&&spatialDetails(env,compact,config.seed)
  scene.add(camera,bunker(initial,metal,grid,details),fx.mesh)
  const ornaments=details?.finish()
  if(ornaments)scene.add(ornaments)
  if(weather)scene.add(weather.mesh)
  const doors=initial.doors.map((d,i)=>{
    const mesh=slidingDoor(i,metal)
    mesh.position.set(d.x,0,d.z)
    mesh.rotation.y=d.axis==='x'?0:Math.PI/2
    scene.add(mesh)
    return mesh
  })
  function station(x:number,z:number,tile:number,tint:number,exit=false){
    const board=sign(tile,exit ? .41:.28,exit ? .21:.175,metal)
    const base=beacon(tint,exit).mesh(material)
    // Keep a readable numbered badge above the custom key, including for
    // players who can't distinguish the lock colours.
    const key=tile>=12 && tile<15?keyModel?.():undefined
    if(key)base.add(key)
    base.position.set(x,0,z)
    scene.add(board,base)
    return {board,base,tint,key}
  }
  const pickups=[
    ...initial.keys.map(({x,z},i)=>station(x,z,12+i,hex(badges[i]))),
    ...initial.ammoPacks.map(({x,z})=>station(x,z,15,0xffb545)),
    station(initial.exit.x,initial.exit.z,7,0x42ffc4,true),
  ]
  // A single geometry per state, even with eight active drones. Cache
  // lazily so old maps still allocate only the stationary model.
  const models=new Map<string,BufferGeometry>()
  function model(mode?:keyof typeof guardLights){
    const name=mode??'stationary'
    let shape=models.get(name)
    if(!shape){
      shape=drone(mode).mesh(material).geometry
      models.set(name,shape)
    }
    return shape
  }
  const cast=actorPool(scene)
  const enemies=initial.enemies.map(g=>{
    const sentry=enemyModel?.()??new Mesh(model(g.mode),material)
    scene.add(sentry)
    return sentry
  })
  const face=(x:number,z:number)=>Math.atan2(x,z)
  let stride=0
  function draw(frame:WorldFrame,previous:WorldFrame|undefined,alpha:number){
    const state=frame.maze!
    const prev=previous?.maze && previous.maze.tick<state.tick && state.tick-previous.maze.tick<=3?previous.maze:state
    const tick=mix(prev.tick,state.tick,alpha),t=tick/30
    const x=mix(prev.x,state.x,alpha),z=mix(prev.z,state.z,alpha)
    const yaw=prev.yaw+angleDelta(prev.yaw,state.yaw)*alpha
    const pitch=mix(prev.pitch,state.pitch,alpha)
    const shot=clamp(1-(tick-state.shotAt)/4)
    const reload=Math.sin(Math.PI*state.reload/MAZE_RELOAD)
    stride=mix(stride,Math.abs(state.x-prev.x)+Math.abs(state.z-prev.z)>.001?1:0,.2)
    const bob=Math.sin(t*13)*stride
    camera.position.set(x,.48+.006*bob,z)
    camera.rotation.set(pitch,-yaw,0,'YXZ')
    if(weather){
      weather.update(t,camera)
      metal.uniforms.clock.value=t
    }
    if(ornaments)ornaments.material.uniforms.time.value=t
    gun.position.set(.032+.0018*Math.sin(t*6.5)*stride,-.024+.001*bob-.014*reload,-.035+.004*shot)
    gun.rotation.set(.12*shot-.48*reload,.104,.43*reload)
    gun.scale.setScalar(.0012)
    material.uniforms.time.value=t
    const detail=Number(detailed(compact,poster))
    cast.begin()
    metal.uniforms.detail.value=material.uniforms.detail.value=detail
    const contact:Vector3[]=metal.uniforms.contact.value
    for(const item of contact)item.z=0
    metal.uniforms.pulse.value=shot*.62
    metal.uniforms.damage.value=clamp(1-(tick-state.hurtAt)/6)
    if(shot>.36){
      gun.localToWorld(muzzle.set(0,0,-66))
      fx.glow(muzzle.x,muzzle.y,muzzle.z,0xffae35,.16,2)
    }
    for(const [i,d] of state.doors.entries()){
      const mesh=doors[i]
      const slide=d.open?clamp((tick-d.openedAt)/8):0
      mesh.position.y=1-(1-slide)**2
      mesh.visible=slide<1
      if(!mesh.visible)continue
      const sign=d.axis==='x'?Math.sign(z-d.z):Math.sign(x-d.x)
      const a=d.axis==='x'?0:sign,b=d.axis==='x'?sign:0
      for(const side of [-1,1]){
        fx.glow(d.x+a*.49+b*side*.44,.55,d.z+b*.49-a*side*.44,hex(badges[i]),.56,.5)
      }
    }
    const objects=[...state.keys,...state.ammoPacks,state.exit]
    for(const [i,target] of objects.entries()){
      const {board,base,tint,key}=pickups[i]
      const exit=target===state.exit
      const dx=x-target.x,dz=z-target.z
      const visible=!('taken' in target && target.taken)
      board.visible=base.visible=visible
      if(!visible)continue
      const scale=clamp(Math.hypot(dx,dz)*3)
      const height=(exit ? .62:key ? .3:.208)+.014*Math.sin(t*3+i)
      board.position.set(target.x,height,target.z)
      board.rotation.set(0,face(dx,dz),.06*Math.sin(t*3),'YXZ')
      board.scale.setScalar(scale)
      if(key){
        poseModel(key,t+i*.37,0)
        key.scale.setScalar(.365*scale)
        const offset=key.userData.height*key.scale.y/2
        key.position.y=height-offset
        key.rotation.y=board.rotation.y+.35*Math.sin(t*2+i)
        board.position.y+=offset+.094*scale
        board.scale.multiplyScalar(.69)
      }
      fx.glow(target.x,.09,target.z,tint,.94,.85)
      fx.glow(target.x,height,target.z,tint,.72,.42)
      if(!exit)fx.glow(target.x,height+.11,target.z,tint,.16,1.6)
    }
    for(const [i,g] of state.enemies.entries()){
      const mesh=enemies[i]
      const prior=prev.enemies[i]??g
      const gx=mix(prior.x,g.x,alpha),gz=mix(prior.z,g.z,alpha)
      const dx=x-gx,dz=z-gz
      mesh.visible=g.hp>0
      if(!mesh.visible){
        const burst=clamp(1-(tick-g.hurtAt)/10)
        if(burst)fx.glow(g.x,.48,g.z,0xff8738,1.7*burst,2)
        continue
      }
      const hit=clamp(1-(tick-g.hurtAt)/4)
      const alert=g.mode?g.mode==='chase':g.seenAt>=0
      const light=g.mode?guardLights[g.mode]:0xff173e
      const hover=.48+.017*Math.sin(t*4+i)
      const scale=clamp(Math.hypot(dx,dz)*3)
      contact[i]?.set(gx,gz,scale)
      mesh.position.set(gx,hover,gz)
      // The scanner faces local +Z, whereas guard yaw zero points north.
      const bearing=prior.yaw??g.yaw??0
      const turnBy=angleDelta(bearing,g.yaw??bearing)
      const heading=g.mode?Math.PI-bearing-turnBy*alpha:face(dx,dz)
      const lean=g.mode?Math.min(.22,Math.hypot(g.x-prior.x,g.z-prior.z)*4):0
      const bank=Math.sin(turnBy)*.14*Math.sin(Math.PI*alpha)
      mesh.rotation.set(lean,heading,.08*Math.sin(t*3+i)+hit*.2+bank,'YXZ')
      if(mesh instanceof Group){
        mesh.scale.setScalar(scale*.53)
        mesh.position.y-=mesh.userData.height*mesh.scale.y*.5
        poseModel(mesh,t+i*.6,lean*4,undefined,g.shotAt>0&&tick-g.shotAt<6?'attack':undefined)
      }else{
        mesh.geometry=model(g.mode)
        mesh.scale.setScalar(scale)
      }
      const flash=clamp(1-(tick-g.shotAt)/4)
      if(detail&&!enemyModel&&dx*dx+dz*dz<144){
        const drone=cast.draw('drone',hit>.4?0xfff6d7:light,t+i*.73,{attack:flash,hit})
        if(drone){
          mesh.visible=false
          drone.rotation.copy(mesh.rotation)
          drone.scale.setScalar(scale*.017)
          drone.position.set(gx,hover-.272*scale,gz)
        }
      }
      const power=alert ? .75+.25*Math.sin(t*15):.48
      fx.glow(gx,.06,gz,g.mode?light:0xff3737,.72,.59)
      if(g.mode)fx.glow(gx,hover+.22*scale,gz,light,.42*scale,power)
      fx.glow(gx+.18*Math.sin(heading),hover-.18*Math.sin(lean),gz+.18*Math.cos(heading),
        hit>.4?0xfff6d7:light,(.8+flash)*scale,power+flash+hit)
    }
    fx.finish(t)
    return scene
  }
  function dispose(){
    cast.dispose()
    const geometries=new Set<BufferGeometry>([...models.values(),fx.mesh.geometry])
    scene.traverse(item=>{if(item instanceof Mesh)geometries.add(item.geometry)})
    for(const g of geometries)g.dispose()
    camera.remove(gun)
    scene.remove(camera)
    weather?.dispose()
    ornaments?.material.dispose()
    for(const m of [metal,material,fx.mesh.material,atlas,grid.map])m.dispose()
  }
  return {draw,dispose}
}
