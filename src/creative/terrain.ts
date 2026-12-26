import {fixtures,reflectedLamps} from '../game3d/fixtures'
import {paletteOutput,panelSheen} from '../game3d/detail'
import { BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial, Vector3 } from 'three'
import { random, rgb, type Point } from '../game3d/sculpt'
import type { SceneFile } from './types'
import { WALL_HEIGHT } from './collision'
import type {SpatialEnvironment} from '../game3d/spatialEnvironment'
import {spatialPalette} from '../game3d/spatialScenery'

export const hex=(c:string)=>parseInt(c.slice(1),16)
type Palette=Pick<SceneFile,'floor'|'wall'|'texture'|'sky'>
// Eight procedurally painted tiles per theme. Never fetch external resources.
function paint(style:Palette,wall?:HTMLImageElement,accent?:string){
  const canvas=document.createElement('canvas')
  canvas.width=1024;canvas.height=512
  const c=canvas.getContext('2d',{alpha:false})!,rng=random(9183)
  function rect(x:number,y:number,w:number,h:number,col:string|CanvasGradient){
    c.fillStyle=col
    c.fillRect(x,y,w,h)
  }
  function strut(x:number,y:number,w:number,h:number){
    rect(x,y,w,h,'#08101c99');rect(x+1,y+1,w-2,h-3,'#e4feff47')
    rect(x+2,y+3,w-4,h-6,'#1217285e')
  }
  for(let n=0;n<8;n++){
    c.setTransform(1,0,0,1,n%4*256,n>=4?256:0)
    c.save()
    c.beginPath();c.rect(0,0,256,256);c.clip()
    const floor=n<2||n===7
    rect(0,0,256,256,floor?style.floor:style.wall)
    if(style.texture==='metal'){
      strut(0,0,256,256)
      for(const x of [3,237]){
        strut(x,0,16,256)
        for(const y of [18,124,233]){rect(x+5,y,6,6,'#c8f1ff91');rect(x+5,y-1,6,5,'#0a182a')}
      }
      if(floor){
        strut(32,9,192,238)
        for(const x of [24,228])for(let y=4;y<256;y+=9)rect(x,y,4,5,'#05162999')
        if(n===1)for(let i=0;i<9;i++)strut(46,53+i*17,164,14)
      }else{
        strut(18,4,220,38)
        for(let i=0;i<28;i++)rect(33+7*i,12,4,22,'#06152d9b')
        strut(19,48,218,189)
        rect(20,126,216,39,'#fd873f')
        rect(20,169,216,5,'#ffb875')
        for(const x of [24,225]){
          rect(x,51,7,62,'#8df3ff')
          rect(x+2,53,3,58,'#ebfcff')
        }
        if(n===3||n===5){
          c.font='900 24px Arial';c.textAlign='center';c.fillStyle='#291729'
          c.fillText(n===3?'DECK  01':'›››››',128,154)
        }else{
          for(let x=31;x<210;x+=29){
            c.fillStyle='#30181299';c.beginPath()
            c.moveTo(x,165);c.lineTo(x+15,126);c.lineTo(x+29,126);c.lineTo(x+14,165);c.fill()
          }
          for(let i=0;i<5;i++)strut(70,179+i*10,116,9)
        }
      }
    }else if(style.texture==='brick'||style.texture==='stone'||style.texture==='wood'){
      const wood=style.texture==='wood',rows=wood?4:style.texture==='brick'?8:3
      const w=wood?256:rows===8?85.33:128,h=256/rows
      for(let i=0;i<rows;i++)for(let x=-(i%2)*w*.5;x<256;x+=w){
        strut(x,i*h,w,h)
        rect(x+3,i*h+3,w-5,h-6,rng()<.5?'#041a2f22':'#ffebd921')
        for(let j=0;j<(wood?84:22);j++)
          rect(x+5+rng()*w*.65,i*h+rng()*h,rng()*w*.32,wood?1:rng()*5,rng()<.5?'#30120228':'#f9dfaa28')
      }
    }else if(style.texture==='ice'){
      for(let i=0;i<90;i++){
        c.strokeStyle=rng()<.3?'#82eeff45':'#ffffff31'
        c.lineWidth=.5+rng()*2;c.beginPath()
        const x=rng()*256,y=rng()*256
        c.moveTo(x,y);c.lineTo(x-19,y+42);c.lineTo(x-51,y+73);c.stroke()
      }
    }else{
      const lines=accent?accent+'9c':'#9ffaff8c'
      for(let i=0;i<=256;i+=32){rect(i,0,1,256,lines);rect(0,i,256,1,lines)}
      for(const i of [0,253]){rect(i,0,3,256,accent??'#8affef');rect(0,i,256,3,accent??'#8affef')}
    }
    // The game script cannot specify a URL. Only the preloaded wall tile
    // replaces the cladding, leaving floors, lamps and doors recognizable.
    if(wall&&n>=2&&n<=5)c.drawImage(wall,0,0,256,256)
    if(n===7&&style.texture==='metal'){
      strut(45,36,166,184)
      for(const y of [59,111,163]){
        rect(51,y,154,33,accent??'#97ffff')
        rect(51,y+4,154,21,'#f1ffff')
      }
    }
    const overlay=c.createLinearGradient(0,0,0,256)
    overlay.addColorStop(0,'#0f172d22');overlay.addColorStop(.45,'#d0e9ff10');overlay.addColorStop(1,'#05091832')
    rect(0,0,256,256,overlay)
    for(let i=0;i<2400;i++)rect(rng()*256,rng()*256,1+rng()*4,1,rng()<.5?'#0410252b':'#f4f2f521')
    c.restore()
  }
  return new CanvasTexture(canvas)
}

