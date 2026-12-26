import {paletteOutput} from './detail'
import { BackSide, Mesh, ShaderMaterial, SphereGeometry } from 'three'
import { mix, rgb } from './sculpt'
import type { StageEnvironment } from './environment'
import type { Scene3D } from './spec'

export function palette(s:Scene3D,theme:string){
  const ocean=theme==='ocean',cosmos=theme==='space'||theme==='neon'
  const day=s.sky==='day',dusk=s.sky==='sunset'
  return {
    ocean,cosmos,day,dusk,
    high:day?0x2077c7:dusk?0x392172:cosmos?0x0f073b:0x09153f,
    mid:day?0x54c5ff:dusk?0xda5996:cosmos?0x622aa1:ocean?0x04547c:0x141d57,
    low:day?0xdffff9:dusk?0xffb874:cosmos?0xf179c2:ocean?0x56bfdc:0x457ebb,
    mist:day?0x99d8ea:dusk?0xe48d9e:cosmos?0x925bd9:ocean?0x3a92af:0x445eae,
    sun:day?0xfffada:dusk?0xffe19a:cosmos?0xffcae5:0xddffff,
    grass:ocean?0x29c3bc:cosmos?0x9263eb:day?0x76ce62:dusk?0x98ba62:0x36bf74,
    dark:ocean?0x155271:cosmos?0x492483:0x084268,
    leaves:ocean?0x00cdb9:cosmos?0x9763ff:0x10a986,
    foliage:ocean?0x98ffee:cosmos?0xff79cc:0xafea46,
    rock:ocean?0x204364:cosmos?0x483473:0x212a61,
    cyan:cosmos?0xfa7fff:0x5dfff8,
    stone:cosmos?0xbb96ff:day?0x99bada:0x647dbe,
    roof:cosmos?0x9f56fc:ocean?0xef5578:0x363299,
  }
}
export type Palette=ReturnType<typeof palette>

// Keep the light and the biome independent. A frozen lake at sunrise should
// still read as ice, and a volcanic ridge should keep its warm ground at night.
const groundSwatches={
  forest:  [0x48bc70,0x103747,0x008572,0xc2ef57,0x293751,0x7797ad,0x4f489d],
  tundra:  [0xe4f8ff,0x3769a0,0x2385a6,0xf3fcff,0x475594,0xafdbff,0x367dbf],
  desert:  [0xf7c174,0x772f42,0x308768,0xd7e070,0xa84536,0xfba86e,0x5e4690],
  volcanic:[0x93677a,0x431c35,0xc6303d,0xffb248,0x382640,0x976067,0x702139],
  coast:   [0x6dddaa,0x15546e,0x00b7b7,0xbdf555,0x274d77,0xffd493,0xf17268],
  meadow:  [0x99d74e,0x20605b,0x45a969,0xf0f576,0x596279,0xeab898,0xe4636a],
  cosmic:  [0xaa95ff,0x462784,0x5873ff,0xff9ae4,0x352766,0xb496ff,0x6e40ef],
  ruins:   [0xa4b865,0x3a5252,0x419067,0xebda75,0x635079,0xe4ab86,0x705184],
}
const lightSwatches={
  day:      [0x227ad9,0x53c9ff,0xdffff9,0x81cfe8,0xfffada],
  dawn:     [0x5549ae,0xff99a8,0xffdc9a,0xf2b2b0,0xfff9bb],
  sunset:   [0x422075,0xf45c80,0xffae58,0xe77f8f,0xffdd94],
  moonlight:[0x070a2c,0x1e3366,0x397eaa,0x3d669c,0xcdffff],
  overcast: [0x324467,0x6f8ab5,0xdbeaf2,0x90a9c4,0xeef8ff],
}
export function environmentPalette(env:StageEnvironment):Palette{
  const {biome,lighting}=env
  const [grass,dark,leaves,foliage,rock,stone,roof]=groundSwatches[biome]
  const [high,mid,low,mist,sun]=lightSwatches[lighting]
  const cyan=parseInt(env.accent.slice(1),16)
  const hue=biome==='volcanic'?0xff4221:biome==='tundra'?0x8ef9ff:biome==='desert'?0xffac62:
    biome==='cosmic'?0xae48ff:biome==='forest'?0x21d1b1:biome==='coast'?0x16bff2:cyan
  const tint=lighting==='moonlight'?.27:.12
  return {
    ocean:biome==='coast',cosmos:biome==='cosmic',day:lighting!=='moonlight',dusk:lighting==='sunset',
    high,mid:mix(mid,hue,tint*.45),low:mix(low,hue,tint),mist:mix(mist,hue,tint),sun,
    grass,dark,leaves,foliage,rock,stone,roof,cyan,
  }
}

