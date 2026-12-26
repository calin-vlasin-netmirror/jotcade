import {paletteOutput} from './detail'
import {BufferGeometry,Float32BufferAttribute,Points,ShaderMaterial,type PerspectiveCamera} from 'three'
import type {SpatialEnvironment} from './spatialEnvironment'
import {mix,random,rgb,Sculpt,surfaceShader,type Point} from './sculpt'

// Display-referred palette shared by architecture, shader effects and free worlds.
// The accent never controls the colour-coded locks, pickups, guards or HUD.
const palettes={
  bunker:   [0x475b73,0x23344c,0x142337,0x49759a,0x688fac,0x7dbe79,0xf69746],
  neon:     [0x46296d,0x231641,0x17142e,0x170b3b,0x9d48f2,0x00e6c7,0xff46c7],
  ice:      [0x79adc5,0x41748b,0x386180,0x94ceeb,0xa0e6ff,0x65f0e0,0xe8ffff],
  volcanic: [0x62383c,0x321c28,0x261b2a,0x8d352a,0xe04f29,0xeda144,0xff6610],
  overgrown:[0x386560,0x264640,0x223b42,0x399ea5,0x65c29d,0x8edd4b,0xe8ca78],
  ruins:    [0x756972,0x463f4b,0x393447,0x7b78a6,0xba948d,0x9dc96d,0xffac5e],
  desert:   [0xbd8757,0x8a5539,0x603d31,0xe6b17d,0xffc380,0x7acb7e,0x69e1d3],
  orbital:  [0x536280,0x2c344b,0x1a2442,0x080d28,0x6f92fb,0x38d2bc,0xdcfcff],
} as const
const lights={
  day:0xfff9e2,moonlight:0x8daaff,sunset:0xff964e,overcast:0xb3c8d6,emergency:0xff4539,
}
export function spatialPalette(env:SpatialEnvironment){
  const [stone,ground,roof,sky,haze,plant,trim]=palettes[env.theme]
  const light=lights[env.lighting],accent=parseInt(env.accent.slice(1),16)
  const night=env.lighting==='moonlight'||env.lighting==='emergency'
  const tint=(n:number)=>mix(n,light,night?.16:.09)
  const wall=tint(stone)
  return {wall,floor:tint(ground),ceiling:tint(roof),sky:night?mix(sky,0x080c33,.63):mix(sky,light,.15),
    light,dark:mix(wall,0x030413,.81),mist:mix(haze,light,.27),accent,plant,trim}
}

// A single camera-near, world-anchored particle volume. Re-centering happens
// in the shader. Depth testing against the real level keeps flakes and sparks
// behind the weapon and out of adjacent rooms.
export function spatialWeather(env:SpatialEnvironment,compact:boolean,seed:number,scale=1){
  const p=spatialPalette(env)
  const [count,vertical,wind,size,color,alpha]={
    clear:[0,0,0,0,0,0],
    rain:[780,-1.99,.23,25,0xb5e8ff,.64],
    snow:[660,-.24,.09,5.5,0xfaffff,.97],
    fog:[120,-.01,.17,186,p.mist,.135],
    embers:[435,.19,.06,6.3,0xff772f,.93],
    fireflies:[214,.018,.021,12,0xddff62,.98],
    sand:[715,-.119,1.04,7.4,0xffd295,.76],
    sparks:[380,-.71,.38,11,0xffc077,.96],
  }[env.weather]
  const rng=random(379+seed)
  const n=Math.round(count*(compact?.66:1)*[0,.54,1,1.47][env.intensity])
  const positions=new Float32Array(n*3)
  for(let i=0;i<positions.length;i++)positions[i]=rng()
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
  const mesh=new Points(geometry,new ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{
      effect:{value:['rain','snow','fog','embers','fireflies','sand','sparks'].indexOf(env.weather)},
      scaleUnit:{value:scale},clock:{value:0},rise:{value:vertical},wind:{value:wind},
      diameter:{value:size*(compact?.75:1)},opacity:{value:alpha},shade:{value:rgb(color)},
    },
    vertexShader:`
      uniform float clock,effect,rise,wind,scaleUnit,diameter;
      varying float strength,phase;
      void main(){
        float seed=fract(dot(position,vec3(5.47,9.13,33.)));
        phase=seed*37.+clock*(1.+seed*2.);
        vec3 space=vec3(4.,1.6,4.);
        vec3 anchor=cameraPosition/scaleUnit;
        vec3 point=position*space+clock*vec3(wind,rise,wind*.27)*(.81+.43*seed);
        if(effect>.5&&effect<4.5)point+=vec3(.13*cos(phase),.05*sin(phase),.09*sin(.91*phase));
        vec3 local=mod(point-anchor,space)-space*.5;
        float edge=max(abs(local.y)*1.25,max(abs(local.x),abs(local.z))*.5);
        vec4 mv=viewMatrix*vec4((local+anchor)*scaleUnit,1.);
        float depth=-mv.z/scaleUnit;
        strength=smoothstep(.18,.5,depth)*(1.-smoothstep(.76,1.,edge));
        gl_PointSize=clamp(diameter*(.65+.63*seed)/max(.44,depth),1.6,effect==2.?192.:46.);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      uniform vec3 shade;
      uniform float effect,opacity;
      varying float strength,phase;
      void main(){
        vec2 z=2.*gl_PointCoord-1.;
        float d=length(z);
        float a=1.-smoothstep(.04,.98,d);
        vec3 c=shade;
        if(effect==0.||effect==6.){
          a*=(1.-smoothstep(.012,effect==0.?.10:.23,abs(z.x-z.y*(effect==0.?.12:.39))));
        }else if(effect==3.||effect==4.){
          c=mix(vec3(1.,1.,.81),shade,smoothstep(0.,.36,d));
          a*=.67+.33*sin(phase);
        }else if(effect==5.)a*=1.-smoothstep(.13,.37,abs(z.y));
        gl_FragColor=vec4(c,a*strength*opacity);
        ${paletteOutput}
      }`,
  }))
  mesh.frustumCulled=false
  mesh.visible=!!count
  return {mesh,update(seconds:number,_camera:PerspectiveCamera){
    mesh.material.uniforms.clock.value=seconds
  },dispose(){geometry.dispose();mesh.material.dispose()}}
}