// Static architecture, including every exposed edge and a raised parapet,
// batched into a single indexed draw. Dynamic lights are bounded independently.
export function terrain(scene:SceneFile,wall?:HTMLImageElement,env?:SpatialEnvironment){
  const positions:number[]=[],uv:number[]=[],shade:number[]=[],ids:number[]=[]
  function panel(c:Point,r:Point,u:Point,tile:number,lo:number,hi=lo){
    const base=shade.length
    for(const [x,y] of [[0,0],[1,0],[1,1],[0,1]]){
      for(let d=0;d<3;d++)positions.push(c[d]+(x-.5)*r[d]+(y-.5)*u[d])
      uv.push((tile%4+.006+.988*x)/4,(1-Math.floor(tile/4)+.006+.988*y)/2)
      shade.push(y?hi:lo)
    }
    ids.push(base,base+1,base+2,base,base+2,base+3)
  }
  const map=scene.map,indoor=scene.texture==='metal'||env?.theme==='bunker'
  const cells=fixtures(map[0].length,map.length)
  for(let i=0;i<map.length;i++)for(let j=0;j<map[i].length;j++){
    if(map[i][j]==='#')continue
    const x=j+.5,z=i+.5
    const key=i*7+j*41
    const lit=(i+j)%3===0
    cells.open(j,i,lit)
    panel([x,0,z],[1,0,0],[0,0,-1],key%5===0?1:0,lit?1.17:1)
    if(indoor)panel([x,WALL_HEIGHT,z],[1,0,0],[0,0,1],lit?7:0,lit?1:.56)
    for(const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]){
      if(map[i+dz]?.[j+dx]!=='#')continue
      const px=x+dx*.5,pz=z+dz*.5
      const side:Point=[-dz,0,dx]
      const tile=(key+dx+dz)%9===3?3:(key+dx+dz)%3===1?4:2
      const light=dx?.87:1.06
      panel([px,.675,pz],side,[0,1.35,0],tile,.52,light*1.22)
      panel([px,2.275,pz],side,[0,1.85,0],5,.79*light,.38*light)
      if(indoor){
        panel([px-dx*.022,.052,pz-dz*.022],side,[dx*.044,.106,dz*.044],0,.31,.55)
        panel([px-dx*.035,1.365,pz-dz*.035],side,[dx*.07,.074,dz*.07],7,.34,.76)
      }
    }
  }
  const mesh=new BufferGeometry()
  mesh.setAttribute('position',new Float32BufferAttribute(positions,3))
  mesh.setAttribute('uv',new Float32BufferAttribute(uv,2))
  mesh.setAttribute('exposureValue',new Float32BufferAttribute(shade,1))
  mesh.setIndex(ids)
  const atlas=paint(scene,wall,env?.accent)
  const palette=env && spatialPalette(env)
  const fog=env ? .032+env.mist*.021+(env.weather==='fog'?.04*env.intensity:env.weather==='sand'?.021*env.intensity:0) : .058
  const sources=Array.from({length:4},()=>new Vector3()),tints=sources.map(()=>new Vector3())
  const material=new ShaderMaterial({side:DoubleSide,
    defines:{...(env?.weather==='rain'&&{WET_FLOOR:1}),...(env?.lighting==='emergency'&&{LOCKDOWN:1})},uniforms:{
    seconds:{value:0},threat:{value:0},detail:{value:0},jcCells:{value:cells.map},
    atlas:{value:atlas},sky:{value:rgb(palette?.mist??hex(scene.sky))},pulse:{value:0},
    fogAmount:{value:fog}, lightTint:{value:palette?rgb(palette.light):new Vector3(1,1,1)},
    sources:{value:sources},tints:{value:tints},
  },vertexShader:`
    attribute float exposureValue;
    varying float brightness;
    varying vec2 tex;
    varying vec3 world;
    void main(){
      tex=uv; brightness=exposureValue;
      world=position;
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }
  `,fragmentShader:`
    varying float brightness;
    varying vec2 tex;
    varying vec3 world;
    uniform sampler2D atlas;
    uniform vec3 sky,sources[4],tints[4];
    uniform float pulse,fogAmount,seconds,threat;
    uniform vec3 lightTint;
    uniform float detail;
    ${panelSheen}
    ${reflectedLamps}
    void main(){
      vec3 color=texture2D(atlas,tex).rgb;
      float emissive=smoothstep(.7,.94,color.g);
      vec3 d=cameraPosition-world;
      float d2=dot(d,d);
      vec3 outColor=color*mix(brightness,1.18,emissive)*mix(vec3(1.),lightTint,.52);
      outColor+=vec3(.20,.34,.43)/(1.+2.8*d2)+vec3(1.,.45,.12)*pulse/(1.+d2);
      if(detail>.5){
        vec3 finish=panelLight(world,color,d,lightTint,${scene.texture==='metal'?'1.0':'.43'});
        float joint=smoothstep(.0,.135,min(abs(world.y),abs(world.y-3.2)));
        if(world.y>.001&&world.y<3.199)outColor*=.78+.22*joint;
        outColor+=finish*(1.-.8*emissive);
        ${indoor?'if(world.y<.001)outColor+=lightTint*stripLight(world,d,'+WALL_HEIGHT.toFixed(2)+',.11);':''}
      }
      if(world.y<.001){
        vec2 offset=fract(world.xz)-.5;
        outColor+=vec3(.07,.13,.17)/(1.+12.*dot(offset,offset));
        #ifdef WET_FLOOR
          // One impact per cell at a stable world position. Fade before
          // the edge, then reflect the four nearby lights at grazing angles.
          vec2 sheet=world.xz*2.;
          float seed=fract(sin(dot(floor(sheet),vec2(12.33,39.61)))*5297.);
          vec2 local=fract(sheet)-.5+.17*vec2(sin(seed*18.),cos(seed*17.));
          float age=fract(seconds*(.68+seed*.51)+seed);
          float ring=age*.31-length(local);
          float wave=(1.-smoothstep(.004,.034,abs(ring)))*(1.-age);
          vec3 normal=normalize(vec3(wave*local.x,1.,wave*local.y));
          vec3 reflected=reflect(-normalize(d),normal);
          float sheen=1.-smoothstep(0.,.75,reflected.y);
          outColor=outColor*.82+sky*(.16+.46*sheen)+vec3(.32,.54,.75)*wave*.59;
          for(int i=0;i<4;i++){
            vec3 v=sources[i]-world;
            float spec=max(0.,dot(reflected,v*inversesqrt(max(.0001,dot(v,v)))));
            outColor+=tints[i]*pow(spec,22.)/(1.2+.36*dot(v,v));
          }
        #endif
      }
      #ifdef LOCKDOWN
        float scan=.5+.5*cos(seconds*3.6-world.z*1.57-world.x*.49);
        outColor+=vec3(.39,.036,.009)*(.15+.85*threat)*scan*(.42+emissive);
      #endif
      for(int i=0;i<4;i++){
        vec3 delta=sources[i]-world;
        outColor+=tints[i]/(1.+dot(delta,delta)*3.);
      }
      float fog=1.-exp(-sqrt(d2)*fogAmount);
      gl_FragColor=vec4(mix(outColor,sky+vec3(.028,.077,.115),fog*(1.-.4*emissive)),1.);
        ${paletteOutput}
    }
  `})
  return {mesh:new Mesh(mesh,material),sources,tints,atlas,grid:cells.map}
}