// An infinitely distant sky. The moon and its reflection halo use directions
// in world space, so they stay fixed as the player turns or climbs.
export function makeSky(p:Palette,forward:number,env?:StageEnvironment){
  const clouds=!env?0:env.lighting==='overcast'?1:env.weather==='rain'||env.weather==='snow'?.64:
    env.weather==='fog'?.8:env.lighting==='moonlight'?.08:.32
  const material=new ShaderMaterial({
    side:BackSide,depthWrite:false,
    uniforms:{
      topSky:{value:rgb(p.high)},midSky:{value:rgb(p.mid)},bottomSky:{value:rgb(p.low)},
      sun:{value:rgb(p.sun)},time:{value:0},day:{value:Number(p.day)},planet:{value:Number(p.cosmos)},forward:{value:forward},
      clouds:{value:clouds},sunHeight:{value:env && (p.dusk || env.lighting==='dawn')?.061:.116},
    },
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
      }`,
    fragmentShader:`
      uniform vec3 topSky,midSky,bottomSky,sun;
      uniform float day,planet,time,forward,clouds,sunHeight;
      varying vec3 ray;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float cloudMask(vec2 pos){
        vec2 i=floor(pos);
        vec2 f=fract(pos);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
          mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
      }
      void main(){
        vec3 d=normalize(ray)*vec3(forward,1.,forward);
        vec2 uv=d.zy/max(.12,d.x);
        float h=clamp(d.y,0.,1.);
        vec3 col=mix(bottomSky,midSky,smoothstep(-.085,.17,d.y));
        col=mix(col,topSky,smoothstep(.04,.37,h));
        float aurora=sin(uv.x*5.+time*.07)*.044+sin(uv.x*12.-time*.13)*.019;
        col+=vec3(.0,.20,.14)*exp(-26.*abs(uv.y-.138-aurora))*(1.-day)*(.7+.22*sin(uv.x*55.));
        if(day<.5){
          vec2 cell=uv*37.;
          vec2 id=floor(cell);
          float seed=hash(id);
          if(seed>.70){
            vec2 v=abs(fract(cell)-.25-.5*vec2(hash(id+19.),hash(id+61.)));
            float size=.022+.076*pow(seed,20.);
            float star=1.-smoothstep(0.,size*1.7,length(v));
            if(seed>.986)star+=max(0.,1.-min(v.x,v.y)*52.-max(v.x,v.y)*3.1);
            col+=vec3(.8,.95,1.)*star*(.7+.3*sin(2.*time+seed*182.));
          }
        }
        vec2 m=(uv-vec2(-.35,sunHeight))*vec2(.99,1.);
        float r=length(m)/(planet>.5?.093:.066);
        col=mix(col,sun,.28*exp(-r*.74)+.32*exp(-r*r*.47));
        col+=sun*.10*exp(-abs(r-1.)*6.);
        if(r<1.05){
          vec3 disc=mix(sun,vec3(1.),smoothstep(-.05,.047,m.y));
          if(planet>.5){
            float lat=sin((m.y-.33*m.x+1.6*m.x*m.x)*130.);
            disc=mix(vec3(.63,.27,.72),vec3(1.,.8,.62),.56+.12*lat+2.*(m.y-m.x));
          }else if(day<.5){
            float spots=step(length(m-vec2(-.035,.015)),.015)+step(length(m-vec2(-.006,.037)),.008)+step(length(m-vec2(.032,-.027)),.018);
            disc-=spots*vec3(.08,.03,0.);
          }
          col=mix(col,disc,1.-smoothstep(.986,1.016,r));
        }
        if(planet>.5 && (m.y-.26*m.x<0. || r>1.)){
          float ring=length(vec2(m.x,(m.y-.26*m.x)*5.));
          col=mix(col,sun,.8*smoothstep(.13,.138,ring)*(1.-smoothstep(.17,.184,ring)));
        }
        float vapor=sin(uv.x*9.+time*.03)*.011+sin(uv.x*24.)*.003;
        float w=uv.y-vapor;
        float streak=smoothstep(.016,.024,w)*(1.-smoothstep(.024,.027,w));
        streak+=smoothstep(.049,.051,w)*(1.-smoothstep(.051,.055,w));
        col=mix(col,sun,streak*.44*max(0.,cos(uv.x*8.5)));
        if(clouds>0.){
          // Layers drift relative to each other. Thin bright edges catch
          // the sun while a high overcast suppresses the disc below it.
          vec2 base=uv*vec2(4.4,17.)+vec2(.025*time,1.67);
          float cloud=cloudMask(base)*.61+.39*cloudMask(base*2.1-vec2(time*.073,0.));
          float cover=smoothstep(.47,.88,cloud+.14*clouds)*smoothstep(-.04,.16,uv.y);
          vec3 over=mix(midSky,topSky,mix(.29,.86,clouds));
          col=mix(col,over,clouds*cover);
          col=mix(col,sun,.22*(1.-.74*clouds)*cover);
        }
        gl_FragColor=vec4(col,1.);
        ${paletteOutput}
      }`,
  })
  const sky=new Mesh(new SphereGeometry(1,24,12),material)
  sky.frustumCulled=false
  // Draw the expensive sky shader only over uncovered pixels.
  sky.renderOrder=100
  return sky
}