// All wall ornaments are shallow, in the outer 8% of a tile. There is no
// geometry in the playable centre of a passage. Keep one mesh per room even
// with thousands of exposed faces in an imported Creative layout.
export function spatialDetails(env:SpatialEnvironment,compact:boolean,seed:number){
  const p=spatialPalette(env),m=new Sculpt()
  const walls:{x:number;y:number;z:number;angle:number;width:number;height:number}[]=[]
  function wall(x:number,y:number,z:number,angle:number,width:number,height:number){
    walls.push({x,y,z,angle,width,height})
  }
  function paint(i:number,ordinal:number){
    const {x,y,z,angle,width:w,height:h}=walls[i]
    const rng=random(seed*41+i*7817+771)
    const c=Math.cos(angle),s=Math.sin(angle)
    const pt=(u:number,v:number,d:number):Point=>[x+(u*c+d*s)*w,y+h*v,z+(-u*s+d*c)*w]
    const side=rng()>.5?1:-1
    // Use open-backed reliefs. The existing opaque wall closes the back.
    function relief(u:number,v:number,a:number,b:number,d:number,col:number,glow=0){
      const l=u-a/2,r=u+a/2,lo=v-b/2,hi=v+b/2
      const A=pt(l,lo,d),B=pt(r,lo,d),C=pt(r,hi,d),D=pt(l,hi,d)
      m.quad(A,B,C,D,col,glow)
      const edge=mix(col,p.dark,.45)
      m.quad(pt(l,lo,0),A,D,pt(l,hi,0),edge)
      m.quad(B,pt(r,lo,0),pt(r,hi,0),C,edge)
      m.quad(D,C,pt(r,hi,0),pt(l,hi,0),col)
      m.quad(A,pt(l,lo,0),pt(r,lo,0),B,edge)
    }
    function spike(u:number,v:number,du:number,dv:number,r:number,col:number,light:number){
      const l=pt(u-r,v,.008),a=pt(u,v,.046),b=pt(u+r,v,.008),tip=pt(u+du,v+dv,.062)
      m.tri(l,a,tip,col,light)
      m.tri(a,b,tip,mix(col,p.dark,.32),light)
      m.tri(b,l,tip,col,light)
    }
    function vines(u:number,v:number,n:number,col:number){
      let prior=pt(u,v,.03)
      for(let k=0;k<n;k++){
        const t=u+.023*Math.sin(i+k*2.2),yy=v-.048*(k+1)
        const leaf=pt(t,yy,.031)
        m.quad(prior,pt(t+.006,yy+.044,.031),pt(t+.008,yy,.032),leaf,p.plant,.55)
        const dir=k%2?-1:1
        const tip=pt(t+dir*.062,yy-.086,.074)
        m.tri(leaf,pt(t+dir*.058,yy-.021,.058),tip,mix(col,0xd2ff78,.23),.73)
        m.tri(leaf,tip,pt(t+dir*.009,yy-.061,.045),col,.47)
        prior=leaf
      }
    }
    const col=p.accent
    function flora(kind:SpatialEnvironment['vegetation'],u:number){
      if(kind==='vines'){
        vines(u,.974,compact?5:8,p.plant)
        vines(u-.14*Math.sign(u),.972,3,p.plant)
      }else if(kind==='moss'){
        for(let n=0;n<(compact?6:10);n++)spike(u+(rng()-.5)*.18,.02,(rng()-.5)*.06,.045+rng()*.08,.037,mix(p.plant,0x447931,rng()),.6)
      }else if(kind==='crystals'){
        for(const j of [-1,0,1])spike(u+.059*j,.02,j*.052,.32+rng()*.12-Math.abs(j)*.19,.048,mix(col,0xebffff,rng()*.64),.93)
      }else if(kind==='mushrooms'){
        for(const n of [0,1]){
          const xx=u-Math.sign(u)*n*.12,yy=.09+n*.067
          m.quad(pt(xx-.012,.02,.027),pt(xx+.012,.02,.027),pt(xx+.02,yy,.041),pt(xx-.02,yy,.041),0xf6d2e8,.88)
          m.tri(pt(xx-.069,yy,.067),pt(xx+.069,yy,.067),pt(xx,yy+.064,.043),n?0xe79afa:col,1)
          m.tri(pt(xx-.069,yy,.067),pt(xx,yy-.017,.07),pt(xx+.069,yy,.067),0xfffbcc,1)
        }
      }else if(kind==='pines'||kind==='palms'){
        const palm=kind==='palms'
        m.quad(pt(u-.015,0,.026),pt(u+.015,0,.026),pt(u+.012,.27,.028),pt(u-.012,.27,.028),0x774131,.63)
        for(let j=0;j<4;j++)spike(u,palm?.29:.068+j*.062,palm?(j-1.5)*.08:0,palm?(j%2?.092:-.052):.116,
          palm?.025:.092-j*.017,mix(p.plant,0x31b477,j/6),.71)
      }
    }
    const item=env.decor.length?env.decor[ordinal%env.decor.length]:undefined
    const u=side*.335
    if(item==='pipes'){
      for(const v of [.807,.867])m.beam(pt(-.498,v,.028),pt(.498,v,.028),.024*w,.024*w,v>.82?p.trim:col,5,.38)
      relief(u,.837,.06,.157,.056,p.wall)
    }else if(item==='vents'){
      relief(u,.25,.184,.20,.034,p.dark)
      for(let n=0;n<4;n++){
        const v=.18+.04*n
        m.quad(pt(u-.079,v,.043),pt(u+.079,v,.043),pt(u+.079,v+.017,.04),pt(u-.079,v+.017,.04),p.trim,.45)
      }
    }else if(item==='cables'){
      for(let j=0;j<6;j++){
        const a=pt(-.48+j*.16,.935-.124*Math.sin(j*Math.PI/6),.028)
        const b=pt(-.48+(j+1)*.16,.935-.124*Math.sin((j+1)*Math.PI/6),.028)
        m.quad(a,b,[b[0],b[1]+.014*h,b[2]],[a[0],a[1]+.014*h,a[2]],j===3?col:p.dark,1)
      }
    }else if(item==='lights'||item==='panels'){
      relief(u,.68,.12,.29,.036,p.dark)
      const lit=item==='lights'
      relief(u,.68,lit?.047:.09,lit?.23:.125,.039,mix(col,0xffffff,.22),1)
      if(!lit)relief(u,.575,.052,.01,.04,p.trim,1)
    }else if(item==='crystals'||item==='vines'||item==='mushrooms'){
      flora(item,-u)
    }else if(item==='lava'){
      for(const j of [-1,1])spike(-u+j*.049,.938,j*.026,-.29-rng()*.33,.061,j===1?0xff6912:0xffc041,2)
    }else if(item==='ruins'){
      relief(-u,.46,.096,.85,.033,p.wall)
      relief(-u,.846,.173,.095,.058,p.trim)
      relief(-u,.137,.17,.159,.061,p.dark)
    }else if(item==='rocks'){
      for(let j=0;j<5;j++)spike(-u+(rng()-.5)*.2,.01,.01,.094+rng()*.133,.06,mix(p.wall,p.dark,rng()),.45)
    }else if(item==='torches'){
      relief(-u,.601,.04,.16,.046,p.dark)
      spike(-u,.666,.015,.143,.046,0xff9831,1)
      spike(-u,.67,-.006,.09,.022,0xffff9e,1)
    }
    if(env.density && rng()<[0,.25,.57,.91][env.density])flora(env.vegetation,side*.266)
  }
  return {wall,finish(){
    const budget=compact?330:640
    const n=Math.min(budget,walls.length)
    for(let i=0;i<n;i++)paint(Math.floor(i*walls.length/n),i)
    return m.mesh(surfaceShader(p.mist,false))
  }}
}
